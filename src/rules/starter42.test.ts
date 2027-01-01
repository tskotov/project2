import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer } from './game.js';
import { parseMap } from './map.js';
import { seededRng } from './rng.js';
import { applyAction, autoAction } from './session.js';
import { squareKind } from './squares.js';
import type { Character, GameState } from './types.js';

const map = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

describe('Map 42: the Gift Box, Quicksand and Campfire', () => {
  it('has a Gift Box on 7, Quicksand on 25 and a Campfire on 39 (one of each)', () => {
    for (const [square, kind] of [
      [7, 'gift_box'],
      [25, 'quicksand'],
      [39, 'campfire'],
    ] as const) {
      expect(squareKind(map, square)).toBe(kind);
    }
    for (const kind of ['gift_box', 'quicksand', 'campfire']) {
      expect(map.special.filter((s) => s.type === kind)).toHaveLength(1);
    }
    expect(map.special).toHaveLength(9);
    expect(map.ladders).toHaveLength(3);
    expect(map.snakes).toHaveLength(4);
  });

  it('keeps the design rules: ladder tops and snake tails are on plain squares', () => {
    const ends = [...map.ladders.map((l) => l.to), ...map.snakes.map((s) => s.to)];
    for (const square of ends) expect(squareKind(map, square), `square ${square}`).toBe('plain');
  });

  it('keeps the design rules: the 3 squares before a Min Square have no snake head, ladder bottom or new square', () => {
    for (const min of map.special.filter((s) => s.type === 'min').map((s) => s.square)) {
      for (let square = min - 3; square < min; square++) {
        const kind = squareKind(map, square);
        expect(['ladder', 'snake', 'gift_box', 'quicksand', 'campfire'], `square ${square} before the Min on ${min}`).not.toContain(kind);
      }
    }
  });
});

describe('Map 42: whole games', () => {
  const CHARS: Character[] = ['Lila', 'Luna', 'May', 'Jake', 'Alex', 'Zoro'];

  function play(players: number, seed: number): GameState {
    const rng = seededRng(seed);
    let state = createGame(
      map,
      CHARS.slice(0, players).map((character) => ({ character, kind: 'ai' as const })),
      // Everybody chooses items, and bonus items are on, so the games use the item windows too.
      { startItems: Object.fromEntries(CHARS.slice(0, players).map((c) => [c, ['energy_shield', 'lucky_eight', 'double_roll'] as const])) },
    );
    for (let i = 0; i < 20_000 && !state.over; i++) {
      // Make sure the game does not wait for somebody: the computer plays every action (also the picks).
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
