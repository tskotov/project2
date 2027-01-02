import { describe, expect, it } from 'vitest';
import { playTurn } from './game.js';
import { ITEMS, canUseItem, useItem } from './items.js';
import { kitGame, playerOf } from './itemsTestKit.js';
import { fixedRng } from './rng.js';
import { ActionError, applyAction, autoAction } from './session.js';
import type { Stash } from './types.js';

const TINY: Stash = ['tiny_three', null, null];
const noRng = fixedRng([]);

describe('the Tiny Three item', () => {
  it('is a before-roll item without a target', () => {
    expect(ITEMS.tiny_three).toEqual({ id: 'tiny_three', timing: 'before_roll', targeting: 'none' });
  });

  it('makes this turn\'s die a D3, frees its slot and uses up the turn\'s item', () => {
    const { state, events } = useItem(kitGame({ Lila: 5 }, { Lila: { items: TINY } }), 0, noRng);
    expect(events).toEqual([{ type: 'item_used', character: 'Lila', item: 'tiny_three', slot: 0 }]);
    expect(state.turn).toMatchObject({ diceSides: 3, itemUsed: true });
    expect(playerOf(state, 'Lila').items).toEqual([null, null, null]);
  });

  it('rolls 1 to 3, and the next turn is a D6 again', () => {
    const used = useItem(kitGame({ Lila: 5 }, { Lila: { items: TINY } }), 0, noRng).state;
    const { state, events } = playTurn(used, fixedRng([3]));
    expect(events[0]).toEqual({ type: 'roll', character: 'Lila', value: 3, sides: 3 });
    expect(playerOf(state, 'Lila').position).toBe(8);
    expect(state.turn.diceSides).toBe(6);
    expect(() => playTurn(used, fixedRng([4]))).toThrow(/outside the requested range/);
  });

  it('makes the Reroll square roll a D3 too', () => {
    // Lila 0 + 3 = 3 (Reroll), the extra roll is a D3: a 3 takes her to 6.
    const used = useItem(kitGame({}, { Lila: { items: TINY } }), 0, noRng).state;
    const { events, state } = playTurn(used, fixedRng([3, 3]));
    expect(events.find((e) => e.type === 'roll' && e.value === 3 && e.sides === 3)).toBeDefined();
    expect(events.filter((e) => e.type === 'roll')).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 3 },
      { type: 'roll', character: 'Lila', value: 3, sides: 3 },
    ]);
    expect(playerOf(state, 'Lila').position).toBe(6);
  });

  it('cannot be combined with another item in the same turn', () => {
    const used = useItem(kitGame({}, { Lila: { items: ['tiny_three', 'double_roll', null] } }), 0, noRng).state;
    expect(canUseItem(used, 1)).toBe(false);
    expect(() => applyAction(used, { type: 'use_item', slot: 1 }, noRng)).toThrow(/Only one item/);
  });

  it('can be used anywhere except while stuck in Quicksand (a D3 never gives the 4 needed)', () => {
    const items = { items: TINY };
    expect(canUseItem(kitGame({ Lila: 0 }, { Lila: items }), 0)).toBe(true);
    expect(canUseItem(kitGame({ Lila: 12 }, { Lila: items }), 0)).toBe(true);
    const stuck = kitGame({ Lila: 8 }, { Lila: items });
    expect(canUseItem(stuck, 0)).toBe(false);
    expect(() => applyAction(stuck, { type: 'use_item', slot: 0 }, noRng)).toThrow(ActionError);
  });

  it('is not used by the computer', () => {
    const state = playTurn(kitGame({}, { Luna: { items: TINY } }), fixedRng([1])).state;
    expect(autoAction(state, noRng)).toEqual({ type: 'roll' });
  });
});
