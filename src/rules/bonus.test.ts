import { describe, expect, it } from 'vitest';
import {
  ActionError,
  DEFAULT_SETTINGS,
  applyAction,
  autoAction,
  createGame,
  fixedRng,
  isBonusTurn,
  makeSettings,
  parseMap,
  randomItems,
  seededRng,
  settingsProblems,
  stashOf,
  type GameSettings,
  type GameState,
  type ItemId,
} from './index.js';

const map = parseMap(`
id: t
name: T
squares: 42
layout: { type: zigzag, columns: 7 }
`);

const setups = [
  { character: 'Lila', kind: 'human' },
  { character: 'Luna', kind: 'ai' },
] as const;

function start(settings: Partial<GameSettings> = {}, startItems = {}): GameState {
  return createGame(map, setups, { settings, startItems });
}

const turnsWithBonus = (settings: GameSettings, upTo = 20): number[] =>
  Array.from({ length: upTo }, (_, i) => i + 1).filter((turn) => isBonusTurn(settings, turn));

describe('the item settings', () => {
  it('have the defaults 3 / 1 / 3 / 4', () => {
    expect(DEFAULT_SETTINGS).toEqual({ startingItems: 3, bonusItems: 1, bonusEvery: 3, firstBonusTurn: 4 });
    expect(settingsProblems(DEFAULT_SETTINGS)).toEqual([]);
  });

  it('accept the whole range and refuse values outside it', () => {
    expect(settingsProblems({ startingItems: 0, bonusItems: 0, bonusEvery: 0, firstBonusTurn: 0 })).toEqual([]);
    expect(settingsProblems({ startingItems: 3, bonusItems: 3, bonusEvery: 15, firstBonusTurn: 15 })).toEqual([]);
    for (const bad of [
      { startingItems: 4 },
      { startingItems: -1 },
      { bonusItems: 4 },
      { bonusEvery: 16 },
      { firstBonusTurn: 16 },
      { bonusEvery: 1.5 },
    ]) {
      expect(settingsProblems({ ...DEFAULT_SETTINGS, ...bad })).toHaveLength(1);
      expect(() => makeSettings(bad)).toThrow();
    }
  });
});

describe('which turns start with a bonus', () => {
  it('are 4, 7, 10, ... by default', () => {
    expect(turnsWithBonus(DEFAULT_SETTINGS)).toEqual([4, 7, 10, 13, 16, 19]);
  });

  it('follow "first bonus turn" and "every X turns"', () => {
    expect(turnsWithBonus(makeSettings({ firstBonusTurn: 2, bonusEvery: 5 }))).toEqual([2, 7, 12, 17]);
    expect(turnsWithBonus(makeSettings({ firstBonusTurn: 1, bonusEvery: 1 }), 5)).toEqual([1, 2, 3, 4, 5]);
    expect(turnsWithBonus(makeSettings({ firstBonusTurn: 15, bonusEvery: 3 }))).toEqual([15, 18]);
  });

  it('count turn 0 as turn 1', () => {
    expect(turnsWithBonus(makeSettings({ firstBonusTurn: 0, bonusEvery: 4 }))).toEqual([1, 5, 9, 13, 17]);
  });

  it('never come when bonus items are off (every 0 turns, or 0 items)', () => {
    expect(turnsWithBonus(makeSettings({ bonusEvery: 0 }))).toEqual([]);
    expect(turnsWithBonus(makeSettings({ bonusItems: 0 }))).toEqual([]);
  });
});

describe('createGame with items', () => {
  it('starts everybody with an empty stash (no free Lucky Eight) and the default settings', () => {
    const state = start();
    expect(state.players.map((p) => p.items)).toEqual([stashOf(), stashOf()]);
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    expect(state.pending).toBeNull();
  });

  it('puts the chosen starting items in the first slots', () => {
    const state = start({}, { Lila: ['double_roll', 'double_roll'], Luna: ['timos_cannon', 'energy_shield', 'lucky_eight'] });
    expect(state.players[0]?.items).toEqual(['double_roll', 'double_roll', null]);
    expect(state.players[1]?.items).toEqual(['timos_cannon', 'energy_shield', 'lucky_eight']);
  });

  it('refuses items that are not on the map or too many items', () => {
    const small = parseMap(`
id: s
name: S
squares: 20
layout: { type: zigzag, columns: 5 }
items: [lucky_eight]
`);
    expect(() => createGame(small, setups, { startItems: { Lila: ['double_roll'] } })).toThrow(/not on this map/);
    expect(() => createGame(map, setups, { startItems: { Lila: ['lucky_eight', 'lucky_eight', 'lucky_eight', 'lucky_eight'] } })).toThrow();
  });

  it('counts the first turn of the first player, and starts with a bonus when the first bonus is on turn 1', () => {
    const plain = start();
    expect(plain.players.map((p) => p.turns)).toEqual([1, 0]);
    const bonus = start({ firstBonusTurn: 0, bonusItems: 2 });
    expect(bonus.pending).toEqual({ character: 'Lila', left: 2, source: 'bonus' });
  });
});

describe('the turn counter and the bonus offer', () => {
  /** Plays turns (rolls) until a bonus is offered. */
  function untilBonus(state: GameState): { state: GameState; events: readonly string[] } {
    const rng = seededRng(7);
    let events: readonly string[] = [];
    for (let i = 0; i < 200 && !state.pending && !state.over; i++) {
      const result = applyAction(state, autoAction(state, rng), rng);
      state = result.state;
      events = result.events.map((e) => e.type);
    }
    return { state, events };
  }

  it('offers the bonus at the start of the 4th turn of each player (turns count per player)', () => {
    const { state, events } = untilBonus(start());
    expect(state.pending).toEqual({ character: 'Lila', left: 1, source: 'bonus' });
    expect(state.current).toBe(0);
    expect(state.players.map((p) => p.turns)).toEqual([4, 3]);
    expect(events).toContain('bonus_offer');
  });

  it('does not let the player roll or use an item before choosing', () => {
    const { state } = untilBonus(start({}, { Lila: ['lucky_eight'] }));
    expect(() => applyAction(state, { type: 'roll' }, fixedRng([3]))).toThrow(ActionError);
    expect(() => applyAction(state, { type: 'use_item', slot: 0 }, fixedRng([3]))).toThrow(/item first/);
  });
});

describe('choosing a bonus item', () => {
  const bonusNow = (settings: Partial<GameSettings> = {}, items = {}): GameState =>
    start({ firstBonusTurn: 1, bonusEvery: 1, ...settings }, items);

  it('adds the item to the first free slot and lets the turn go on', () => {
    const state = bonusNow();
    const { state: next, events } = applyAction(state, { type: 'choose_item', item: 'double_roll' }, fixedRng([]));
    expect(next.players[0]?.items).toEqual(['double_roll', null, null]);
    expect(next.pending).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['item_picked']);
    // Now the player can use it and roll.
    expect(applyAction(next, { type: 'use_item', slot: 0 }, fixedRng([])).state.turn.doubleRoll).toBe(true);
    expect(applyAction(next, { type: 'roll' }, fixedRng([2])).state.players[0]?.position).toBe(2);
  });

  it('can be skipped', () => {
    const { state, events } = applyAction(bonusNow(), { type: 'choose_item', item: null }, fixedRng([]));
    expect(state.players[0]?.items).toEqual([null, null, null]);
    expect(state.pending).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['item_skipped']);
  });

  it('asks for every pick when there is more than one item, each of them can be skipped', () => {
    let state = bonusNow({ bonusItems: 3 });
    expect(state.pending?.left).toBe(3);
    state = applyAction(state, { type: 'choose_item', item: 'lucky_eight' }, fixedRng([])).state;
    expect(state.pending?.left).toBe(2);
    state = applyAction(state, { type: 'choose_item', item: null }, fixedRng([])).state;
    expect(state.pending?.left).toBe(1);
    state = applyAction(state, { type: 'choose_item', item: 'energy_shield' }, fixedRng([])).state;
    expect(state.pending).toBeNull();
    expect(state.players[0]?.items).toEqual(['lucky_eight', 'energy_shield', null]);
  });

  it('drops the new item when the stash is full, or replaces the slot that was named', () => {
    const full = { Lila: ['lucky_eight', 'timos_cannon', 'energy_shield'] as ItemId[] };
    const dropped = applyAction(bonusNow({}, full), { type: 'choose_item', item: 'double_roll' }, fixedRng([]));
    expect(dropped.state.players[0]?.items).toEqual(['lucky_eight', 'timos_cannon', 'energy_shield']);
    expect(dropped.events.map((e) => e.type)).toEqual(['item_dropped']);
    expect(dropped.state.pending).toBeNull();

    const replaced = applyAction(bonusNow({}, full), { type: 'choose_item', item: 'double_roll', replace: 1 }, fixedRng([]));
    expect(replaced.state.players[0]?.items).toEqual(['lucky_eight', 'double_roll', 'energy_shield']);
    expect(replaced.events.map((e) => e.type)).toEqual(['item_replaced']);
  });

  it('refuses an item that is not on the map, a bad slot, and a choice when nothing is offered', () => {
    const small = parseMap(`
id: s
name: S
squares: 20
layout: { type: zigzag, columns: 5 }
items: [lucky_eight]
`);
    const state = createGame(small, setups, { settings: { firstBonusTurn: 1 } });
    expect(() => applyAction(state, { type: 'choose_item', item: 'double_roll' }, fixedRng([]))).toThrow(/not on this map/);
    expect(() => applyAction(state, { type: 'choose_item', item: 'lucky_eight', replace: 5 }, fixedRng([]))).toThrow(ActionError);
    expect(() => applyAction(start(), { type: 'choose_item', item: 'lucky_eight' }, fixedRng([]))).toThrow(/no item to choose/);
  });

  it('never changes the state it was given', () => {
    const state = bonusNow();
    const copy = JSON.stringify(state);
    applyAction(state, { type: 'choose_item', item: 'lucky_eight' }, fixedRng([]));
    expect(JSON.stringify(state)).toBe(copy);
  });
});

describe('the computer and the bonus', () => {
  it('picks a random item of the map (the same one for the same random numbers)', () => {
    const state = start({ firstBonusTurn: 1 });
    const one = autoAction(state, seededRng(3));
    expect(one).toEqual(autoAction(state, seededRng(3)));
    expect(one.type).toBe('choose_item');
    if (one.type === 'choose_item') expect(state.map.items).toContain(one.item);
    expect(() => applyAction(state, one, seededRng(3))).not.toThrow();
  });

  it('rolls when nothing is offered', () => {
    expect(autoAction(start(), seededRng(3))).toEqual({ type: 'roll' });
  });

  it('randomItems gives the asked number of items from the map', () => {
    const items = randomItems(map, 5, seededRng(1));
    expect(items).toHaveLength(5);
    for (const item of items) expect(map.items).toContain(item);
  });
});
