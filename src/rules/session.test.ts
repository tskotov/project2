import { describe, expect, it } from 'vitest';
import {
  ActionError,
  applyAction,
  autoAction,
  createGame,
  currentPlayer,
  fixedRng,
  fromSnapshot,
  parseMap,
  toSnapshot,
  type GameState,
  type ItemId,
} from './index.js';

const map = parseMap(`
id: t
name: T
squares: 20
layout: { type: zigzag, columns: 5 }
`);

function game(items: Partial<Record<number, ItemId>> = {}): GameState {
  const base = createGame(map, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
  ]);
  const lila = currentPlayer(base);
  const stash = lila.items.map((_, slot) => items[slot] ?? null);
  return { ...base, players: base.players.map((p) => (p === lila ? { ...p, items: stash } : p)) };
}

describe('applyAction', () => {
  it('rolls and moves the current player, then passes the turn', () => {
    const { state, events } = applyAction(game(), { type: 'roll' }, fixedRng([4]));
    expect(state.players[0]?.position).toBe(4);
    expect(state.current).toBe(1);
    expect(events.map((e) => e.type)).toEqual(['roll', 'move']);
  });

  it('uses an item, which keeps the turn', () => {
    const { state } = applyAction(game({ 0: 'lucky_eight' }), { type: 'use_item', slot: 0 }, fixedRng([]));
    expect(state.turn).toMatchObject({ itemUsed: true, diceSides: 8 });
    expect(state.current).toBe(0);
  });

  it('refuses a second item, an empty slot and a slot that does not exist', () => {
    const used = applyAction(game({ 0: 'lucky_eight', 1: 'lucky_eight' }), { type: 'use_item', slot: 0 }, fixedRng([])).state;
    expect(() => applyAction(used, { type: 'use_item', slot: 1 }, fixedRng([]))).toThrow(ActionError);
    expect(() => applyAction(game(), { type: 'use_item', slot: 2 }, fixedRng([]))).toThrow(/no item/);
    expect(() => applyAction(game(), { type: 'use_item', slot: 7 }, fixedRng([]))).toThrow(/no such/);
  });

  it('needs a square with a player for the cannon', () => {
    const cannon = game({ 0: 'timos_cannon' });
    expect(() => applyAction(cannon, { type: 'use_item', slot: 0 }, fixedRng([2]))).toThrow(ActionError);
    const placed: GameState = { ...cannon, players: cannon.players.map((p, i) => (i === 1 ? { ...p, position: 9 } : p)) };
    expect(() => applyAction(placed, { type: 'use_item', slot: 0, square: 5 }, fixedRng([2]))).toThrow(/Pick a square/);
    const { state, events } = applyAction(placed, { type: 'use_item', slot: 0, square: 9 }, fixedRng([2]));
    expect(events.some((e) => e.type === 'cannon_fired')).toBe(true);
    expect(state.players[1]?.position).toBe(7);
  });

  it('plays a Double Roll in two steps: roll both dice, then choose', () => {
    const doubled = applyAction(game({ 0: 'double_roll' }), { type: 'use_item', slot: 0 }, fixedRng([])).state;
    const rolled = applyAction(doubled, { type: 'roll' }, fixedRng([2, 5]));
    expect(rolled.events.map((e) => e.type)).toEqual(['double_roll']);
    expect(rolled.state.turn.rolls).toEqual([2, 5]);
    expect(rolled.state.current).toBe(0);

    // Nothing else can happen until the player chooses.
    expect(() => applyAction(rolled.state, { type: 'roll' }, fixedRng([1]))).toThrow(/keep one/);
    expect(() => applyAction(rolled.state, { type: 'use_item', slot: 0 }, fixedRng([]))).toThrow(ActionError);
    expect(() => applyAction(rolled.state, { type: 'choose_roll', keep: 2 }, fixedRng([]))).toThrow(/first or the second/);

    const chosen = applyAction(rolled.state, { type: 'choose_roll', keep: 0 }, fixedRng([]));
    expect(chosen.state.players[0]?.position).toBe(2);
    expect(chosen.state.current).toBe(1);
  });

  it('cannot choose a roll when there is nothing to choose from', () => {
    expect(() => applyAction(game(), { type: 'choose_roll', keep: 0 }, fixedRng([]))).toThrow(/no Double Roll/);
  });

  it('refuses everything when the game is over', () => {
    const over: GameState = { ...game(), over: true };
    expect(() => applyAction(over, { type: 'roll' }, fixedRng([1]))).toThrow(/over/);
  });

  it('hands out an item for the dev shortcut, and drops it or swaps it when the stash is full', () => {
    const free = applyAction(game(), { type: 'dev_give_item', item: 'double_roll' }, fixedRng([])).state;
    expect(free.players[0]?.items).toContain('double_roll');
    const full = game({ 0: 'lucky_eight', 1: 'lucky_eight', 2: 'lucky_eight' });
    const dropped = applyAction(full, { type: 'dev_give_item', item: 'double_roll' }, fixedRng([]));
    expect(dropped.events[0]?.type).toBe('item_dropped');
    const swapped = applyAction(full, { type: 'dev_give_item', item: 'double_roll', replace: 1 }, fixedRng([])).state;
    expect(swapped.players[0]?.items).toEqual(['lucky_eight', 'double_roll', 'lucky_eight']);
    expect(() => applyAction(game(), { type: 'dev_give_item', item: 'double_roll', replace: 9 }, fixedRng([]))).toThrow(ActionError);
  });

  it('does not change the state it was given when it refuses', () => {
    const before = game();
    const copy = JSON.stringify(before);
    expect(() => applyAction(before, { type: 'use_item', slot: 2 }, fixedRng([]))).toThrow();
    expect(JSON.stringify(before)).toBe(copy);
  });
});

describe('autoAction', () => {
  it('rolls, and keeps the higher roll after a Double Roll', () => {
    expect(autoAction(game(), fixedRng([]))).toEqual({ type: 'roll' });
    const doubled = applyAction(game({ 0: 'double_roll' }), { type: 'use_item', slot: 0 }, fixedRng([])).state;
    const rolled = applyAction(doubled, { type: 'roll' }, fixedRng([6, 3])).state;
    expect(autoAction(rolled, fixedRng([]))).toEqual({ type: 'choose_roll', keep: 0 });
    const rolled2 = applyAction(doubled, { type: 'roll' }, fixedRng([3, 6])).state;
    expect(autoAction(rolled2, fixedRng([]))).toEqual({ type: 'choose_roll', keep: 1 });
  });

  it('always plays a legal action', () => {
    let state = game();
    for (let i = 0; i < 12 && !state.over; i++) state = applyAction(state, autoAction(state, fixedRng([3])), fixedRng([3])).state;
    expect(state.players[0]?.position).toBeGreaterThan(0);
  });
});

describe('snapshots', () => {
  it('leave out the map, survive JSON, and come back to the same game', () => {
    const state = applyAction(game(), { type: 'roll' }, fixedRng([3])).state;
    const snapshot = toSnapshot(state);
    expect('map' in snapshot).toBe(false);
    const restored = fromSnapshot(map, JSON.parse(JSON.stringify(snapshot)));
    expect(restored).toEqual(state);
  });
});
