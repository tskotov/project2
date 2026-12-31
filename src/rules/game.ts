import {
  CHARACTERS,
  type Character,
  type GameEvent,
  type GameState,
  type MapDef,
  type PlayerSetup,
  type PlayerState,
} from './types.js';
import { arrive, endIfOver, expireShield, nextUnfinished, type Scene } from './effects.js';
import { freshTurn, startingStash } from './items.js';
import type { Rng } from './rng.js';

export interface TurnResult {
  readonly state: GameState;
  /** What happened during the turn, in order. The UI replays these as animations. */
  readonly events: readonly GameEvent[];
}

export function currentPlayer(state: GameState): PlayerState {
  const player = state.players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');
  return player;
}

/** Final ranking, first place first. Players still playing are not included. */
export function ranking(state: GameState): Character[] {
  return state.players
    .filter((p): p is PlayerState & { place: number } => p.place !== null)
    .sort((a, b) => a.place - b.place)
    .map((p) => p.character);
}

/** Creates a new game. Players are put in the fixed character turn order. */
export function createGame(map: MapDef, setups: readonly PlayerSetup[]): GameState {
  if (setups.length < 2 || setups.length > CHARACTERS.length) {
    throw new Error(`A game needs 2 to ${CHARACTERS.length} players, got ${setups.length}.`);
  }
  const seen = new Set<Character>();
  for (const { character } of setups) {
    if (seen.has(character)) throw new Error(`Character ${character} is used more than once.`);
    seen.add(character);
  }

  const players: PlayerState[] = [...setups]
    .sort((a, b) => CHARACTERS.indexOf(a.character) - CHARACTERS.indexOf(b.character))
    .map((s) => ({ character: s.character, kind: s.kind, items: startingStash(), position: 0, place: null, shielded: false }));

  return { map, players, current: 0, over: false, turn: freshTurn() };
}

/**
 * Plays the current player's turn: roll, move, resolve effects, then pass the turn.
 * Items are used before this (see `useItem`); an item used earlier in the turn changes the roll.
 */
export function playTurn(state: GameState, rng: Rng): TurnResult {
  if (state.over) throw new Error('The game is over.');

  const { map } = state;
  const scene: Scene = { map, players: state.players.map((p) => ({ ...p })), events: [] };
  const player = scene.players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');

  const sides = state.turn.diceSides;
  const value = rng.int(1, sides);
  scene.events.push({ type: 'roll', character: player.character, value, sides });
  // Any roll that reaches or passes the last square finishes (see `arrive`).
  arrive(scene, player, player.position + value, 'dice', rng);

  const over = endIfOver(scene);
  const current = over ? state.current : nextUnfinished(scene.players, state.current);
  // The turn comes to the next player: their Energy Shield, if any, is gone.
  if (!over) expireShield(scene, current);
  return { state: { map, players: scene.players, current, over, turn: freshTurn() }, events: scene.events };
}
