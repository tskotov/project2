import { createGame } from './game.js';
import { parseMap } from './map.js';
import type { Character, GameState, MapDef, PlayerState } from './types.js';

/**
 * Helpers for the item tests: a small map (24 squares) and a game of three players with the positions and
 * changes a test asks for. (Not a test file: the tests import it.)
 * Squares: a ladder 2 → 5 and 4 → 6, a Reroll on 3, Quicksand on 8, a Campfire on 12, snakes 14 → 8 and 16 → 10,
 * a Min Square on 19. `noSnakes` is the same board without snakes.
 */
export const kitMap: MapDef = parseMap(`
id: t
name: T
squares: 24
layout: { type: zigzag, columns: 6 }
ladders:
  - { from: 2, to: 5 }
  - { from: 4, to: 6 }
snakes:
  - { from: 14, to: 8 }
  - { from: 16, to: 10 }
special:
  - { square: 3, type: reroll }
  - { square: 8, type: quicksand }
  - { square: 12, type: campfire }
  - { square: 19, type: min }
`);

export const noSnakes: MapDef = parseMap(`
id: n
name: N
squares: 24
layout: { type: zigzag, columns: 6 }
special:
  - { square: 3, type: reroll }
`);

export type Patch = Partial<Record<Character, Partial<PlayerState>>>;

/** Lila (human), Luna (computer) and May (human) at the given squares; `patch` changes single players. */
export function kitGame(positions: Partial<Record<Character, number>> = {}, patch: Patch = {}, map: MapDef = kitMap): GameState {
  const state = createGame(
    map,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
      { character: 'May', kind: 'human' },
    ],
    { settings: { bonusEvery: 0 } },
  );
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0, ...patch[p.character] })),
  };
}

export const playerOf = (state: GameState, character: Character): PlayerState => {
  const player = state.players.find((p) => p.character === character);
  if (!player) throw new Error(`no ${character}`);
  return player;
};
