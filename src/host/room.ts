import {
  ActionError,
  CHARACTERS,
  DEFAULT_SETTINGS,
  createGame,
  playersFromSeats,
  randomItems,
  seatProblems,
  settingsProblems,
  startItemProblems,
  toSnapshot,
  type Action,
  type Character,
  type GameSettings,
  type ItemId,
  type MapDef,
  type Rng,
  type Seat,
} from '../rules/index.js';
import type {
  ErrorCode,
  MemberInfo,
  PickingInfo,
  RoomInfo,
  RoomPhase,
  SeatInfo,
  ServerMessage,
} from '../protocol/index.js';
import { DEFAULT_HOST_OPTIONS, GameHost, type HostOptions, type Timers } from './gameHost.js';

/** One side of a connection to a browser. The server wraps a WebSocket in this; a game on this computer wraps a function. */
export interface Connection {
  send(message: ServerMessage): void;
  close(reason?: string): void;
}

/** A person who is connected to the server. Their `token` is their secret identity, `id` is what others see. */
export interface Player {
  readonly id: string;
  readonly token: string;
  name: string;
  conn: Connection | null;
  room: Room | null;
}

/** Something the player asked for that is not allowed (it is sent back to them as an `error` message). */
export class RoomError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

export interface RoomEnv {
  readonly maps: readonly MapDef[];
  readonly timers: Timers;
  /** A new random source for each game. */
  readonly newRng: () => Rng;
  readonly options?: Partial<HostOptions>;
  /** The most people in one room (players and watchers). */
  readonly maxMembers: number;
  /** A room nobody is connected to goes away after this long. */
  readonly emptyRoomMs: number;
  readonly dev: boolean;
  /** The room is gone: forget it. */
  readonly onClose: (room: Room) => void;
}

const EMPTY_SEAT: SeatInfo = { kind: 'empty' };

/** The players are choosing their starting items (hidden from each other until everybody is done). */
interface Picking {
  readonly map: MapDef;
  readonly kinds: Record<Character, Seat>;
  readonly owners: Partial<Record<Character, string>>;
  readonly rng: Rng;
  /** How many items each player chooses. */
  readonly count: number;
  /** What the people have chosen so far, and which of them are done. */
  readonly drafts: Map<Character, ItemId[]>;
  readonly ready: Set<Character>;
  /** When the time is up (`Timers.now`), or null for no limit. */
  readonly endsAt: number | null;
  readonly cancel: () => void;
}

/**
 * One room: a lobby where friends pick seats and a map, and then the game they play. It owns the people in it
 * and, while a game runs, a `GameHost`. All the rules about who may do what in the lobby are here.
 */
export class Room {
  phase: RoomPhase = 'lobby';
  hostId: string;
  mapId: string;
  settings: GameSettings = DEFAULT_SETTINGS;
  private seats: Record<Character, SeatInfo>;
  /** Everybody in the room (in the order they came), also the ones whose connection dropped for a moment. */
  private readonly members = new Map<string, Player>();
  private game: GameHost | null = null;
  private picking: Picking | null = null;
  private cancelClose: (() => void) | null = null;
  private closed = false;

  constructor(
    readonly code: string,
    host: Player,
    private readonly env: RoomEnv,
  ) {
    this.hostId = host.id;
    this.mapId = env.maps[0]?.id ?? '';
    // Like the New Game window: the host plays the first character against one computer player.
    this.seats = {
      ...(Object.fromEntries(CHARACTERS.map((c) => [c, EMPTY_SEAT])) as Record<Character, SeatInfo>),
      Lila: { kind: 'human', playerId: host.id },
      Luna: { kind: 'ai' },
    };
    this.members.set(host.id, host);
    host.room = this;
  }

  // -- who is here ---------------------------------------------------------------------------------

  get info(): RoomInfo {
    const members: MemberInfo[] = [...this.members.values()].map((p) => ({
      playerId: p.id,
      name: p.name,
      connected: p.conn !== null,
    }));
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      mapId: this.mapId,
      settings: this.settings,
      picking: this.pickingInfo(),
      seats: this.seats,
      members,
    };
  }

  private pickingInfo(): PickingInfo | null {
    const picking = this.picking;
    if (!picking) return null;
    const secondsLeft =
      picking.endsAt === null ? 0 : Math.max(0, Math.ceil((picking.endsAt - this.env.timers.now()) / 1000));
    const ready = [...picking.ready].flatMap((c) => (picking.owners[c] === undefined ? [] : [picking.owners[c] as string]));
    return { count: picking.count, secondsLeft, ready };
  }

  /** A person joins (or the host who just created it is announced). In the lobby they take a free seat if there is one. */
  join(player: Player): void {
    if (this.closed) throw new RoomError('no_such_room', 'That room is closed.');
    if (!this.members.has(player.id)) {
      if (this.members.size >= this.env.maxMembers) throw new RoomError('room_full', 'The room is full.');
      this.members.set(player.id, player);
      player.room = this;
      if (this.phase === 'lobby') {
        const free = CHARACTERS.find((c) => this.seats[c].kind === 'empty');
        if (free) this.seats = { ...this.seats, [free]: { kind: 'human', playerId: player.id } };
      }
    }
    this.connected(player);
  }

  /** The player's connection is (again) there: tell them where things stand. */
  connected(player: Player): void {
    this.cancelClose?.();
    this.cancelClose = null;
    this.broadcastRoom();
    if (this.game) {
      this.game.setPresent(player.id, true);
      this.sendGameStart(player);
    }
  }

  /** Tells everybody in the room about a change (a new name). The game is not sent again. */
  refresh(): void {
    this.broadcastRoom();
  }

  /** Tells one player how the room looks (they asked to join a room they are already in). */
  sendInfo(player: Player): void {
    player.conn?.send({ type: 'room', room: this.info });
  }

  disconnected(player: Player): void {
    if (!this.members.has(player.id)) return;
    this.game?.setPresent(player.id, false);
    this.broadcastRoom();
    if (![...this.members.values()].some((p) => p.conn)) this.scheduleClose();
  }

  /** The player leaves for good (`notify`: tell their screen, so it goes back to the start). */
  leave(player: Player, notify = true): void {
    if (!this.members.delete(player.id)) return;
    player.room = null;
    for (const character of CHARACTERS) {
      const seat = this.seats[character];
      if (seat.kind === 'human' && seat.playerId === player.id && this.phase === 'lobby') {
        this.seats = { ...this.seats, [character]: EMPTY_SEAT };
      }
    }
    this.game?.release(player.id);
    if (this.picking) {
      // Somebody who leaves while items are chosen does not hold the others up: their items are chosen at random.
      for (const character of CHARACTERS) if (this.picking.owners[character] === player.id) this.picking.ready.add(character);
    }
    if (notify) player.conn?.send({ type: 'left_room' });
    if (this.members.size === 0) {
      this.close();
      return;
    }
    if (this.hostId === player.id) {
      const next = [...this.members.values()].find((p) => p.conn) ?? [...this.members.values()][0];
      if (next) this.hostId = next.id;
    }
    this.broadcastRoom();
    this.checkPickingDone();
    if (![...this.members.values()].some((p) => p.conn)) this.scheduleClose();
  }

  private scheduleClose(): void {
    this.cancelClose?.();
    this.cancelClose = this.env.timers.after(this.env.emptyRoomMs, () => this.close());
  }

  /** Throws the room away: nobody is left, or nobody has been connected for a long time. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cancelClose?.();
    this.picking?.cancel();
    this.picking = null;
    this.game?.dispose();
    this.game = null;
    for (const player of this.members.values()) player.room = null;
    this.env.onClose(this);
    this.members.clear();
  }

  // -- the lobby -----------------------------------------------------------------------------------

  private requireHost(player: Player): void {
    if (player.id !== this.hostId) throw new RoomError('not_host', 'Only the host can do that.');
  }

  private requireLobby(): void {
    if (this.phase !== 'lobby') throw new RoomError('not_allowed', 'That can only be done in the lobby.');
  }

  setMap(player: Player, mapId: string): void {
    this.requireHost(player);
    this.requireLobby();
    if (!this.env.maps.some((m) => m.id === mapId)) throw new RoomError('bad_message', 'There is no such map.');
    this.mapId = mapId;
    this.broadcastRoom();
  }

  /** The host sets how items are chosen in this game (see `GameSettings`). */
  setSettings(player: Player, settings: GameSettings): void {
    this.requireHost(player);
    this.requireLobby();
    const problems = settingsProblems(settings);
    if (problems.length > 0) throw new RoomError('bad_message', problems.join(' '));
    this.settings = settings;
    this.broadcastRoom();
  }

  /** The host sets a seat to a computer player or to empty (a person sitting there is sent to the audience). */
  setSeat(player: Player, character: Character, seat: 'ai' | 'empty'): void {
    this.requireHost(player);
    this.requireLobby();
    this.seats = { ...this.seats, [character]: { kind: seat } };
    this.broadcastRoom();
  }

  /** The player takes a free seat. They leave the one they had. */
  sit(player: Player, character: Character): void {
    this.requireLobby();
    if (this.seats[character].kind !== 'empty') throw new RoomError('not_allowed', `${character} is taken.`);
    this.seats = { ...this.freed(player.id), [character]: { kind: 'human', playerId: player.id } };
    this.broadcastRoom();
  }

  stand(player: Player): void {
    this.requireLobby();
    this.seats = this.freed(player.id);
    this.broadcastRoom();
  }

  private freed(playerId: string): Record<Character, SeatInfo> {
    return Object.fromEntries(
      CHARACTERS.map((c) => {
        const seat = this.seats[c];
        return [c, seat.kind === 'human' && seat.playerId === playerId ? EMPTY_SEAT : seat];
      }),
    ) as Record<Character, SeatInfo>;
  }

  // -- the game ------------------------------------------------------------------------------------

  startGame(player: Player): void {
    this.requireHost(player);
    this.requireLobby();
    const map = this.env.maps.find((m) => m.id === this.mapId);
    if (!map) throw new RoomError('bad_message', 'There is no such map.');
    const kinds = Object.fromEntries(
      CHARACTERS.map((c): [Character, Seat] => [c, this.seats[c].kind]),
    ) as Record<Character, Seat>;
    const problems = seatProblems(kinds);
    if (problems.length > 0) throw new RoomError('not_allowed', problems.join(' '));

    const owners: Partial<Record<Character, string>> = {};
    for (const character of CHARACTERS) {
      const seat = this.seats[character];
      if (seat.kind === 'human') owners[character] = seat.playerId;
    }
    const rng = this.env.newRng();
    const count = this.settings.startingItems;
    if (count === 0) {
      this.launch(map, kinds, owners, {}, rng);
      return;
    }
    // Everybody chooses their starting items first, in secret, with a time limit of 10 seconds per item.
    const total = count * (this.env.options?.pickMs ?? DEFAULT_HOST_OPTIONS.pickMs);
    this.picking = {
      map,
      kinds,
      owners,
      rng,
      count,
      drafts: new Map(),
      ready: new Set(),
      endsAt: total > 0 ? this.env.timers.now() + total : null,
      cancel: total > 0 ? this.env.timers.after(total, () => this.finishPicking()) : () => undefined,
    };
    this.phase = 'picking';
    this.broadcastRoom();
  }

  /** A player's starting items (see `start_items`). */
  startItems(player: Player, items: readonly ItemId[], done: boolean): void {
    const picking = this.picking;
    if (this.phase !== 'picking' || !picking) throw new RoomError('not_allowed', 'Nobody is choosing items now.');
    const mine = CHARACTERS.filter((c) => picking.owners[c] === player.id);
    if (mine.length === 0) throw new RoomError('not_allowed', 'You are only watching this game.');
    const problems = startItemProblems(picking.map, items, done ? picking.count : undefined);
    if (items.length > picking.count) problems.push(`Choose at most ${picking.count} items.`);
    if (problems.length > 0) throw new RoomError('bad_message', problems.join(' '));
    for (const character of mine) {
      picking.drafts.set(character, [...items]);
      if (done) picking.ready.add(character);
      else picking.ready.delete(character);
    }
    this.broadcastRoom();
    this.checkPickingDone();
  }

  /** When every person is done the game starts without waiting for the time to run out. */
  private checkPickingDone(): void {
    const picking = this.picking;
    if (!picking) return;
    const people = CHARACTERS.filter((c) => picking.kinds[c] === 'human');
    if (people.every((c) => picking.ready.has(c))) this.finishPicking();
  }

  /** The time is up, or everybody is done: what is missing is chosen at random, and the game starts. */
  private finishPicking(): void {
    const picking = this.picking;
    if (!picking || this.phase !== 'picking') return;
    picking.cancel();
    this.picking = null;
    const startItems: Partial<Record<Character, ItemId[]>> = {};
    for (const character of CHARACTERS) {
      if (picking.kinds[character] === 'empty') continue;
      const chosen = picking.kinds[character] === 'human' ? (picking.drafts.get(character) ?? []) : [];
      startItems[character] = [...chosen, ...randomItems(picking.map, picking.count - chosen.length, picking.rng)];
    }
    this.launch(picking.map, picking.kinds, picking.owners, startItems, picking.rng);
  }

  /** Creates the game and sends it to everybody in the room. */
  private launch(
    map: MapDef,
    kinds: Record<Character, Seat>,
    owners: Partial<Record<Character, string>>,
    startItems: Partial<Record<Character, ItemId[]>>,
    rng: Rng,
  ): void {
    // A person who left while the items were chosen has no screen: the computer plays their character.
    for (const character of CHARACTERS) {
      const owner = owners[character];
      if (owner !== undefined && !this.members.has(owner)) delete owners[character];
    }
    const game = new GameHost(createGame(map, playersFromSeats(kinds), { settings: this.settings, startItems }), {
      rng,
      timers: this.env.timers,
      options: this.env.options,
      owners,
      allowDev: this.env.dev,
      broadcast: (batch) => this.broadcast({ type: 'batch', ...batch }),
      onOver: () => {
        this.phase = 'finished';
        this.broadcastRoom();
      },
    });
    this.game = game;
    this.phase = 'playing';
    this.broadcastRoom();
    for (const member of this.members.values()) {
      if (!member.conn) continue;
      game.addViewer(member.id);
      this.sendGameStart(member);
    }
    game.start();
  }

  action(player: Player, action: Action): void {
    if (this.phase !== 'playing' || !this.game) throw new RoomError('not_allowed', 'There is no game running.');
    try {
      this.game.handleAction(player.id, action);
    } catch (error) {
      if (error instanceof ActionError) throw new RoomError('illegal_action', error.message);
      throw error;
    }
  }

  ack(player: Player, seq: number): void {
    this.game?.ack(player.id, seq);
  }

  /** The host takes everybody back to the lobby (after a game, or to stop one). The seats stay as they were. */
  backToLobby(player: Player): void {
    this.requireHost(player);
    if (this.phase === 'lobby') return;
    this.picking?.cancel();
    this.picking = null;
    this.game?.dispose();
    this.game = null;
    this.phase = 'lobby';
    for (const character of CHARACTERS) {
      const seat = this.seats[character];
      if (seat.kind === 'human' && !this.members.has(seat.playerId)) {
        this.seats = { ...this.seats, [character]: EMPTY_SEAT };
      }
    }
    this.broadcastRoom();
  }

  // -- sending -------------------------------------------------------------------------------------

  private sendGameStart(player: Player): void {
    const game = this.game;
    if (!game || !player.conn) return;
    const controls = CHARACTERS.filter((c) => {
      const seat = this.seats[c];
      return seat.kind === 'human' && seat.playerId === player.id;
    });
    const map = game.current.map;
    player.conn.send({
      type: 'game_start',
      mapId: map.id,
      seq: game.seq,
      state: toSnapshot(game.current),
      controls,
    });
  }

  private broadcastRoom(): void {
    this.broadcast({ type: 'room', room: this.info });
  }

  private broadcast(message: ServerMessage): void {
    for (const member of this.members.values()) member.conn?.send(message);
  }
}
