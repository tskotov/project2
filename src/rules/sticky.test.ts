import { describe, expect, it } from 'vitest';
import { playTurn } from './game.js';
import { ITEMS, canUseItem, itemTargets, useItem } from './items.js';
import { kitGame, playerOf, type Patch } from './itemsTestKit.js';
import { fixedRng, seededRng } from './rng.js';
import { ActionError, applyAction, autoAction } from './session.js';
import type { Character, GameState, Stash } from './types.js';

const STICKY: Stash = ['sticky_fingers', null, null];
const noRng = fixedRng([]);

/** Lila holds Sticky Fingers; Luna holds a Timo's Cannon and a Double Roll; May holds nothing. */
const game = (positions: Partial<Record<Character, number>> = {}, patch: Patch = {}): GameState =>
  kitGame(positions, {
    Lila: { items: STICKY },
    Luna: { items: ['timos_cannon', null, 'double_roll'] },
    ...patch,
  });

describe('the Sticky Fingers item', () => {
  it('is a before-roll item that targets a player', () => {
    expect(ITEMS.sticky_fingers).toEqual({ id: 'sticky_fingers', timing: 'before_roll', targeting: 'player' });
  });

  it('can only be used on players who hold an item', () => {
    expect(itemTargets(game(), 'sticky_fingers')).toEqual(['Luna']); // May holds nothing
    expect(itemTargets(game({}, { May: { items: ['lucky_eight', null, null] } }), 'sticky_fingers')).toEqual(['Luna', 'May']);
  });

  it('cannot be used when nobody holds an item, or everybody who does is protected', () => {
    expect(canUseItem(game({}, { Luna: { items: [null, null, null] } }), 0)).toBe(false);
    expect(canUseItem(game({ Luna: 12 }), 0)).toBe(false); // Campfire
    expect(canUseItem(game({}, { Luna: { items: ['timos_cannon', null, null], shielded: true } }), 0)).toBe(false);
    expect(canUseItem(game(), 0)).toBe(true);
  });

  it('is checked by applyAction (a protected or empty-handed player cannot be picked)', () => {
    expect(() => applyAction(game(), { type: 'use_item', slot: 0 }, noRng)).toThrow(ActionError);
    expect(() => applyAction(game(), { type: 'use_item', slot: 0, target: 'May' }, fixedRng([0]))).toThrow(ActionError);
    expect(() => applyAction(game({ Luna: 12 }, { May: { items: ['lucky_eight', null, null] } }), { type: 'use_item', slot: 0, target: 'Luna' }, fixedRng([0]))).toThrow(ActionError);
  });
});

describe('stealing', () => {
  it('moves the item the rng picks from the victim to the thief\'s freed slot', () => {
    // Luna holds two items; index 1 of the held ones is the Double Roll (slot 2).
    const { state, events } = useItem(game(), 0, fixedRng([1]), { character: 'Luna' });
    expect(events).toEqual([
      { type: 'item_used', character: 'Lila', item: 'sticky_fingers', slot: 0 },
      { type: 'item_stolen', character: 'Lila', victim: 'Luna', item: 'double_roll', slot: 0, fromSlot: 2 },
    ]);
    expect(playerOf(state, 'Lila').items).toEqual(['double_roll', null, null]);
    expect(playerOf(state, 'Luna').items).toEqual(['timos_cannon', null, null]);
  });

  it('can take the first item instead', () => {
    const { state, events } = useItem(game(), 0, fixedRng([0]), { character: 'Luna' });
    expect(events.at(-1)).toMatchObject({ item: 'timos_cannon', fromSlot: 0 });
    expect(playerOf(state, 'Luna').items).toEqual([null, null, 'double_roll']);
  });

  it('takes the only item a player holds', () => {
    const start = game({}, { Luna: { items: [null, 'energy_shield', null] } });
    const { state } = useItem(start, 0, fixedRng([0]), { character: 'Luna' });
    expect(playerOf(state, 'Luna').items).toEqual([null, null, null]);
    expect(playerOf(state, 'Lila').items).toEqual(['energy_shield', null, null]);
  });

  it('always has room: the slot of the Sticky Fingers was freed, even when the thief holds two other items', () => {
    const start = game({}, { Lila: { items: ['lucky_eight', 'sticky_fingers', 'energy_shield'] } });
    const { state } = useItem(start, 1, fixedRng([0]), { character: 'Luna' });
    expect(playerOf(state, 'Lila').items).toEqual(['lucky_eight', 'timos_cannon', 'energy_shield']);
  });

  it('does not let the thief use the stolen item in the same turn, but the next turn', () => {
    const { state } = useItem(game(), 0, fixedRng([0]), { character: 'Luna' });
    expect(state.turn.itemUsed).toBe(true);
    expect(canUseItem(state, 0)).toBe(false);
    expect(() => applyAction(state, { type: 'use_item', slot: 0, square: 1 }, noRng)).toThrow(/Only one item/);
    // Lila rolls; the turn comes round to her again (Luna, May play), and she can use the cannon.
    let next = playTurn(state, fixedRng([1])).state;
    next = playTurn(next, fixedRng([1])).state;
    next = playTurn(next, fixedRng([1])).state;
    expect(next.players[next.current]?.character).toBe('Lila');
    expect(canUseItem(next, 0)).toBe(true);
  });

  it('is played by the computer like any turn (it does not use items)', () => {
    const state = playTurn(game(), fixedRng([1])).state;
    expect(autoAction(state, noRng)).toEqual({ type: 'roll' });
  });
});

describe('a simulation with Sticky Fingers', () => {
  it('always ends, and items are never lost or made up by a steal', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed);
      let state = kitGame({}, {});
      state = { ...state, players: state.players.map((p) => ({ ...p, items: ['sticky_fingers', 'lucky_eight', null] })) };
      for (let i = 0; i < 5000 && !state.over; i++) {
        const slot = rng.int(0, 2);
        if (canUseItem(state, slot) && rng.int(0, 1) === 1) {
          const item = state.players[state.current]?.items[slot];
          const before = state.players.reduce((n, p) => n + p.items.filter(Boolean).length, 0);
          const targets = item === 'sticky_fingers' ? itemTargets(state, item) : [];
          const target = targets[rng.int(0, Math.max(0, targets.length - 1))];
          state = useItem(state, slot, rng, { character: target }).state;
          const after = state.players.reduce((n, p) => n + p.items.filter(Boolean).length, 0);
          // The item used is gone; a steal only moves an item from one player to another.
          expect(after, `seed ${seed}`).toBe(before - 1);
        }
        state = applyAction(state, autoAction(state, rng), rng).state;
      }
      expect(state.over, `seed ${seed}`).toBe(true);
    }
  }, 60_000);
});
