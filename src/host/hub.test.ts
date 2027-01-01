import { describe, expect, it } from 'vitest';
import { parseMap, seededRng, type Character } from '../rules/index.js';
import { PROTOCOL_VERSION, type ClientMessage, type RoomInfo } from '../protocol/index.js';
import { Hub, type ClientHandle } from './hub.js';
import { FakeClock, FakeConnection } from './testing.js';

const maps = [
  parseMap(`
id: a
name: A
squares: 12
layout: { type: zigzag, columns: 4 }
`),
  parseMap(`
id: b
name: B
squares: 20
layout: { type: zigzag, columns: 5 }
`),
];

function makeHub(dev = false) {
  const clock = new FakeClock();
  let counter = 1;
  const hub = new Hub({
    maps,
    timers: clock,
    newRng: () => seededRng(5),
    // Different numbers every time, but the same on every run.
    randomInt: (limit) => (counter++ * 7919) % limit,
    options: { aiThinkMs: 100, ackTimeoutMs: 1000, graceMs: 5000 },
    emptyRoomMs: 60_000,
    maxMembersPerRoom: 3,
    dev,
  });
  return { hub, clock };
}

/** No starting items and no bonus items: a game that starts at once and plays without item windows. */
const NO_ITEMS = { startingItems: 0, bonusItems: 1, bonusEvery: 0, firstBonusTurn: 4 } as const;

function startNow(host: Client): void {
  host.send({ type: 'set_settings', settings: NO_ITEMS });
  host.send({ type: 'start_game' });
}

class Client {
  conn = new FakeConnection();
  handle: ClientHandle;
  constructor(
    private readonly hub: Hub,
    readonly token: string,
    private readonly name: string,
  ) {
    this.handle = hub.connect(this.conn);
  }

  hello(protocol = PROTOCOL_VERSION): this {
    this.send({ type: 'hello', protocol, token: this.token, name: this.name });
    return this;
  }

  send(message: ClientMessage): void {
    this.handle.receive(message);
  }

  get id(): string {
    const welcome = this.conn.last('welcome');
    if (!welcome) throw new Error('no welcome');
    return welcome.playerId;
  }

  get room(): RoomInfo {
    const room = this.conn.last('room')?.room;
    if (!room) throw new Error('no room');
    return room;
  }

  get errors(): string[] {
    return this.conn.of('error').map((e) => e.code);
  }

  reconnect(): Client {
    this.handle.disconnect();
    return new Client(this.hub, this.token, this.name).hello();
  }
}

const TOKEN = (n: number): string => `token-number-${n}-0123456789`;

function twoInARoom() {
  const env = makeHub();
  const host = new Client(env.hub, TOKEN(1), 'Ann').hello();
  host.send({ type: 'create_room' });
  const friend = new Client(env.hub, TOKEN(2), 'Bob').hello();
  friend.send({ type: 'join_room', code: host.room.code });
  return { ...env, host, friend };
}

describe('hello', () => {
  it('welcomes a player with an id, a clean name and the maps', () => {
    const { hub } = makeHub(true);
    const c = new Client(hub, TOKEN(1), '  Ann\u0000   the   Great  and Powerful and so on ');
    c.hello();
    const welcome = c.conn.last('welcome');
    expect(welcome?.name).toBe('Ann the Great and Po');
    expect(welcome?.maps.map((m) => m.id)).toEqual(['a', 'b']);
    expect(welcome?.dev).toBe(true);
    expect(welcome?.playerId).toMatch(/^[a-z0-9]{8}$/);
  });

  it('gives a name to a player who sent none', () => {
    const { hub } = makeHub();
    const c = new Client(hub, TOKEN(1), '   ').hello();
    expect(c.conn.last('welcome')?.name).toMatch(/^Player \d{4}$/);
  });

  it('refuses an old page', () => {
    const { hub } = makeHub();
    const c = new Client(hub, TOKEN(1), 'Ann').hello(PROTOCOL_VERSION + 1);
    expect(c.errors).toEqual(['protocol_mismatch']);
    expect(c.conn.closed).toBe('protocol_mismatch');
  });

  it('answers nonsense and messages before hello with an error', () => {
    const { hub } = makeHub();
    const c = new Client(hub, TOKEN(1), 'Ann');
    c.send({ type: 'create_room' });
    c.handle.receive({ type: 'launch_missiles' });
    c.handle.receive('hello');
    c.handle.receive({ type: 'hello', protocol: PROTOCOL_VERSION, token: 'short', name: 'x' });
    expect(c.errors).toEqual(['bad_message', 'bad_message', 'bad_message', 'bad_message']);
    expect(hub.roomCount).toBe(0);
  });

  it('keeps one identity for one token, and the newest connection wins', () => {
    const { hub } = makeHub();
    const first = new Client(hub, TOKEN(1), 'Ann').hello();
    const second = new Client(hub, TOKEN(1), 'Ann').hello();
    expect(second.id).toBe(first.id);
    expect(first.conn.closed).toBe('replaced');
    // The old connection no longer counts.
    first.send({ type: 'create_room' });
    expect(hub.roomCount).toBe(0);
    first.handle.disconnect();
    second.send({ type: 'create_room' });
    expect(hub.roomCount).toBe(1);
  });
});

describe('rooms and the lobby', () => {
  it('creates a room: the host takes Lila, the computer takes Luna', () => {
    const { hub } = makeHub();
    const host = new Client(hub, TOKEN(1), 'Ann').hello();
    host.send({ type: 'create_room' });
    const room = host.room;
    expect(room.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(room).toMatchObject({ phase: 'lobby', hostId: host.id, mapId: 'a' });
    expect(room.seats.Lila).toEqual({ kind: 'human', playerId: host.id });
    expect(room.seats.Luna).toEqual({ kind: 'ai' });
    expect(room.seats.May).toEqual({ kind: 'empty' });
  });

  it('lets a friend join by code (any case) and sit on a free seat', () => {
    const { host, friend } = twoInARoom();
    expect(friend.room.seats.May).toEqual({ kind: 'human', playerId: friend.id });
    expect(host.room.members.map((m) => m.name)).toEqual(['Ann', 'Bob']);
    expect(host.room.members.every((m) => m.connected)).toBe(true);
  });

  it('says so when the room does not exist, or is full', () => {
    const { hub, host } = twoInARoom();
    const stranger = new Client(hub, TOKEN(3), 'Cy').hello();
    stranger.send({ type: 'join_room', code: 'zzzz' });
    expect(stranger.errors).toEqual(['no_such_room']);
    stranger.send({ type: 'join_room', code: host.room.code.toLowerCase() });
    expect(stranger.room.members).toHaveLength(3);
    const fourth = new Client(hub, TOKEN(4), 'Di').hello();
    fourth.send({ type: 'join_room', code: host.room.code });
    expect(fourth.errors).toEqual(['room_full']);
  });

  it('lets only the host change the map, the computer seats and start the game', () => {
    const { host, friend } = twoInARoom();
    friend.send({ type: 'set_map', mapId: 'b' });
    friend.send({ type: 'set_seat', character: 'Jake', seat: 'ai' });
    friend.send({ type: 'start_game' });
    expect(friend.errors).toEqual(['not_host', 'not_host', 'not_host']);
    host.send({ type: 'set_map', mapId: 'b' });
    host.send({ type: 'set_seat', character: 'Jake', seat: 'ai' });
    expect(friend.room).toMatchObject({ mapId: 'b' });
    expect(friend.room.seats.Jake).toEqual({ kind: 'ai' });
    host.send({ type: 'set_map', mapId: 'nope' });
    expect(host.errors).toEqual(['bad_message']);
  });

  it('moves a player between seats and lets them stand up', () => {
    const { host, friend } = twoInARoom();
    friend.send({ type: 'sit', character: 'Lila' });
    expect(friend.errors).toEqual(['not_allowed']); // taken by the host
    friend.send({ type: 'sit', character: 'Zoro' });
    expect(host.room.seats.Zoro).toEqual({ kind: 'human', playerId: friend.id });
    expect(host.room.seats.May).toEqual({ kind: 'empty' });
    friend.send({ type: 'stand' });
    expect(host.room.seats.Zoro).toEqual({ kind: 'empty' });
  });

  it('will not start without two players and a human', () => {
    const { host } = twoInARoom();
    host.send({ type: 'set_seat', character: 'Luna', seat: 'empty' });
    host.send({ type: 'sit', character: 'Lila' });
    host.send({ type: 'stand' });
    host.send({ type: 'set_seat', character: 'May', seat: 'empty' });
    host.send({ type: 'start_game' });
    expect(host.errors.at(-1)).toBe('not_allowed');
    expect(host.room.phase).toBe('lobby');
  });

  it('answers a ping with a pong, in or out of a room', () => {
    const { hub } = makeHub();
    const ann = new Client(hub, 'a'.repeat(20), 'Ann').hello();
    ann.send({ type: 'ping' });
    expect(ann.conn.of('pong')).toHaveLength(1);
    ann.send({ type: 'create_room' });
    ann.send({ type: 'ping' });
    expect(ann.conn.of('pong')).toHaveLength(2);
    expect(ann.errors).toEqual([]);
  });

  it('passes the host role on when the host leaves, and closes an empty room', () => {
    const { hub, host, friend } = twoInARoom();
    const code = host.room.code;
    host.send({ type: 'leave_room' });
    expect(host.conn.last('left_room')).toBeDefined();
    expect(friend.room.hostId).toBe(friend.id);
    expect(friend.room.seats.Lila).toEqual({ kind: 'empty' });
    friend.send({ type: 'leave_room' });
    expect(hub.roomCount).toBe(0);
    host.send({ type: 'join_room', code });
    expect(host.errors).toEqual(['no_such_room']);
  });

  it('moves a player who creates or joins another room out of the first', () => {
    const { hub, host, friend } = twoInARoom();
    const firstCode = host.room.code;
    friend.send({ type: 'create_room' });
    expect(friend.room.code).not.toBe(firstCode);
    expect(hub.roomCount).toBe(2);
    expect(host.room.members.map((m) => m.name)).toEqual(['Ann']);
    expect(friend.conn.of('left_room')).toHaveLength(0);
  });

  it('closes a room nobody is connected to for a long time', () => {
    const { hub, clock, host, friend } = twoInARoom();
    host.handle.disconnect();
    friend.handle.disconnect();
    clock.advance(59_000);
    expect(hub.roomCount).toBe(1);
    clock.advance(2000);
    expect(hub.roomCount).toBe(0);
  });

  it('keeps a room alive when someone comes back in time', () => {
    const { hub, clock, host, friend } = twoInARoom();
    host.handle.disconnect();
    friend.handle.disconnect();
    clock.advance(30_000);
    const back = friend.reconnect();
    expect(back.room.code).toBeDefined();
    clock.advance(120_000);
    expect(hub.roomCount).toBe(1);
  });
});

describe('a game', () => {
  function playing() {
    const env = twoInARoom();
    env.host.send({ type: 'set_seat', character: 'May', seat: 'empty' });
    env.friend.send({ type: 'sit', character: 'Luna' });
    // Luna was the computer's, so the friend sits on a free seat instead.
    env.friend.send({ type: 'sit', character: 'Jake' });
    startNow(env.host);
    return env;
  }

  it('starts for everybody with the game, the characters they play, and the room in "playing"', () => {
    const { host, friend } = playing();
    expect(host.room.phase).toBe('playing');
    const start = host.conn.last('game_start');
    expect(start).toMatchObject({ mapId: 'a', seq: 0, controls: ['Lila'] });
    expect(start?.state.players.map((p) => `${p.character}:${p.kind}`)).toEqual(['Lila:human', 'Luna:ai', 'Jake:human']);
    expect(friend.conn.last('game_start')?.controls).toEqual(['Jake']);
  });

  it('plays the host turn, then the computer, and waits for the friend to roll', () => {
    const { host, friend, clock } = playing();
    host.send({ type: 'ack', seq: 0 });
    friend.send({ type: 'ack', seq: 0 });
    host.send({ type: 'action', action: { type: 'roll' } });
    const first = host.conn.last('batch');
    expect(first?.seq).toBe(1);
    expect(friend.conn.last('batch')?.seq).toBe(1); // everybody sees the same step
    host.send({ type: 'ack', seq: 1 });
    friend.send({ type: 'ack', seq: 1 });
    clock.advance(100); // the computer (Luna) plays
    expect(host.conn.last('batch')?.events[0]).toMatchObject({ type: 'roll', character: 'Luna' });
    host.send({ type: 'ack', seq: 2 });
    friend.send({ type: 'ack', seq: 2 });
    clock.advance(10_000);
    expect(host.conn.of('batch')).toHaveLength(2); // Jake's turn: nobody plays for the friend
    // The host cannot play Jake's turn.
    host.send({ type: 'action', action: { type: 'roll' } });
    expect(host.errors).toEqual(['illegal_action']);
    friend.send({ type: 'action', action: { type: 'roll' } });
    expect(host.conn.last('batch')?.events[0]).toMatchObject({ character: 'Jake' });
  });

  it('refuses actions in the lobby, and developer actions unless the server is in dev mode', () => {
    const { hub } = makeHub();
    const host = new Client(hub, TOKEN(1), 'Ann').hello();
    host.send({ type: 'create_room' });
    host.send({ type: 'action', action: { type: 'roll' } });
    expect(host.errors).toEqual(['not_allowed']);
    startNow(host);
    host.send({ type: 'action', action: { type: 'dev_give_item', item: 'double_roll' } });
    expect(host.errors.at(-1)).toBe('illegal_action');
  });

  it('brings a player back into the game after they reconnect, with the game as it is now', () => {
    const { host, friend } = playing();
    host.send({ type: 'ack', seq: 0 });
    friend.send({ type: 'ack', seq: 0 });
    host.send({ type: 'action', action: { type: 'roll' } });
    const back = host.reconnect();
    expect(back.room.phase).toBe('playing');
    const start = back.conn.last('game_start');
    expect(start?.seq).toBe(1);
    expect(start?.controls).toEqual(['Lila']);
    expect(start?.state.players[0]?.position).toBeGreaterThan(0);
    expect(friend.room.members.find((m) => m.name === 'Ann')?.connected).toBe(true);
  });

  it('lets a watcher join a game that is running', () => {
    const { hub, host } = playing();
    const watcher = new Client(hub, TOKEN(3), 'Cy').hello();
    watcher.send({ type: 'join_room', code: host.room.code });
    expect(watcher.conn.last('game_start')?.controls).toEqual([]);
    watcher.send({ type: 'action', action: { type: 'roll' } });
    expect(watcher.errors).toEqual(['illegal_action']);
    host.send({ type: 'ack', seq: 0 });
    host.send({ type: 'action', action: { type: 'roll' } });
    expect(watcher.conn.last('batch')?.seq).toBe(1);
  });

  it('lets the computer play for a player whose connection is gone for long', () => {
    const { host, friend, clock } = playing();
    host.send({ type: 'ack', seq: 0 });
    friend.send({ type: 'ack', seq: 0 });
    host.send({ type: 'action', action: { type: 'roll' } });
    host.send({ type: 'ack', seq: 1 });
    friend.send({ type: 'ack', seq: 1 });
    clock.advance(100);
    host.send({ type: 'ack', seq: 2 });
    friend.send({ type: 'ack', seq: 2 });
    friend.handle.disconnect(); // Jake's turn, and Jake's player is gone
    clock.advance(4999);
    expect(host.conn.of('batch')).toHaveLength(2);
    clock.advance(1);
    const batches = host.conn.of('batch');
    expect(batches).toHaveLength(3);
    expect(batches[2]?.events[0]).toMatchObject({ type: 'roll', character: 'Jake' });
  });

  it('ends in "finished", and the host can take everybody back to the lobby with the seats kept', () => {
    const { host, friend, clock } = playing();
    for (let i = 0; i < 2000 && host.room.phase === 'playing'; i++) {
      const seq = host.conn.last('batch')?.seq ?? 0;
      host.send({ type: 'ack', seq });
      friend.send({ type: 'ack', seq });
      clock.advance(150);
      const last = host.conn.last('batch');
      const state = last?.state ?? host.conn.last('game_start')?.state;
      const player = state?.players[state.current];
      if (host.room.phase !== 'playing' || !state) break;
      if (player?.character === 'Lila') host.send({ type: 'action', action: { type: 'roll' } });
      if (player?.character === 'Jake') friend.send({ type: 'action', action: { type: 'roll' } });
    }
    expect(host.room.phase).toBe('finished');
    const finalBatch = host.conn.last('batch');
    expect(finalBatch?.state.over).toBe(true);

    friend.send({ type: 'back_to_lobby' });
    expect(friend.errors.at(-1)).toBe('not_host');
    host.send({ type: 'back_to_lobby' });
    expect(host.room.phase).toBe('lobby');
    expect(friend.room.seats.Jake).toEqual({ kind: 'human', playerId: friend.id });
    host.send({ type: 'start_game' });
    expect(host.room.phase).toBe('playing');
    expect(host.conn.last('game_start')?.seq).toBe(0);
  });

  it('turns a leaving player into a computer player for the rest of the game', () => {
    const { host, friend, clock } = playing();
    host.send({ type: 'ack', seq: 0 });
    friend.send({ type: 'ack', seq: 0 });
    friend.send({ type: 'leave_room' });
    expect(host.room.members.map((m) => m.name)).toEqual(['Ann']);
    host.send({ type: 'action', action: { type: 'roll' } });
    host.send({ type: 'ack', seq: 1 });
    clock.advance(100); // Luna
    host.send({ type: 'ack', seq: 2 });
    clock.advance(100); // Jake, now played by the computer
    const rollers = host.conn.of('batch').map((b) => (b.events[0] as { character: Character }).character);
    expect(rollers).toEqual(['Lila', 'Luna', 'Jake']);
  });
});

describe('item settings and choosing starting items', () => {
  /** Ann (Lila) and Bob (May) are in a room with the computer on Luna; the game starts with the default settings. */
  function choosing() {
    const env = twoInARoom();
    env.host.send({ type: 'start_game' });
    return env;
  }

  const three = ['timos_cannon', 'double_roll', 'energy_shield'] as const;

  it('lets only the host set them, in the lobby, and only within the limits', () => {
    const { host, friend } = twoInARoom();
    expect(host.room.settings).toEqual({ startingItems: 3, bonusItems: 1, bonusEvery: 3, firstBonusTurn: 4 });
    host.send({ type: 'set_settings', settings: { startingItems: 2, bonusItems: 2, bonusEvery: 5, firstBonusTurn: 6 } });
    expect(friend.room.settings).toEqual({ startingItems: 2, bonusItems: 2, bonusEvery: 5, firstBonusTurn: 6 });
    friend.send({ type: 'set_settings', settings: NO_ITEMS });
    expect(friend.errors.at(-1)).toBe('not_host');
    host.handle.receive({ type: 'set_settings', settings: { startingItems: 9, bonusItems: 1, bonusEvery: 3, firstBonusTurn: 4 } });
    host.handle.receive({ type: 'set_settings', settings: { startingItems: 3, bonusItems: 1, bonusEvery: 3 } });
    expect(host.errors.slice(-2)).toEqual(['bad_message', 'bad_message']);
    expect(host.room.settings.startingItems).toBe(2);
  });

  it('starts the game at once when nobody chooses starting items', () => {
    const { host } = twoInARoom();
    startNow(host);
    expect(host.room.phase).toBe('playing');
    const players = host.conn.last('game_start')?.state.players ?? [];
    expect(players.length).toBeGreaterThanOrEqual(2);
    for (const player of players) expect(player.items).toEqual([null, null, null]);
  });

  it('starts by letting everybody choose, in secret, with 10 seconds for each item', () => {
    const { host, friend } = choosing();
    expect(host.room.phase).toBe('picking');
    expect(host.room.picking).toEqual({ count: 3, secondsLeft: 30, ready: [] });
    expect(host.conn.of('game_start')).toHaveLength(0);
    expect(friend.room.phase).toBe('picking');
  });

  it('waits for every person, keeps the choices hidden, and then starts with the chosen items', () => {
    const { host, friend } = choosing();
    host.send({ type: 'start_items', items: [...three], done: false });
    host.send({ type: 'start_items', items: [...three], done: true });
    expect(host.room.picking?.ready).toEqual([host.id]);
    expect(host.room.phase).toBe('picking');
    // Nothing about what was chosen is sent to anybody.
    expect(JSON.stringify(friend.room)).not.toContain('timos_cannon');
    expect(JSON.stringify(host.conn.received.filter((m) => m.type === 'room'))).not.toContain('timos_cannon');

    friend.send({ type: 'start_items', items: ['lucky_eight', 'lucky_eight', 'lucky_eight'], done: true });
    expect(host.room.phase).toBe('playing');
    const start = host.conn.last('game_start');
    const byName = Object.fromEntries((start?.state.players ?? []).map((p) => [p.character, p.items]));
    expect(byName.Lila).toEqual([...three]);
    expect(byName.May).toEqual(['lucky_eight', 'lucky_eight', 'lucky_eight']);
    // The computer chose at random: a full stash of items from the map.
    expect(byName.Luna?.every((item) => item !== null)).toBe(true);
    expect(friend.conn.last('game_start')?.state).toEqual(start?.state);
  });

  it('can be changed until the choice is final', () => {
    const { host, friend } = choosing();
    host.send({ type: 'start_items', items: [...three], done: true });
    host.send({ type: 'start_items', items: ['lucky_eight'], done: false });
    expect(host.room.picking?.ready).toEqual([]);
    host.send({ type: 'start_items', items: ['lucky_eight', 'lucky_eight', 'lucky_eight'], done: true });
    friend.send({ type: 'start_items', items: [...three], done: true });
    expect(host.conn.last('game_start')?.state.players[0]?.items).toEqual(['lucky_eight', 'lucky_eight', 'lucky_eight']);
  });

  it('chooses what is missing at random when the time is up, and keeps what was chosen', () => {
    const { host, clock } = choosing();
    host.send({ type: 'start_items', items: ['timos_cannon'], done: false });
    clock.advance(29_000);
    expect(host.room.phase).toBe('picking');
    clock.advance(2000);
    expect(host.room.phase).toBe('playing');
    const players = host.conn.last('game_start')?.state.players ?? [];
    expect(players[0]?.items[0]).toBe('timos_cannon');
    for (const player of players) expect(player.items.every((item) => item !== null)).toBe(true);
  });

  it('gives 10 seconds for each item', () => {
    const { host, clock } = twoInARoom();
    host.send({ type: 'set_settings', settings: { ...NO_ITEMS, startingItems: 1 } });
    host.send({ type: 'start_game' });
    expect(host.room.picking).toMatchObject({ count: 1, secondsLeft: 10 });
    clock.advance(9000);
    expect(host.room.phase).toBe('picking');
    clock.advance(1500);
    expect(host.room.phase).toBe('playing');
  });

  it('refuses a wrong number of items, items outside the list, and choices from a watcher or outside the phase', () => {
    const { hub, host } = choosing();
    host.send({ type: 'start_items', items: ['lucky_eight'], done: true });
    expect(host.errors.at(-1)).toBe('bad_message');
    host.handle.receive({ type: 'start_items', items: ['laser'], done: false });
    expect(host.errors.at(-1)).toBe('bad_message');
    host.handle.receive({ type: 'start_items', items: ['lucky_eight', 'lucky_eight', 'lucky_eight', 'lucky_eight'], done: false });
    expect(host.errors.at(-1)).toBe('bad_message');

    const watcher = new Client(hub, TOKEN(3), 'Cy').hello();
    watcher.send({ type: 'join_room', code: host.room.code });
    watcher.send({ type: 'start_items', items: [...three], done: true });
    expect(watcher.errors.at(-1)).toBe('not_allowed');

    const lobby = twoInARoom();
    lobby.host.send({ type: 'start_items', items: [...three], done: true });
    expect(lobby.host.errors.at(-1)).toBe('not_allowed');
  });

  it('does not wait for somebody who left: their items are chosen at random', () => {
    const { host, friend } = choosing();
    host.send({ type: 'start_items', items: [...three], done: true });
    friend.send({ type: 'leave_room' });
    expect(host.room.phase).toBe('playing');
    const players = host.conn.last('game_start')?.state.players ?? [];
    expect(players[0]?.items).toEqual([...three]);
    expect(players.find((p) => p.character === 'May')?.items.every((item) => item !== null)).toBe(true);
  });

  it('shows the same window again to a player who comes back while the items are chosen', () => {
    const { host, friend } = choosing();
    host.send({ type: 'start_items', items: [...three], done: true });
    const back = friend.reconnect();
    expect(back.room.phase).toBe('picking');
    expect(back.room.picking?.ready).toEqual([host.id]);
  });

  it('is stopped by the host going back to the lobby', () => {
    const { host, clock } = choosing();
    host.send({ type: 'back_to_lobby' });
    expect(host.room.phase).toBe('lobby');
    expect(host.room.picking).toBeNull();
    clock.advance(60_000);
    expect(host.room.phase).toBe('lobby');
    expect(host.conn.of('game_start')).toHaveLength(0);
  });

  it('offers the first bonus right away when the first bonus is on turn 1, and only its player can choose', () => {
    const { host, friend } = twoInARoom();
    host.send({ type: 'set_settings', settings: { startingItems: 0, bonusItems: 1, bonusEvery: 1, firstBonusTurn: 0 } });
    host.send({ type: 'start_game' });
    expect(host.conn.last('game_start')?.state.pending).toEqual({ character: 'Lila', left: 1, source: 'bonus' });
    friend.send({ type: 'action', action: { type: 'choose_item', item: 'double_roll' } });
    expect(friend.errors.at(-1)).toBe('illegal_action');
    host.send({ type: 'action', action: { type: 'roll' } });
    expect(host.errors.at(-1)).toBe('illegal_action');
    host.send({ type: 'action', action: { type: 'choose_item', item: 'double_roll' } });
    expect(host.conn.last('batch')?.state.pending).toBeNull();
    expect(host.conn.last('batch')?.state.players[0]?.items[0]).toBe('double_roll');
  });
});
