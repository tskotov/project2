import { describe, expect, it } from 'vitest';
import { ActionError, createGame, fixedRng, parseMap, seededRng, type Character, type GameState } from '../rules/index.js';
import type { Batch } from '../protocol/index.js';
import { GameHost } from './gameHost.js';
import { FakeClock } from './testing.js';

const map = parseMap(`
id: t
name: T
squares: 30
layout: { type: zigzag, columns: 5 }
`);

const OPTIONS = { aiThinkMs: 100, ackTimeoutMs: 1000, graceMs: 5000 };

function setup(
  kinds: Record<string, 'human' | 'ai'> = { Lila: 'human', Luna: 'ai' },
  rng = fixedRng([3, 4, 2, 5, 1, 6, 3, 3, 2, 2]),
) {
  const clock = new FakeClock();
  const batches: Batch[] = [];
  let over = 0;
  const state: GameState = createGame(
    map,
    Object.entries(kinds).map(([character, kind]) => ({ character: character as Character, kind })),
  );
  const owners: Partial<Record<Character, string>> = {};
  for (const [c, k] of Object.entries(kinds)) if (k === 'human') owners[c as Character] = `viewer-${c}`;
  const host = new GameHost(state, {
    rng,
    timers: clock,
    options: OPTIONS,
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
    const { host, clock, batches, over } = setup({ Lila: 'ai', Luna: 'ai', May: 'human' }, seededRng(1));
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
