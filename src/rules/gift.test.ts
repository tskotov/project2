import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, playTurn } from './game.js';
import { useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { ActionError, applyAction, autoAction } from './session.js';
import { squareKind } from './squares.js';
import type { Character, GameState, PlayerState, Stash } from './types.js';

/** 24 squares: a ladder 2 → 5, a Reroll on 3, a Gift Box on 5, Quicksand on 8, a Campfire on 12, snakes 14 → 8 and 16 → 12. */
const map = parseMap(`
id: t
name: T
squares: 24
layout: { type: zigzag, columns: 6 }
ladders:
  - { from: 2, to: 5 }
snakes:
  - { from: 14, to: 8 }
  - { from: 16, to: 12 }
special:
  - { square: 3, type: reroll }
  - { square: 5, type: gift_box }
  - { square: 8, type: quicksand }
  - { square: 12, type: campfire }
  - { square: 20, type: min }
`);
const limited = parseMap(`
id: t
name: T
squares: 24
layout: { type: zigzag, columns: 6 }
special:
  - { square: 5, type: gift_box }
items: [lucky_eight]
`);

/** Lila (human) and Luna (AI) at the given squares; nobody has bonus items unless `settings` says so. */
function game(positions: Partial<Record<Character, number>>, patch: Partial<Record<Character, Partial<PlayerState>>> = {}, m = map, settings = {}): GameState {
  const state = createGame(
    m,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ],
    { settings: { bonusEvery: 0, ...settings } },
  );
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0, ...patch[p.character] })),
  };
}

const lila = (state: GameState): PlayerState => state.players[0] as PlayerState;
const noRng = fixedRng([]);

describe('the Gift Box square', () => {
  it('is a kind of square', () => {
    expect(squareKind(map, 5)).toBe('gift_box');
  });

  it('is triggered by stopping on it: the player has to choose before the turn passes', () => {
    // Lila 2 + 3 = 5.
    const { state, events } = playTurn(game({ Lila: 2 }), fixedRng([3]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 2, to: 5, reason: 'dice' },
      { type: 'gift_offer', character: 'Lila', square: 5 },
    ]);
    expect(lila(state).position).toBe(5);
    expect(state.pending).toEqual({ character: 'Lila', left: 1, source: 'gift_box' });
    // It is still Lila's turn: the turn passes after the pick.
    expect(currentPlayer(state).character).toBe('Lila');
    expect(state.turn).toMatchObject({ itemUsed: false, doubleRoll: false, rolls: null });
  });

  it('is triggered by a ladder that ends on it', () => {
    const { state, events } = playTurn(game({}), fixedRng([2]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'gift_offer']);
    expect(state.pending?.source).toBe('gift_box');
  });

  it('is triggered by a roll from a Reroll square (a chained effect)', () => {
    // Lila 0 + 3 = 3 (Reroll), rolls 2 → 5.
    const { state, events } = playTurn(game({}), fixedRng([3, 2]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'reroll', 'roll', 'move', 'gift_offer']);
    expect(state.pending?.character).toBe('Lila');
  });

  it('gives nothing to a player who is pushed onto it by a cannon shot (it is not their turn)', () => {
    // Luna stands on 8 and Lila shoots at 8: Luna is pushed back 3 to 5.
    const start = game({ Lila: 1, Luna: 8 }, { Lila: { items: ['timos_cannon', null, null] } });
    const { state, events } = useItem(start, 0, fixedRng([3]), { square: 8 });
    expect(state.players[1]?.position).toBe(5);
    expect(events.some((e) => e.type === 'gift_offer')).toBe(false);
    expect(state.pending).toBeNull();
  });

  it('does not trigger when a player only passes over it', () => {
    const { state, events } = playTurn(game({ Lila: 4 }), fixedRng([2]));
    expect(events.some((e) => e.type === 'gift_offer')).toBe(false);
    expect(state.pending).toBeNull();
    expect(currentPlayer(state).character).toBe('Luna');
  });

  it('does not let the player roll or use an item, only choose', () => {
    const { state } = playTurn(game({ Lila: 2 }, { Lila: { items: ['lucky_eight', null, null] } }), fixedRng([3]));
    expect(() => applyAction(state, { type: 'roll' }, noRng)).toThrow(ActionError);
    expect(() => applyAction(state, { type: 'use_item', slot: 0 }, noRng)).toThrow(/item first/);
  });
});

describe('choosing the gift', () => {
  const opened = (patch: Partial<PlayerState> = {}, m = map): GameState =>
    playTurn(game({ Lila: 2 }, { Lila: patch }, m), fixedRng([3])).state;

  it('puts the item in the stash and passes the turn to the next player', () => {
    const { state, events } = applyAction(opened(), { type: 'choose_item', item: 'double_roll' }, noRng);
    expect(events).toEqual([{ type: 'item_picked', character: 'Lila', item: 'double_roll', slot: 0 }]);
    expect(lila(state).items).toEqual(['double_roll', null, null]);
    expect(state.pending).toBeNull();
    expect(currentPlayer(state).character).toBe('Luna');
    expect(state.turn).toMatchObject({ itemUsed: false, diceSides: 6 });
  });

  it('can take no item: the turn passes all the same', () => {
    const { state, events } = applyAction(opened(), { type: 'choose_item', item: null }, noRng);
    expect(events).toEqual([{ type: 'item_skipped', character: 'Lila' }]);
    expect(lila(state).items).toEqual([null, null, null]);
    expect(currentPlayer(state).character).toBe('Luna');
  });

  it('drops the new item when the stash is full, or replaces one the player holds', () => {
    const full: Stash = ['lucky_eight', 'timos_cannon', 'double_roll'];
    const dropped = applyAction(opened({ items: full }), { type: 'choose_item', item: 'energy_shield' }, noRng);
    expect(dropped.events).toEqual([{ type: 'item_dropped', character: 'Lila', item: 'energy_shield' }]);
    expect(lila(dropped.state).items).toEqual(full);
    expect(currentPlayer(dropped.state).character).toBe('Luna');

    const swapped = applyAction(opened({ items: full }), { type: 'choose_item', item: 'energy_shield', replace: 1 }, noRng);
    expect(swapped.events[0]).toMatchObject({ type: 'item_replaced', item: 'energy_shield', slot: 1, dropped: 'timos_cannon' });
    expect(lila(swapped.state).items).toEqual(['lucky_eight', 'energy_shield', 'double_roll']);
  });

  it('refuses an item that is not on the map', () => {
    const state = opened({}, limited);
    expect(state.pending?.source).toBe('gift_box');
    expect(() => applyAction(state, { type: 'choose_item', item: 'timos_cannon' }, noRng)).toThrow(/not on this map/);
    expect(applyAction(state, { type: 'choose_item', item: 'lucky_eight' }, noRng).state.pending).toBeNull();
  });

  it('is followed by the next player\'s bonus when their turn starts with one', () => {
    // Luna is about to start her 4th turn: a bonus turn with the default settings.
    const start = game({ Lila: 2 }, { Luna: { turns: 3 } }, map, { bonusEvery: 3, firstBonusTurn: 4 });
    const opened2 = playTurn(start, fixedRng([3])).state;
    expect(opened2.pending?.source).toBe('gift_box');
    const { state, events } = applyAction(opened2, { type: 'choose_item', item: null }, noRng);
    expect(currentPlayer(state).character).toBe('Luna');
    expect(state.pending).toEqual({ character: 'Luna', left: 1, source: 'bonus' });
    expect(events.map((e) => e.type)).toEqual(['item_skipped', 'bonus_offer']);
  });

  it('takes the next player\'s Energy Shield down when the turn comes to them', () => {
    const start = game({ Lila: 2 }, { Luna: { shielded: true } });
    const opened2 = playTurn(start, fixedRng([3])).state;
    const { state, events } = applyAction(opened2, { type: 'choose_item', item: null }, noRng);
    expect(events.map((e) => e.type)).toEqual(['item_skipped', 'shield_down']);
    expect(state.players[1]?.shielded).toBe(false);
  });

  it('is chosen at random by the computer and after a timeout (autoAction)', () => {
    const state = opened();
    const action = autoAction(state, fixedRng([0]));
    expect(action).toMatchObject({ type: 'choose_item' });
    expect(applyAction(state, action, noRng).state.pending).toBeNull();
  });

  it('is offered again when the player comes back to the square', () => {
    const second = playTurn(game({ Lila: 4 }), fixedRng([1]));
    expect(second.state.pending?.source).toBe('gift_box');
  });
});

describe('a whole game on a map with a Gift Box', () => {
  it('can be played to the end by the computer', () => {
    let state = game({}, { Lila: { kind: 'ai' } });
    const rng = seededRng(3);
    for (let i = 0; i < 2000 && !state.over; i++) state = applyAction(state, autoAction(state, rng), rng).state;
    expect(state.over).toBe(true);
  });
});
