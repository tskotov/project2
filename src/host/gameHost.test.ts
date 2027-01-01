import { describe, expect, it } from 'vitest';
import {
  ActionError,
  createGame,
  fixedRng,
  parseMap,
  seededRng,
  type Character,
  type GameSettings,
  type GameState,
  type ItemId,
} from '../rules/index.js';
import type { Batch } from '../protocol/index.js';
import { GameHost } from './gameHost.js';
import { FakeClock } from './testing.js';

const map = parseMap(`
id: t
name: T
squares: 30
layout: { type: zigzag, columns: 5 }
`);

const OPTIONS = { aiThinkMs: 100, ackTimeoutMs: 1000, graceMs: 5000, pickMs: 2000 };

function setup(
  kinds: Record<string, 'human' | 'ai'> = { Lila: 'human', Luna: 'ai' },
  rng = fixedRng([3, 4, 2, 5, 1, 6, 3, 3, 2, 2]),
  settings: Partial<GameSettings> = {},
  startItems: Partial<Record<Character, ItemId[]>> = {},
  options: typeof OPTIONS = OPTIONS,
) {
  const clock = new FakeClock();
  const batches: Batch[] = [];
  let over = 0;
  const state: GameState = createGame(
    map,
    Object.entries(kinds).map(([character, kind]) => ({ character: character as Character, kind })),
    { settings, startItems },
  );
  const owners: Partial<Record<Character, string>> = {};
  for (const [c, k] of Object.entries(kinds)) if (k === 'human') owners[c as Character] = `viewer-${c}`;
  const host = new GameHost(state, {
    rng,
    timers: clock,
    options,
    owners,
    broadcast: (b) => batches.push(b),
    onOver: () => over++,
  });
  return { host, clock, batches, over: () => over };
}

describe('GameHost', () => {
  it('plays a human action and broadcasts the events and the new state', () => {
    const { host, batches } = setup();
    host.addViewer('viewer-Lila');
    host.start();
    host.handleAction('viewer-Lila', { type: 'roll' });
    expect(batches).toHaveLength(1);
    expect(batches[0]?.seq).toBe(1);
    expect(batches[0]?.events.map((e) => e.type)).toEqual(['roll', 'move']);
    expect(batches[0]?.state.players[0]?.position).toBe(3);
    expect(host.seq).toBe(1);
  });

  it('only lets the owner of the current character act', () => {
    const { host } = setup({ Lila: 'human', Luna: 'human' });
    expect(() => host.handleAction('viewer-Luna', { type: 'roll' })).toThrow(/not your turn/);
    expect(() => host.handleAction('somebody', { type: 'roll' })).toThrow(ActionError);
    host.handleAction('viewer-Lila', { type: 'roll' });
    expect(() => host.handleAction('viewer-Lila', { type: 'roll' })).toThrow(/not your turn/);
    host.handleAction('viewer-Luna', { type: 'roll' });
  });

  it('turns rule errors into ActionError and keeps the game as it was', () => {
    const { host, batches } = setup();
    expect(() => host.handleAction('viewer-Lila', { type: 'use_item', slot: 2 })).toThrow(ActionError);
    expect(() => host.handleAction('viewer-Lila', { type: 'choose_roll', keep: 0 })).toThrow(ActionError);
    expect(batches).toHaveLength(0);
  });

  it('refuses the developer shortcut unless it is allowed', () => {
    const { host } = setup();
    expect(() => host.handleAction('viewer-Lila', { type: 'dev_give_item', item: 'double_roll' })).toThrow(/developer/);
  });

  it('lets the computer play after the player, but only once the screens showed the step', () => {
    const { host, clock, batches } = setup();
    host.addViewer('viewer-Lila');
    host.ack('viewer-Lila', 0);
    host.start();
    host.handleAction('viewer-Lila', { type: 'roll' });
    clock.advance(500); // the screen has not acknowledged step 1 yet
    expect(batches).toHaveLength(1);
    host.ack('viewer-Lila', 1);
    clock.advance(99);
    expect(batches).toHaveLength(1); // the computer is still "thinking"
    clock.advance(1);
    expect(batches).toHaveLength(2);
    expect(batches[1]?.events[0]).toMatchObject({ type: 'roll', character: 'Luna' });
  });

  it('goes on without a slow screen after the acknowledgement timeout', () => {
    const { host, clock, batches } = setup();
    host.addViewer('viewer-Lila');
    host.start();
    host.handleAction('viewer-Lila', { type: 'roll' });
    clock.advance(999);
    expect(batches).toHaveLength(1);
    clock.advance(101);
    expect(batches).toHaveLength(2);
  });

  it('waits for every screen, not just one', () => {
    const { host, clock, batches } = setup();
    host.addViewer('viewer-Lila');
    host.addViewer('watcher');
    host.start();
    host.ack('viewer-Lila', 0);
    host.handleAction('viewer-Lila', { type: 'roll' });
    host.ack('viewer-Lila', 1);
    clock.advance(300);
    expect(batches).toHaveLength(1);
    host.ack('watcher', 1);
    clock.advance(100);
    expect(batches).toHaveLength(2);
  });

  it('starts with the computer when it is the first character and the screens have shown the game', () => {
    const { host, clock, batches } = setup({ Lila: 'ai', Luna: 'human' });
    host.addViewer('viewer-Luna');
    host.start();
    clock.advance(5000);
    expect(batches).toHaveLength(1); // the screen never said it was ready: the timeout let the computer start
    expect(batches[0]?.events[0]).toMatchObject({ character: 'Lila' });
  });

  it('reports the end of the game once', () => {
    const { host, clock, batches, over } = setup({ Lila: 'ai', Luna: 'ai', May: 'human' }, seededRng(1), { bonusEvery: 0 });
    host.addViewer('viewer-May');
    host.start();
    for (let i = 0; i < 400 && !host.current.over; i++) {
      host.ack('viewer-May', host.seq);
      clock.advance(150);
      if (!host.current.over && host.current.players[host.current.current]?.kind === 'human') {
        host.handleAction('viewer-May', { type: 'roll' });
      }
    }
    expect(host.current.over).toBe(true);
    expect(over()).toBe(1);
    expect(batches.at(-1)?.events.at(-1)?.type).toBe('game_over');
    clock.advance(10_000);
    expect(host.seq).toBe(batches.length);
  });

  describe('a player who is away', () => {
    it('is replaced by the computer after the grace time, and gets the game back when they return', () => {
      const { host, clock, batches } = setup({ Lila: 'human', Luna: 'human' }, seededRng(7));
      host.addViewer('viewer-Lila');
      host.addViewer('viewer-Luna');
      host.start();
      host.ack('viewer-Lila', 0);
      host.ack('viewer-Luna', 0);
      host.handleAction('viewer-Lila', { type: 'roll' });
      host.ack('viewer-Lila', 1);
      host.setPresent('viewer-Luna', false); // Luna's screen is gone, and it is Luna's turn
      host.ack('viewer-Lila', 1);
      clock.advance(4999);
      expect(batches).toHaveLength(1);
      clock.advance(1);
      expect(batches).toHaveLength(2);
      expect(batches[1]?.events[0]).toMatchObject({ type: 'roll', character: 'Luna' });

      // Lila's turn again; while Luna is away her next turn is played quickly (no new grace time).
      host.ack('viewer-Lila', 2);
      host.handleAction('viewer-Lila', { type: 'roll' });
      host.ack('viewer-Lila', 3);
      clock.advance(100);
      expect(batches).toHaveLength(4);

      // Luna comes back: she plays herself again.
      host.setPresent('viewer-Luna', true);
      host.ack('viewer-Luna', host.seq);
      host.ack('viewer-Lila', host.seq);
      host.handleAction('viewer-Lila', { type: 'roll' });
      host.ack('viewer-Lila', host.seq);
      host.ack('viewer-Luna', host.seq);
      clock.advance(60_000);
      expect(batches).toHaveLength(5);
      host.handleAction('viewer-Luna', { type: 'roll' });
      expect(batches).toHaveLength(6);
    });

    it('is not replaced if they come back within the grace time', () => {
      const { host, clock, batches } = setup({ Lila: 'human', Luna: 'human' });
      host.addViewer('viewer-Lila');
      host.addViewer('viewer-Luna');
      host.start();
      host.setPresent('viewer-Lila', false);
      clock.advance(3000);
      host.setPresent('viewer-Lila', true);
      host.ack('viewer-Lila', 0);
      host.ack('viewer-Luna', 0);
      clock.advance(60_000);
      expect(batches).toHaveLength(0);
    });

    it('is played by the computer at once when they gave up their character', () => {
      const { host, clock, batches } = setup({ Lila: 'human', Luna: 'human' });
      host.addViewer('viewer-Lila');
      host.addViewer('viewer-Luna');
      host.start();
      host.ack('viewer-Lila', 0);
      host.ack('viewer-Luna', 0);
      host.release('viewer-Lila');
      clock.advance(100);
      expect(batches).toHaveLength(1);
      expect(batches[0]?.events[0]).toMatchObject({ character: 'Lila' });
      expect(() => host.handleAction('viewer-Lila', { type: 'roll' })).toThrow(ActionError);
    });
  });

  it('stops everything when it is disposed', () => {
    const { host, clock, batches } = setup({ Lila: 'ai', Luna: 'ai' });
    host.start();
    host.dispose();
    clock.advance(100_000);
    expect(batches).toHaveLength(0);
    expect(clock.pending).toBe(0);
  });
});

describe('GameHost: bonus items', () => {
  /** Lila is a person, Luna the computer; the first turn of every player starts with a bonus. */
  const bonusGame = (rng = seededRng(5), kinds: Record<string, 'human' | 'ai'> = { Lila: 'human', Luna: 'ai' }) =>
    setup(kinds, rng, { firstBonusTurn: 1, bonusEvery: 1 });

  it('waits for a person to choose, with a time limit; when the time is up an item is taken at random', () => {
    const { host, clock, batches } = bonusGame();
    host.addViewer('viewer-Lila');
    host.start();
    expect(host.current.pending).toEqual({ character: 'Lila', left: 1, source: 'bonus' });
    host.ack('viewer-Lila', 0);
    clock.advance(1900);
    expect(batches).toHaveLength(0);
    clock.advance(200);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.events.map((e) => e.type)).toEqual(['item_picked']);
    expect(host.current.pending).toBeNull();
    // The turn goes on: a person rolls, nobody rolls for them.
    host.ack('viewer-Lila', 1);
    clock.advance(10_000);
    expect(batches).toHaveLength(1);
  });

  it('lets the person choose in time, and then does not pick for them', () => {
    const { host, clock, batches } = bonusGame();
    host.addViewer('viewer-Lila');
    host.start();
    host.ack('viewer-Lila', 0);
    clock.advance(1000);
    host.handleAction('viewer-Lila', { type: 'choose_item', item: 'double_roll' });
    expect(host.current.players[0]?.items[0]).toBe('double_roll');
    host.ack('viewer-Lila', 1);
    clock.advance(10_000);
    expect(batches).toHaveLength(1);
  });

  it('starts the time for a pick only after every screen has shown it', () => {
    const { host, clock, batches } = bonusGame();
    host.addViewer('viewer-Lila');
    host.start();
    clock.advance(900); // the screen has not answered yet: the time has not started
    host.ack('viewer-Lila', 0);
    clock.advance(1900);
    expect(batches).toHaveLength(0);
    clock.advance(200);
    expect(batches).toHaveLength(1);
  });

  it('has no time limit when the limit is 0 (people sharing one screen)', () => {
    const { host, clock, batches } = setup({ Lila: 'human', Luna: 'ai' }, seededRng(5), { firstBonusTurn: 1 }, {}, { ...OPTIONS, pickMs: 0 });
    host.addViewer('viewer-Lila');
    host.start();
    host.ack('viewer-Lila', 0);
    clock.advance(600_000);
    expect(batches).toHaveLength(0);
    expect(host.current.pending).not.toBeNull();
  });

  it('lets the computer choose at random, and then play its turn', () => {
    const { host, clock, batches } = bonusGame(seededRng(5), { Lila: 'ai', Luna: 'human' });
    host.addViewer('viewer-Luna');
    host.start();
    host.ack('viewer-Luna', 0);
    clock.advance(150);
    expect(batches[0]?.events.map((e) => e.type)).toEqual(['item_picked']);
    host.ack('viewer-Luna', 1);
    clock.advance(150);
    expect(batches[1]?.events[0]).toMatchObject({ type: 'roll', character: 'Lila' });
  });

  it('picks for a person who is away, after the grace time', () => {
    const { host, clock, batches } = bonusGame();
    host.addViewer('viewer-Lila');
    host.start();
    host.setPresent('viewer-Lila', false);
    clock.advance(4900);
    expect(batches).toHaveLength(0);
    clock.advance(200);
    expect(batches[0]?.events.map((e) => e.type)).toEqual(['item_picked']);
  });

  it('refuses a roll while the bonus is not chosen, and a pick by somebody else', () => {
    const { host } = bonusGame(seededRng(5), { Lila: 'human', Luna: 'human' });
    host.addViewer('viewer-Lila');
    host.addViewer('viewer-Luna');
    host.start();
    expect(() => host.handleAction('viewer-Lila', { type: 'roll' })).toThrow(/item first/);
    expect(() => host.handleAction('viewer-Luna', { type: 'choose_item', item: null })).toThrow(ActionError);
  });
});

describe('GameHost: Gift Box', () => {
  /** 10 squares with a Gift Box on square 3: Lila's first roll (a 3) lands on it. */
  const giftMap = parseMap(`
id: g
name: G
squares: 10
layout: { type: zigzag, columns: 5 }
special:
  - { square: 3, type: gift_box }
`);

  function giftGame(kinds: Record<string, 'human' | 'ai'>, rng = fixedRng([3, 1, 1, 1, 1])) {
    const clock = new FakeClock();
    const batches: Batch[] = [];
    const state = createGame(
      giftMap,
      Object.entries(kinds).map(([character, kind]) => ({ character: character as Character, kind })),
      { settings: { bonusEvery: 0 } },
    );
    const owners: Partial<Record<Character, string>> = {};
    for (const [c, k] of Object.entries(kinds)) if (k === 'human') owners[c as Character] = `viewer-${c}`;
    const host = new GameHost(state, { rng, timers: clock, options: OPTIONS, owners, broadcast: (b) => batches.push(b) });
    return { host, clock, batches };
  }

  it('waits for a person to choose, picks at random when the time is up, and then passes the turn', () => {
    const { host, clock, batches } = giftGame({ Lila: 'human', Luna: 'ai' }, fixedRng([3, 2, 1, 1, 1]));
    host.addViewer('viewer-Lila');
    host.start();
    host.ack('viewer-Lila', 0);
    host.handleAction('viewer-Lila', { type: 'roll' });
    expect(host.current.pending).toEqual({ character: 'Lila', left: 1, source: 'gift_box' });
    expect(batches).toHaveLength(1);
    // The time starts when the screen has shown the offer (it has not answered yet).
    clock.advance(900);
    expect(batches).toHaveLength(1);
    host.ack('viewer-Lila', 1);
    clock.advance(1900);
    expect(batches).toHaveLength(1);
    clock.advance(200);
    expect(batches).toHaveLength(2);
    expect(batches[1]?.events.map((e) => e.type)).toEqual(['item_picked']);
    expect(host.current.pending).toBeNull();
    expect(host.current.players[host.current.current]?.character).toBe('Luna');
  });

  it('lets the person choose in time (and the turn passes at once)', () => {
    const { host, clock, batches } = giftGame({ Lila: 'human', Luna: 'human' });
    host.addViewer('viewer-Lila');
    host.addViewer('viewer-Luna');
    host.start();
    host.handleAction('viewer-Lila', { type: 'roll' });
    expect(() => host.handleAction('viewer-Luna', { type: 'choose_item', item: null })).toThrow(ActionError);
    host.handleAction('viewer-Lila', { type: 'choose_item', item: 'double_roll' });
    expect(host.current.players[0]?.items[0]).toBe('double_roll');
    expect(host.current.players[host.current.current]?.character).toBe('Luna');
    clock.advance(20_000);
    expect(batches).toHaveLength(2);
  });

  it('lets the computer choose at random and then goes on', () => {
    const { host, clock, batches } = giftGame({ Lila: 'ai', Luna: 'human' }, fixedRng([3, 0]));
    host.addViewer('viewer-Luna');
    host.start();
    host.ack('viewer-Luna', 0);
    clock.advance(150); // Lila rolls a 3 and stops on the Gift Box
    expect(batches[0]?.events.map((e) => e.type)).toEqual(['roll', 'move', 'gift_offer']);
    host.ack('viewer-Luna', 1);
    clock.advance(150); // she picks an item at random
    expect(batches[1]?.events).toEqual([{ type: 'item_picked', character: 'Lila', item: 'lucky_eight', slot: 0 }]);
    expect(host.current.players[host.current.current]?.character).toBe('Luna');
  });

  it('has no time limit when pickMs is 0 (a game on one screen)', () => {
    const clock = new FakeClock();
    const batches: Batch[] = [];
    const state = createGame(giftMap, [{ character: 'Lila', kind: 'human' }, { character: 'Luna', kind: 'ai' }], { settings: { bonusEvery: 0 } });
    const host = new GameHost(state, {
      rng: fixedRng([3]),
      timers: clock,
      options: { ...OPTIONS, pickMs: 0 },
      owners: { Lila: 'viewer-Lila' },
      broadcast: (b) => batches.push(b),
    });
    host.addViewer('viewer-Lila');
    host.start();
    host.handleAction('viewer-Lila', { type: 'roll' });
    host.ack('viewer-Lila', 1);
    clock.advance(600_000);
    expect(batches).toHaveLength(1);
    expect(host.current.pending?.source).toBe('gift_box');
  });
});
