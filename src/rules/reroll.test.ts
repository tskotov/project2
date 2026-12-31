import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { MAX_CHAIN_EFFECTS, type Character, type GameState, type MapDef, type SpecialSquare } from './types.js';

const read = (file: string): MapDef => parseMap(readFileSync(new URL(`../../maps/${file}`, import.meta.url), 'utf8'));
const starter = read('starter-42.yaml');
const spiral = read('spiral-49.yaml');

/** A small plain map with the given special squares and ladders. */
function smallMap(special: readonly SpecialSquare[], extra: Partial<MapDef> = {}): MapDef {
  return {
    id: 'small',
    name: 'Small',
    squares: 20,
    layout: { type: 'zigzag', columns: 5 },
    ladders: [],
    snakes: [],
    special,
    items: [],
    ...extra,
  };
}

const reroll = (square: number): SpecialSquare => ({ square, type: 'reroll' });

/** Lila (human), Luna (AI) and May (human), at the given squares. */
function game(map: MapDef, positions: Partial<Record<Character, number>> = {}): GameState {
  const state = createGame(map, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
    { character: 'May', kind: 'human' },
  ]);
  return { ...state, players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0 })) };
}

describe('the Reroll square on the maps', () => {
  it('Map 42 has one, and the Spiral has two', () => {
    expect(starter.special.filter((s) => s.type === 'reroll').map((s) => s.square)).toEqual([27]);
    expect(spiral.special.filter((s) => s.type === 'reroll').map((s) => s.square)).toEqual([21, 29]);
  });

  it('are never on a square a Min Square can push a player onto', () => {
    for (const map of [starter, spiral]) {
      for (const { square } of map.special.filter((s) => s.type === 'min')) {
        for (let back = 1; back <= 3; back++) {
          expect(map.special.some((s) => s.square === square - back && s.type === 'reroll'), `${map.name}: Min ${square} - ${back}`).toBe(false);
        }
      }
    }
  });
});

describe('stopping on a Reroll square', () => {
  it('rolls again right away, and moves on from there', () => {
    const state = game(smallMap([reroll(5)]), { Lila: 2 });
    const { state: after, events } = playTurn(state, fixedRng([3, 4]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 2, to: 5, reason: 'dice' },
      { type: 'reroll', character: 'Lila', square: 5 },
      { type: 'roll', character: 'Lila', value: 4, sides: 6 },
      { type: 'move', character: 'Lila', from: 5, to: 9, reason: 'dice' },
    ]);
    expect(after.players[0]?.position).toBe(9);
    expect(after.current).toBe(1); // then the turn passes as usual
  });

  it('does nothing when the player only passes over it', () => {
    const { events } = playTurn(game(smallMap([reroll(5)]), { Lila: 2 }), fixedRng([4]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move']);
  });

  it('the new roll can land on a ladder, a snake or another special square', () => {
    const map = smallMap([reroll(5)], { ladders: [{ from: 8, to: 14 }] });
    const { events } = playTurn(game(map, { Lila: 2 }), fixedRng([3, 3]));
    expect(events.at(-1)).toMatchObject({ type: 'move', from: 8, to: 14, reason: 'ladder' });
  });

  it('the new roll can finish the game for the player', () => {
    const { state, events } = playTurn(game(smallMap([reroll(15)]), { Lila: 12 }), fixedRng([3, 6]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'reroll', 'roll', 'move', 'finish']);
    expect(state.players[0]).toMatchObject({ position: 20, place: 1 });
  });

  it('can chain into another Reroll square: the player rolls again again', () => {
    const state = game(smallMap([reroll(3), reroll(5)]), { Lila: 0 });
    const { events, state: after } = playTurn(state, fixedRng([3, 2, 4]));
    expect(events.filter((e) => e.type === 'reroll')).toHaveLength(2);
    expect(after.players[0]?.position).toBe(9);
  });

  it('is limited like every chain of effects: after 10 the player stays where they are', () => {
    // Rerolls on squares 1 to 12: rolling a 1 every time walks along them, triggering one after another.
    const map = smallMap(Array.from({ length: 12 }, (_, i) => reroll(i + 1)));
    const { events, state } = playTurn(game(map), fixedRng(Array.from({ length: MAX_CHAIN_EFFECTS + 1 }, () => 1)));
    expect(events.filter((e) => e.type === 'reroll')).toHaveLength(MAX_CHAIN_EFFECTS);
    expect(events.at(-1)).toEqual({ type: 'chain_limit', character: 'Lila', position: MAX_CHAIN_EFFECTS + 1 });
    expect(state.players[0]?.position).toBe(MAX_CHAIN_EFFECTS + 1);
    expect(state.current).toBe(1);
  });

  it('works when a Min Square or a ladder moves the player onto it during their own turn', () => {
    const map = smallMap([reroll(10)], { ladders: [{ from: 4, to: 10 }] });
    const { events } = playTurn(game(map, { Lila: 1 }), fixedRng([3, 2]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'reroll', 'roll', 'move']);
  });
});

describe('the Reroll uses the same die as the turn', () => {
  it('a Lucky Eight turn rerolls with a D8', () => {
    let state = game(smallMap([reroll(5)]), { Lila: 2 });
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, items: ['lucky_eight', null, null] } : p)) };
    state = useItem(state, 0, fixedRng([])).state;
    const { events } = playTurn(state, fixedRng([3, 8]));
    expect(events.filter((e) => e.type === 'roll')).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 8 },
      { type: 'roll', character: 'Lila', value: 8, sides: 8 },
    ]);
  });

  it('is an ordinary single roll, even after a Double Roll', () => {
    let state = game(smallMap([reroll(5)]), { Lila: 2 });
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, items: ['double_roll', null, null] } : p)) };
    state = useItem(state, 0, fixedRng([])).state;
    // The Double Roll nobody rolled: two dice (1 and 3), the higher is kept; the Reroll then rolls one die (2).
    const { events } = playTurn(state, fixedRng([1, 3, 2]));
    expect(events.map((e) => e.type)).toEqual(['double_roll', 'roll', 'move', 'reroll', 'roll', 'move']);
  });
});

describe("a player pushed onto a Reroll square by somebody else's item", () => {
  it('does not get a free roll in somebody else\'s turn', () => {
    const map = smallMap([reroll(8)]);
    let state = game(map, { Lila: 3, Luna: 10 });
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, items: ['timos_cannon', null, null] } : p)) };
    // The cannon at 10 pushes Luna back 2, onto the Reroll on 8: nothing else happens (the rng has nothing more to give).
    const { state: after, events } = useItem(state, 0, fixedRng([2]), { square: 10 });
    expect(after.players[1]?.position).toBe(8);
    expect(events.map((e) => e.type)).toEqual(['item_used', 'cannon_fired', 'move']);
  });
});

describe('simulation with Reroll squares', () => {
  it('games on both maps always end with a full ranking', () => {
    for (const map of [starter, spiral]) {
      for (let seed = 1; seed <= 100; seed++) {
        const rng = seededRng(seed);
        let state = createGame(map, [
          { character: 'Lila', kind: 'human' },
          { character: 'Luna', kind: 'ai' },
          { character: 'May', kind: 'human' },
        ]);
        let turns = 0;
        while (!state.over) {
          state = playTurn(state, rng).state;
          expect(++turns).toBeLessThan(5000);
        }
        expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3]);
      }
    }
  }, 30_000);
});
