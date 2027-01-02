import { describe, expect, it } from 'vitest';
import { playTurn } from './game.js';
import { ITEMS, canUseItem, itemTargets, useItem } from './items.js';
import { kitGame, kitMap, playerOf, type Patch } from './itemsTestKit.js';
import { fixedRng, seededRng } from './rng.js';
import { ActionError, applyAction, autoAction } from './session.js';
import type { Character, GameState, Stash } from './types.js';

const MUD: Stash = ['mud_puddle', null, null];
const noRng = fixedRng([]);

/** Lila holds a Mud Puddle. */
const withMud = (positions: Partial<Record<Character, number>> = {}, patch: Patch = {}): GameState =>
  kitGame(positions, { ...patch, Lila: { items: MUD, ...patch.Lila } });

/** Lila throws a puddle at `target`, then plays a turn (a roll of 1), and the turn is the next player's. */
function throwAndPass(target: Character, positions: Partial<Record<Character, number>> = {}, patch: Patch = {}): ReturnType<typeof playTurn> {
  const thrown = useItem(withMud(positions, patch), 0, noRng, { character: target }).state;
  return playTurn(thrown, fixedRng([1]));
}

describe('the Mud Puddle item', () => {
  it('is a before-roll item that targets a player', () => {
    expect(ITEMS.mud_puddle).toEqual({ id: 'mud_puddle', timing: 'before_roll', targeting: 'player' });
  });

  it('makes the target muddy, frees the slot and uses up the turn\'s item', () => {
    const { state, events } = useItem(withMud(), 0, noRng, { character: 'Luna' });
    expect(events).toEqual([
      { type: 'item_used', character: 'Lila', item: 'mud_puddle', slot: 0 },
      { type: 'mud_thrown', character: 'Lila', target: 'Luna' },
    ]);
    expect(playerOf(state, 'Luna').muddy).toBe(true);
    expect(playerOf(state, 'Lila')).toMatchObject({ muddy: false, items: [null, null, null] });
    expect(state.turn.itemUsed).toBe(true);
  });

  it('needs a target who can be hit', () => {
    expect(() => useItem(withMud(), 0, noRng)).toThrow(/Pick a player/);
    expect(() => useItem(withMud(), 0, noRng, { character: 'Lila' })).toThrow(/Pick a player/);
  });
});

describe('who a player item can be used on (itemTargets)', () => {
  it('is every other player still playing, also one on the start', () => {
    expect(itemTargets(withMud(), 'mud_puddle')).toEqual(['Luna', 'May']);
  });

  it('leaves out finished players, shielded players, players at a Campfire and muddy players', () => {
    const state = withMud({ Luna: 12 }, { May: { shielded: true } });
    expect(itemTargets(state, 'mud_puddle')).toEqual([]);
    const finished = withMud({}, { Luna: { place: 1 }, May: { muddy: true } });
    expect(itemTargets(finished, 'mud_puddle')).toEqual([]);
    expect(itemTargets(withMud({ Luna: 12 }), 'mud_puddle')).toEqual(['May']);
  });

  it('is empty for an item that does not target a player', () => {
    expect(itemTargets(withMud(), 'lucky_eight')).toEqual([]);
  });

  it('makes the item unusable when there is nobody to pick', () => {
    expect(canUseItem(withMud(), 0)).toBe(true);
    const nobody = withMud({ Luna: 12, May: 12 });
    expect(canUseItem(nobody, 0)).toBe(false);
    expect(() => applyAction(nobody, { type: 'use_item', slot: 0, target: 'Luna' }, noRng)).toThrow(ActionError);
  });

  it('is checked by applyAction: a target is needed, and it has to be one of the targets', () => {
    expect(() => applyAction(withMud(), { type: 'use_item', slot: 0 }, noRng)).toThrow(/Pick a player/);
    expect(() => applyAction(withMud({}, { May: { shielded: true } }), { type: 'use_item', slot: 0, target: 'May' }, noRng)).toThrow(ActionError);
    expect(() => applyAction(withMud(), { type: 'use_item', slot: 0, target: 'Lila' }, noRng)).toThrow(ActionError);
    const { events } = applyAction(withMud(), { type: 'use_item', slot: 0, target: 'May' }, noRng);
    expect(events[1]).toEqual({ type: 'mud_thrown', character: 'Lila', target: 'May' });
  });

  it('does not offer a muddy player a second time', () => {
    const thrown = useItem(withMud(), 0, noRng, { character: 'Luna' }).state;
    const second = { ...thrown, players: thrown.players.map((p) => (p.character === 'Lila' ? { ...p, items: MUD } : p)), turn: { ...thrown.turn, itemUsed: false } };
    expect(itemTargets(second, 'mud_puddle')).toEqual(['May']);
  });
});

describe('a muddy player\'s turn', () => {
  it('has a D3 (and the mud is gone), announced by mud_roll', () => {
    const { state, events } = throwAndPass('Luna');
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'mud_roll']);
    expect(events.at(-1)).toEqual({ type: 'mud_roll', character: 'Luna' });
    expect(state.turn.diceSides).toBe(3);
    expect(playerOf(state, 'Luna').muddy).toBe(false);
  });

  it('rolls 1 to 3, and the turn after is a D6 again', () => {
    const { state } = throwAndPass('Luna');
    const { events, state: after } = playTurn(state, fixedRng([2]));
    expect(events[0]).toEqual({ type: 'roll', character: 'Luna', value: 2, sides: 3 });
    expect(() => playTurn(state, fixedRng([4]))).toThrow(/outside the requested range/);
    expect(after.turn.diceSides).toBe(6);
  });

  it('is not the turn of the player who threw it (it waits for the target\'s turn)', () => {
    const { state } = throwAndPass('May');
    expect(state.turn.diceSides).toBe(6); // Luna's turn is normal
    expect(playerOf(state, 'May').muddy).toBe(true);
    const afterLuna = playTurn(state, fixedRng([1])).state;
    expect(afterLuna.turn.diceSides).toBe(3); // May's turn
    expect(playerOf(afterLuna, 'May').muddy).toBe(false);
  });

  it('can be shrugged off with a Lucky Eight (the last one wins)', () => {
    const { state } = throwAndPass('Luna', {}, { Luna: { items: ['lucky_eight', null, null] } });
    expect(state.turn.diceSides).toBe(3);
    const used = useItem(state, 0, noRng).state;
    expect(used.turn.diceSides).toBe(8);
  });

  it('makes a Double Roll roll two D3s', () => {
    const { state } = throwAndPass('Luna', {}, { Luna: { items: ['double_roll', null, null] } });
    const used = useItem(state, 0, noRng).state;
    const rolled = applyAction(used, { type: 'roll' }, fixedRng([2, 3]));
    expect(rolled.events[0]).toEqual({ type: 'double_roll', character: 'Luna', values: [2, 3], sides: 3 });
  });

  it('makes the Reroll square roll a D3 too', () => {
    // Luna is muddy: 0 + 3 = 3 (Reroll), the extra roll is a D3 as well.
    const { state } = throwAndPass('Luna');
    const { events } = playTurn(state, fixedRng([3, 2]));
    expect(events.filter((e) => e.type === 'roll').map((e) => (e.type === 'roll' ? e.sides : 0))).toEqual([3, 3]);
  });

  it('keeps a stuck player in the Quicksand (a D3 never gives a 4)', () => {
    const { state } = throwAndPass('Luna', { Luna: 8 });
    const { events } = playTurn(state, fixedRng([3]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'quicksand_stuck']);
    expect(playerOf(state, 'Luna').position).toBe(8);
  });

  it('is prevented by an Energy Shield raised before, and not removed by one raised after', () => {
    expect(itemTargets(withMud({}, { Luna: { shielded: true } }), 'mud_puddle')).toEqual(['May']);
    const { state } = throwAndPass('Luna');
    const shielded = { ...state, players: state.players.map((p) => (p.character === 'Luna' ? { ...p, muddy: true, shielded: true } : p)) };
    expect(playerOf(shielded, 'Luna').muddy).toBe(true);
  });

  it('reaches the next player also when the turn passes after a Gift Box pick', () => {
    const map = { ...kitMap, special: [...kitMap.special, { square: 9, type: 'gift_box' as const }] };
    const start = kitGame({ Lila: 6 }, { Luna: { muddy: true } }, map);
    const opened = playTurn(start, fixedRng([3])).state; // Lila 6 + 3 = 9: a Gift Box
    expect(opened.pending?.source).toBe('gift_box');
    const { state, events } = applyAction(opened, { type: 'choose_item', item: null }, noRng);
    expect(events.map((e) => e.type)).toEqual(['item_skipped', 'mud_roll']);
    expect(state.turn.diceSides).toBe(3);
    expect(playerOf(state, 'Luna').muddy).toBe(false);
  });

  it('is played by the computer like any turn', () => {
    const { state } = throwAndPass('Luna');
    expect(autoAction(state, noRng)).toEqual({ type: 'roll' });
  });
});

describe('a simulation with Mud Puddles', () => {
  it('always ends, and nobody starts their turn muddy', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed);
      let state = kitGame({}, {});
      state = { ...state, players: state.players.map((p) => ({ ...p, items: ['mud_puddle', 'mud_puddle', 'energy_shield'] })) };
      for (let i = 0; i < 5000 && !state.over; i++) {
        const slot = rng.int(0, 2);
        if (canUseItem(state, slot) && rng.int(0, 1) === 1) {
          const item = state.players[state.current]?.items[slot];
          const targets = item === 'mud_puddle' ? itemTargets(state, item) : [];
          const target = targets[rng.int(0, Math.max(0, targets.length - 1))];
          state = useItem(state, slot, rng, { character: target }).state;
        }
        state = applyAction(state, autoAction(state, rng), rng).state;
        if (!state.over) expect(state.players[state.current]?.muddy).toBe(false);
      }
      expect(state.over, `seed ${seed}`).toBe(true);
    }
  }, 60_000);
});
