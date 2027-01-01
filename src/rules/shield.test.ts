import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { applyAction } from './session.js';
import { ITEMS, canUseItem, cannonTargets, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { ITEM_IDS, type Character, type GameState, type MapDef, type PlayerState, type Stash } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

const SHIELD: Stash = ['energy_shield', null, null];
const CANNON: Stash = ['timos_cannon', null, null];
const noRng = fixedRng([]);

/** Lila, Luna and May at the given squares. `patch` changes single players (items, shield). */
function game(
  positions: Partial<Record<Character, number>>,
  patch: Partial<Record<Character, Partial<PlayerState>>> = {},
  map: MapDef = starter,
): GameState {
  const state = createGame(map, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
    { character: 'May', kind: 'human' },
  ]);
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0, ...patch[p.character] })),
  };
}

const who = (state: GameState, character: Character): PlayerState => {
  const player = state.players.find((p) => p.character === character);
  if (!player) throw new Error(`no ${character}`);
  return player;
};

describe('the Energy Shield item', () => {
  it('is a before-roll item without a target, and is one of the items of the game', () => {
    expect(ITEMS.energy_shield).toEqual({ id: 'energy_shield', timing: 'before_roll', targeting: 'none' });
    expect(ITEM_IDS).toContain('energy_shield');
  });

  it('nobody starts under a shield', () => {
    expect(game({}).players.every((p) => !p.shielded)).toBe(true);
  });

  it('raises the shield, frees the slot and uses the one item of the turn', () => {
    const { state, events } = useItem(game({}, { Lila: { items: SHIELD } }), 0, noRng);
    expect(events).toEqual([{ type: 'item_used', character: 'Lila', item: 'energy_shield', slot: 0 }]);
    expect(who(state, 'Lila')).toMatchObject({ shielded: true, items: [null, null, null] });
    expect(who(state, 'Luna').shielded).toBe(false);
    expect(state.turn.itemUsed).toBe(true);
    expect(state.turn.diceSides).toBe(6);
    expect(canUseItem(state, 0)).toBe(false);
  });

  it('is not used up by rolling: the player rolls and moves as usual', () => {
    const { state } = useItem(game({}, { Lila: { items: SHIELD } }), 0, noRng);
    const turn = playTurn(state, fixedRng([4]));
    expect(who(turn.state, 'Lila')).toMatchObject({ position: 4, shielded: true });
  });
});

describe('how long the shield lasts', () => {
  it('stays up while the other players take their turns, and drops when the turn comes back', () => {
    let state = useItem(game({}, { Lila: { items: SHIELD } }), 0, noRng).state;
    const lila = playTurn(state, fixedRng([1]));
    state = lila.state;
    expect(lila.events.some((e) => e.type === 'shield_down')).toBe(false);

    const luna = playTurn(state, fixedRng([1]));
    state = luna.state;
    expect(who(state, 'Lila').shielded).toBe(true);
    expect(luna.events.some((e) => e.type === 'shield_down')).toBe(false);

    const may = playTurn(state, fixedRng([1]));
    state = may.state;
    // May's turn is over, so it is Lila's turn again: the shield is gone.
    expect(state.current).toBe(0);
    expect(may.events.at(-1)).toEqual({ type: 'shield_down', character: 'Lila' });
    expect(who(state, 'Lila').shielded).toBe(false);
  });

  it('with two players, drops at the end of the other player\'s turn', () => {
    const two = createGame(starter, [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ]);
    const state = useItem({ ...two, players: two.players.map((p, i) => (i === 0 ? { ...p, items: SHIELD } : p)) }, 0, noRng).state;
    const afterLila = playTurn(state, fixedRng([1])).state;
    expect(who(afterLila, 'Lila').shielded).toBe(true);
    const afterLuna = playTurn(afterLila, fixedRng([1]));
    expect(afterLuna.events.at(-1)).toEqual({ type: 'shield_down', character: 'Lila' });
    expect(who(afterLuna.state, 'Lila').shielded).toBe(false);
  });

  it('only drops the shield of the player whose turn comes', () => {
    // Luna and May are both shielded; after Lila's turn it is Luna's turn: only Luna's shield drops.
    const state = game({}, { Luna: { shielded: true }, May: { shielded: true } });
    const turn = playTurn(state, fixedRng([1]));
    expect(turn.events.at(-1)).toEqual({ type: 'shield_down', character: 'Luna' });
    expect(who(turn.state, 'Luna').shielded).toBe(false);
    expect(who(turn.state, 'May').shielded).toBe(true);
  });
});

describe("the shield against Timo's Cannon", () => {
  it('a shielded player on the square is not pushed back, the others are', () => {
    const state = game({ Lila: 3, Luna: 10, May: 10 }, { Lila: { items: CANNON }, Luna: { shielded: true } });
    const { state: after, events } = useItem(state, 0, fixedRng([2]), { square: 10 });
    expect(who(after, 'Luna').position).toBe(10);
    expect(who(after, 'May').position).toBe(8);
    expect(events).toEqual([
      { type: 'item_used', character: 'Lila', item: 'timos_cannon', slot: 0 },
      { type: 'cannon_fired', character: 'Lila', square: 10, steps: 2, blocked: ['Luna'] },
      { type: 'move', character: 'May', from: 10, to: 8, reason: 'cannon' },
    ]);
  });

  it('the shield is still up afterwards (it lasts until the turn comes back)', () => {
    const state = game({ Lila: 3, Luna: 10, May: 10 }, { Lila: { items: CANNON }, Luna: { shielded: true } });
    expect(who(useItem(state, 0, fixedRng([2]), { square: 10 }).state, 'Luna').shielded).toBe(true);
  });

  it('a square where everybody is shielded cannot be targeted', () => {
    const state = game({ Lila: 3, Luna: 10, May: 10 }, { Lila: { items: CANNON }, Luna: { shielded: true }, May: { shielded: true } });
    expect(cannonTargets(state)).toEqual([3]);
    expect(() => useItem(state, 0, fixedRng([1]), { square: 10 })).toThrow(/at least one player/);
  });

  it('a square with at least one player who is not shielded still can', () => {
    const state = game({ Lila: 3, Luna: 10, May: 10 }, { Lila: { items: CANNON }, Luna: { shielded: true } });
    expect(cannonTargets(state)).toEqual([3, 10]);
  });

  it('the cannon cannot be used when every player on the board is shielded (the shooter is never shielded on their own turn)', () => {
    const state = game({ Lila: 0, Luna: 10, May: 12 }, { Lila: { items: CANNON }, Luna: { shielded: true }, May: { shielded: true } });
    expect(cannonTargets(state)).toEqual([]);
    expect(canUseItem(state, 0)).toBe(false);
  });

  it('the shooter standing on the square is pushed back as well, but not the shielded player next to them', () => {
    const state = game({ Lila: 10, Luna: 10 }, { Lila: { items: CANNON }, Luna: { shielded: true } });
    const { state: after } = useItem(state, 0, fixedRng([1]), { square: 10 });
    expect(who(after, 'Lila').position).toBe(9 + 15); // pushed to 9, the ladder takes them to 24
    expect(who(after, 'Luna').position).toBe(10);
  });
});

describe('what the shield does not stop', () => {
  it("the player's own moves and squares still work: a mouse still steals from a shielded player", () => {
    const state = game({ Lila: 7 }, { Lila: { shielded: true, items: ['lucky_eight', null, null] } });
    const { events, state: after } = playTurn(state, fixedRng([3, 0]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'mouse_stole']);
    expect(who(after, 'Lila').items).toEqual([null, null, null]);
  });
});

describe('the shield and the end of a turn', () => {
  it('drops the shield of the next player when a cannon shot finishes the shooter', () => {
    const ladderMap: MapDef = {
      id: 'finish',
      name: 'Finish',
      squares: 20,
      layout: { type: 'zigzag', columns: 5 },
      ladders: [{ from: 9, to: 20 }],
      snakes: [],
      special: [],
      items: [],
    };
    const state = game({ Lila: 10, Luna: 3 }, { Lila: { items: CANNON }, Luna: { shielded: true } }, ladderMap);
    const { state: after, events } = useItem(state, 0, fixedRng([1]), { square: 10 });
    expect(who(after, 'Lila').place).toBe(1);
    expect(after.current).toBe(1); // Luna's turn
    expect(events.at(-1)).toEqual({ type: 'shield_down', character: 'Luna' });
    expect(who(after, 'Luna').shielded).toBe(false);
  });
});

describe('simulation with shields and cannons', () => {
  it('games always end, and nobody starts their turn under a shield', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let state = createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'human' },
        { character: 'Jake', kind: 'ai' },
      ]);
      state = { ...state, players: state.players.map((p) => ({ ...p, items: ['energy_shield', 'timos_cannon', 'energy_shield'] })) };
      let turns = 0;
      while (!state.over) {
        const slot = rng.int(0, 2);
        if (canUseItem(state, slot) && rng.int(0, 1) === 1) {
          const targets = cannonTargets(state);
          const item = state.players[state.current]?.items[slot];
          const square = item === 'timos_cannon' ? targets[rng.int(0, targets.length - 1)] : undefined;
          state = useItem(state, slot, rng, { square }).state;
          if (state.over) break;
        }
        state = playTurn(state, rng).state;
        // A player who stopped on a Gift Box chooses first (nothing here), and then the turn passes.
        if (state.pending?.source === 'gift_box') state = applyAction(state, { type: 'choose_item', item: null }, rng).state;
        if (!state.over) expect(state.players[state.current]?.shielded).toBe(false);
        expect(++turns).toBeLessThan(5000);
      }
      expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3, 4]);
    }
  }, 30_000);
});
