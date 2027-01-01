import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng } from './rng.js';
import type { Character, GameState, MapDef, Stash } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

const BOTH: Stash = ['lucky_eight', 'timos_cannon', null];

/** Lila (human), Luna (AI) at the given squares. Lila holds `items`. */
function game(positions: Partial<Record<Character, number>>, items: Stash, map: MapDef = starter): GameState {
  const state = createGame(
    map,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ],
    // Luna holds a Lucky Eight (when the map has that item).
    { startItems: map.items.includes('lucky_eight') ? { Luna: ['lucky_eight'] } : {} },
  );
  return {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      position: positions[p.character] ?? 0,
      items: p.character === 'Lila' ? items : p.items,
    })),
  };
}

describe('Mice Square on Map 42', () => {
  it('is on squares 10 and 30', () => {
    expect(starter.special.filter((s) => s.type === 'mice').map((s) => s.square)).toEqual([10, 30]);
  });
});

describe('Mice Square: a mouse steals an item', () => {
  it('steals the item the rng picks, and the item is gone', () => {
    // Lila 7 + 3 = 10. Two items; the mouse takes the second one (index 1 of the held items).
    const { state, events } = playTurn(game({ Lila: 7 }, BOTH), fixedRng([3, 1]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 7, to: 10, reason: 'dice' },
      { type: 'mouse_stole', character: 'Lila', item: 'timos_cannon', slot: 1 },
    ]);
    expect(state.players[0]).toMatchObject({ position: 10, items: ['lucky_eight', null, null] });
  });

  it('can steal the first one instead', () => {
    const { state, events } = playTurn(game({ Lila: 7 }, BOTH), fixedRng([3, 0]));
    expect(events.at(-1)).toEqual({ type: 'mouse_stole', character: 'Lila', item: 'lucky_eight', slot: 0 });
    expect(state.players[0]?.items).toEqual([null, 'timos_cannon', null]);
  });

  it('chooses only among the items held, whatever their slots', () => {
    // Items in slots 0 and 2: index 1 is the one in slot 2.
    const { events } = playTurn(game({ Lila: 7 }, ['lucky_eight', null, 'timos_cannon']), fixedRng([3, 1]));
    expect(events.at(-1)).toEqual({ type: 'mouse_stole', character: 'Lila', item: 'timos_cannon', slot: 2 });
  });

  it('takes the only item', () => {
    const { state } = playTurn(game({ Lila: 7 }, ['lucky_eight', null, null]), fixedRng([3, 0]));
    expect(state.players[0]?.items).toEqual([null, null, null]);
  });

  it('only steals from the player who stopped there', () => {
    const { state } = playTurn(game({ Lila: 7, Luna: 5 }, BOTH), fixedRng([3, 0]));
    expect(state.players[1]?.items).toEqual(['lucky_eight', null, null]);
  });

  it('steals from an AI player as well', () => {
    const turn = game({ Luna: 7 }, BOTH);
    const luna = { ...turn, current: 1 };
    const { state, events } = playTurn(luna, fixedRng([3, 0]));
    expect(events.at(-1)).toEqual({ type: 'mouse_stole', character: 'Luna', item: 'lucky_eight', slot: 0 });
    expect(state.players[1]?.items).toEqual([null, null, null]);
  });

  it('hits the other mice square (30) too', () => {
    const { events } = playTurn(game({ Lila: 24 }, BOTH), fixedRng([6, 0]));
    expect(events.at(-1)).toMatchObject({ type: 'mouse_stole', character: 'Lila' });
  });
});

describe('Mice Square: nothing to steal', () => {
  it('the mouse finds nothing, and does not use the rng', () => {
    // Only the roll is given: asking the rng for anything else would throw.
    const { state, events } = playTurn(game({ Lila: 7 }, [null, null, null]), fixedRng([3]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 7, to: 10, reason: 'dice' },
      { type: 'mouse_found_nothing', character: 'Lila' },
    ]);
    expect(state.players[0]).toMatchObject({ position: 10, items: [null, null, null] });
  });
});

describe('Mice Square: only when you stop on it', () => {
  it('does nothing when the player passes over it', () => {
    const { state, events } = playTurn(game({ Lila: 8 }, BOTH), fixedRng([3]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move']);
    expect(state.players[0]?.items).toEqual(BOTH);
  });

  it('works when a Min Square pushes the player onto it (33 → 30)', () => {
    const { state, events } = playTurn(game({ Lila: 27 }, ['lucky_eight', null, null]), fixedRng([6, 3, 0]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'mouse_stole']);
    expect(state.players[0]).toMatchObject({ position: 30, items: [null, null, null] });
  });

  it("works when Timo's Cannon pushes a player onto it", () => {
    const state = game({ Lila: 3, Luna: 12 }, ['timos_cannon', null, null]);
    const { state: after, events } = useItem(state, 0, fixedRng([2, 0]), { square: 12 });
    expect(events.map((e) => e.type)).toEqual(['item_used', 'cannon_fired', 'move', 'mouse_stole']);
    expect(events.at(-1)).toEqual({ type: 'mouse_stole', character: 'Luna', item: 'lucky_eight', slot: 0 });
    expect(after.players[1]).toMatchObject({ position: 10, items: [null, null, null] });
  });

  it("robs every player Timo's Cannon pushes onto it, one after the other, each from their own stash", () => {
    // Lila (who shoots) and Luna both stand on 12; the shot moves both of them back 2, onto the mice on 10.
    const state = game({ Lila: 12, Luna: 12 }, ['timos_cannon', 'lucky_eight', null]);
    const { state: after, events } = useItem(state, 0, fixedRng([2, 0, 0]), { square: 12 });
    expect(events).toEqual([
      { type: 'item_used', character: 'Lila', item: 'timos_cannon', slot: 0 },
      { type: 'cannon_fired', character: 'Lila', square: 12, steps: 2, blocked: [] },
      { type: 'move', character: 'Lila', from: 12, to: 10, reason: 'cannon' },
      { type: 'mouse_stole', character: 'Lila', item: 'lucky_eight', slot: 1 },
      { type: 'move', character: 'Luna', from: 12, to: 10, reason: 'cannon' },
      { type: 'mouse_stole', character: 'Luna', item: 'lucky_eight', slot: 0 },
    ]);
    expect(after.players.map((p) => [p.position, p.items])).toEqual([
      [10, [null, null, null]],
      [10, [null, null, null]],
    ]);
  });

  it('works at the top of a ladder', () => {
    const map: MapDef = {
      id: 'ladder-mice',
      name: 'Ladder mice',
      squares: 20,
      layout: { type: 'zigzag', columns: 5 },
      ladders: [{ from: 2, to: 5 }],
      snakes: [],
      special: [{ square: 5, type: 'mice' }],
      items: [],
    };
    const { events } = playTurn(game({}, ['lucky_eight', null, null], map), fixedRng([2, 0]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'mouse_stole']);
  });
});
