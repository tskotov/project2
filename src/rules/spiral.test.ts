import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { cellOf } from './layout.js';
import { parseMap } from './map.js';
import { ITEM_IDS } from './types.js';
import { seededRng } from './rng.js';
import { squareKind } from './squares.js';

const spiral = parseMap(readFileSync(new URL('../../maps/spiral-49.yaml', import.meta.url), 'utf8'));

describe('Spiral map', () => {
  it('is a 7 x 7 spiral with the finish in the middle', () => {
    expect(spiral.name).toBe('Spiral');
    expect(spiral.squares).toBe(49);
    expect(spiral.layout).toEqual({ type: 'spiral', columns: 7 });
    expect(cellOf(spiral, spiral.squares)).toEqual({ col: 3, row: 3 });
  });

  it('has no snakes and no ladders', () => {
    expect(spiral.snakes).toEqual([]);
    expect(spiral.ladders).toEqual([]);
  });

  it('has exactly one 13 Womp Womp, on square 13', () => {
    expect(spiral.special.filter((s) => s.type === 'womp_womp')).toEqual([{ square: 13, type: 'womp_womp' }]);
  });

  it('has 8 Min Squares, 3 Mice Squares and 2 Reroll Squares, and nothing else', () => {
    const count = (type: string): number => spiral.special.filter((s) => s.type === type).length;
    expect(count('min')).toBe(8);
    expect(count('mice')).toBe(3);
    expect(count('reroll')).toBe(2);
    expect(spiral.special).toHaveLength(8 + 3 + 2 + 1);
  });

  it('never pushes a player from a Min Square onto another special square', () => {
    for (const { square, type } of spiral.special) {
      if (type !== 'min') continue;
      for (let back = 1; back <= 3; back++) {
        expect(squareKind(spiral, square - back), `Min Square ${square} pushed back ${back}`).toBe('plain');
      }
    }
  });

  it('lists the items of the map', () => {
    // Every item except the Snake Charm: the Spiral has no snakes.
    expect(spiral.items).toEqual(ITEM_IDS.filter((item) => item !== 'snake_charm'));
  });

  it('can be played to the end: random games always finish with a full ranking', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let state = createGame(spiral, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'ai' },
      ]);
      let turns = 0;
      while (!state.over) {
        state = playTurn(state, rng).state;
        expect(++turns).toBeLessThan(5000);
      }
      expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3]);
    }
  });
});
