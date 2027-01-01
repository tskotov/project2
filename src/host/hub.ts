import { ActionError, type MapDef, type Rng } from '../rules/index.js';
import {
  PROTOCOL_VERSION,
  clientMessageSchema,
  type ClientMessage,
  type ErrorCode,
  type ServerMessage,
} from '../protocol/index.js';
import { DEFAULT_HOST_OPTIONS, type HostOptions, type Timers } from './gameHost.js';
import { Room, RoomError, type Connection, type Player } from './room.js';

export interface HubDeps {
  readonly maps: readonly MapDef[];
  readonly timers: Timers;
  /** A new random source for each game (on the server, one the players cannot predict). */
  readonly newRng: () => Rng;
  /** A random whole number from 0 up to (not including) `limit`. For ids and room codes. */
  readonly randomInt: (limit: number) => number;
  readonly options?: Partial<HostOptions>;
  /** Allow the developer shortcuts (adding an item to the current player). */
  readonly dev?: boolean;
  readonly maxMembersPerRoom?: number;
  readonly emptyRoomMs?: number;
  /** Where to report a bug in the server (an unexpected error). */
  readonly log?: (message: string) => void;
}

/** What the network code holds on to for one browser connection. */
export interface ClientHandle {
  /** A message that came from the browser (already parsed from JSON, but not checked). */
  receive(raw: unknown): void;
  /** The connection closed. */
  disconnect(): void;
}

const ROOM_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: they look like 1 and 0
const ROOM_CODE_LENGTH = 4;
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function cleanName(raw: string): string {
  return raw.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}

/**
 * The server's front desk, with no network code in it: a connection says hello, and the hub knows who it is,
 * keeps them across reconnects, and sends what they ask for to their room. Rooms hold the lobby and the game.
 * The Node server connects WebSockets to it; a game on this computer connects directly.
 */
export class Hub {
  private readonly players = new Map<string, Player>();
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly deps: HubDeps) {}

  /** The number of rooms that exist (for logs and tests). */
  get roomCount(): number {
    return this.rooms.size;
  }

  /** A browser connects. Messages and the closing of the connection go through the returned handle. */
  connect(conn: Connection): ClientHandle {
    let player: Player | null = null;
    return {
      receive: (raw) => {
        const parsed = clientMessageSchema.safeParse(raw);
        if (!parsed.success) {
          this.fail(conn, 'bad_message', 'That message is not understood.');
          return;
        }
        const message = parsed.data;
        try {
          if (message.type === 'hello') {
            player = this.hello(conn, message);
            return;
          }
          // Only the newest connection of a player is listened to (an older one was replaced).
          if (!player || player.conn !== conn) {
            this.fail(conn, 'bad_message', 'Say hello first.');
            return;
          }
          this.route(player, message);
        } catch (error) {
          this.report(conn, error);
        }
      },
      disconnect: () => {
        if (!player || player.conn !== conn) return;
        player.conn = null;
        if (player.room) player.room.disconnected(player);
        else this.players.delete(player.token);
      },
    };
  }

  private newId(): string {
    let id = '';
    for (let i = 0; i < 8; i++) id += ID_CHARS[this.deps.randomInt(ID_CHARS.length)];
    return id;
  }

  private hello(conn: Connection, message: Extract<ClientMessage, { type: 'hello' }>): Player {
    if (message.protocol !== PROTOCOL_VERSION) {
      this.fail(conn, 'protocol_mismatch', 'This page is out of date. Reload it.');
      conn.close('protocol_mismatch');
      throw new RoomError('protocol_mismatch', 'protocol mismatch');
    }
    let player = this.players.get(message.token);
    if (player) {
      // The same person again (a reload, or a connection that dropped): the new connection takes over.
      const old = player.conn;
      player.conn = conn;
      if (old && old !== conn) old.close('replaced');
    } else {
      player = { id: this.newId(), token: message.token, name: '', conn, room: null };
      this.players.set(message.token, player);
    }
    player.name = cleanName(message.name) || player.name || `Player ${1000 + this.deps.randomInt(9000)}`;
    conn.send({
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      playerId: player.id,
      name: player.name,
      maps: this.deps.maps,
      dev: this.deps.dev === true,
    });
    player.room?.connected(player);
    return player;
  }

  private route(player: Player, message: ClientMessage): void {
    const room = player.room;
    const inRoom = (): Room => {
      if (!room) throw new RoomError('not_in_room', 'You are not in a room.');
      return room;
    };
    switch (message.type) {
      case 'hello':
        return;
      case 'set_name':
        player.name = cleanName(message.name) || player.name;
        room?.refresh();
        return;
      case 'create_room': {
        room?.leave(player, false);
        const created = new Room(this.newCode(), player, {
          maps: this.deps.maps,
          timers: this.deps.timers,
          newRng: this.deps.newRng,
          options: { ...DEFAULT_HOST_OPTIONS, ...this.deps.options },
          maxMembers: this.deps.maxMembersPerRoom ?? 12,
          emptyRoomMs: this.deps.emptyRoomMs ?? 10 * 60_000,
          dev: this.deps.dev === true,
          onClose: (closed) => this.roomClosed(closed),
        });
        this.rooms.set(created.code, created);
        created.connected(player);
        return;
      }
      case 'join_room': {
        const target = this.rooms.get(message.code.trim().toUpperCase());
        if (!target) throw new RoomError('no_such_room', `There is no room ${message.code.trim().toUpperCase()}.`);
        if (target === room) {
          target.sendInfo(player);
          return;
        }
        room?.leave(player, false);
        target.join(player);
        return;
      }
      case 'leave_room':
        if (room) room.leave(player);
        else player.conn?.send({ type: 'left_room' });
        return;
      case 'set_map':
        inRoom().setMap(player, message.mapId);
        return;
      case 'set_settings':
        inRoom().setSettings(player, message.settings);
        return;
      case 'start_items':
        inRoom().startItems(player, message.items, message.done);
        return;
      case 'set_seat':
        inRoom().setSeat(player, message.character, message.seat);
        return;
      case 'sit':
        inRoom().sit(player, message.character);
        return;
      case 'stand':
        inRoom().stand(player);
        return;
      case 'start_game':
        inRoom().startGame(player);
        return;
      case 'action':
        inRoom().action(player, message.action);
        return;
      case 'ack':
        inRoom().ack(player, message.seq);
        return;
      case 'back_to_lobby':
        inRoom().backToLobby(player);
        return;
      case 'ping':
        player.conn?.send({ type: 'pong' });
        return;
    }
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_LETTERS[this.deps.randomInt(ROOM_CODE_LETTERS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  private roomClosed(room: Room): void {
    this.rooms.delete(room.code);
    // Players who are not connected and have no room any more are forgotten.
    for (const [token, player] of this.players) {
      if (!player.conn && !player.room) this.players.delete(token);
    }
  }

  private fail(conn: Connection, code: ErrorCode, message: string): void {
    const reply: ServerMessage = { type: 'error', code, message };
    conn.send(reply);
  }

  private report(conn: Connection, error: unknown): void {
    if (error instanceof RoomError) {
      if (error.code !== 'protocol_mismatch') this.fail(conn, error.code, error.message);
    } else if (error instanceof ActionError) {
      this.fail(conn, 'illegal_action', error.message);
    } else {
      this.deps.log?.(`Unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      this.fail(conn, 'server_error', 'Something went wrong on the server.');
    }
  }
}
