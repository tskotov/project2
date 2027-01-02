import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer } from './game.js';
import { parseMap } from './map.js';
import { seededRng } from './rng.js';
import { applyAction, autoAction } from './session.js';
import { squareKind } from './squares.js';
import { ITEM_IDS, type Character, type GameState } from './types.js';

const map = parseMap(readFileSync(new URL('../../maps/classic-100.yaml', import.meta.url), 'utf8'));

describe('Classic 100: the map file', () => {
  it('is a 10 x 10 zigzag board with the id classic-100', () => {
    expect(map.id).toBe('classic-100');
    expect(map.name).toBe('Classic 100');
    expect(map.squares).toBe(100);
    expect(map.layout).toEqual({ type: 'zigzag', columns: 10 });
    expect(map.default).toBeUndefined();
  });

  it('has exactly these ladders and snakes', () => {
    expect(map.ladders).toEqual([
      { from: 3, to: 21 },
      { from: 9, to: 32 },
      { from: 16, to: 37 },
      { from: 29, to: 50 },
      { from: 43, to: 64 },
      { from: 52, to: 73 },
      { from: 63, to: 89 },
      { from: 80, to: 100 },
    ]);
    expect(map.snakes).toEqual([
      { from: 19, to: 8 },
      { from: 34, to: 14 },
      { from: 45, to: 20 },
      { from: 54, to: 33 },
      { from: 67, to: 48 },
      { from: 74, to: 51 },
      { from: 88, to: 62 },
      { from: 97, to: 79 },
    ]);
  });

  it('has exactly these special squares (17)', () => {
    const on = (type: string): number[] => map.special.filter((s) => s.type === type).map((s) => s.square);
    expect(on('womp_womp')).toEqual([13]);
    expect(on('mice')).toEqual([22, 46, 71]);
    expect(on('reroll')).toEqual([35, 68]);
    expect(on('min')).toEqual([27, 58, 84]);
    expect(on('gift_box')).toEqual([7, 41, 77]);
    expect(on('quicksand')).toEqual([38, 60, 91]);
    expect(on('campfire')).toEqual([31, 66]);
    expect(map.special).toHaveLength(17);
  });

  it('offers all eight items (the Snake Charm is useful here: the map has snakes)', () => {
    expect(map.items).toEqual([...ITEM_IDS]);
  });

  it('ends with a ladder to the finish, and the last snake drops a player just before it', () => {
    expect(map.ladders.at(-1)).toEqual({ from: 80, to: 100 });
    expect(map.snakes.at(-1)).toEqual({ from: 97, to: 79 });
  });
});

describe('Classic 100: the design rules', () => {
  it('puts ladder tops and snake tails on plain squares (nothing chains)', () => {
    const ends = [...map.ladders.map((l) => l.to), ...map.snakes.map((s) => s.to)];
    for (const square of ends) {
      if (square === map.squares) continue; // the last ladder ends on the finish
      expect(squareKind(map, square), `square ${square}`).toBe('plain');
    }
  });

  it('keeps the 3 squares before each Min Square free of snake heads, ladder bottoms and special squares', () => {
    const mins = map.special.filter((s) => s.type === 'min').map((s) => s.square);
    expect(mins).toEqual([27, 58, 84]);
    for (const min of mins) {
      for (let square = min - 3; square < min; square++) {
        expect(squareKind(map, square), `square ${square} before the Min on ${min}`).toBe('plain');
      }
    }
  });

  it('never puts a snake head on the last square, and Womp Womp is always on 13', () => {
    expect(map.snakes.every((s) => s.from < map.squares)).toBe(true);
    expect(squareKind(map, 13)).toBe('womp_womp');
  });

  it('has no square with two roles (the loader checks it) and every link and special square inside the board', () => {
    const roles = [...map.ladders.map((l) => l.from), ...map.snakes.map((s) => s.from), ...map.special.map((s) => s.square)];
    expect(new Set(roles).size).toBe(roles.length);
    for (const n of roles) expect(n).toBeGreaterThanOrEqual(1);
    for (const n of roles) expect(n).toBeLessThan(map.squares);
  });
});

describe('Classic 100: whole games', () => {
  const CHARS: Character[] = ['Lila', 'Luna', 'May', 'Jake', 'Alex', 'Zoro'];

  function play(players: number, seed: number): GameState {
    const rng = seededRng(seed);
    let state = createGame(
      map,
      CHARS.slice(0, players).map((character) => ({ character, kind: 'ai' as const })),
      // Everybody chooses items, and bonus items are on, so the games use the item windows and the Gift Boxes too.
      { startItems: Object.fromEntries(CHARS.slice(0, players).map((c) => [c, ['energy_shield', 'lucky_eight', 'double_roll'] as const])) },
    );
    for (let i = 0; i < 50_000 && !state.over; i++) {
      expect(currentPlayer(state).kind).toBe('ai');
      state = applyAction(state, autoAction(state, rng), rng).state;
    }
    return state;
  }

  it.each([2, 6])('ends for %i computer players, with a place for everybody', (players) => {
    for (let seed = 1; seed <= 40; seed++) {
      const state = play(players, seed);
      expect(state.over, `seed ${seed}`).toBe(true);
      expect(state.pending).toBeNull();
      expect(state.players.map((p) => p.place).sort()).toEqual(Array.from({ length: players }, (_, i) => i + 1));
    }
  });
});
