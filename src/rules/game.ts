import {
  CHARACTERS,
  MAX_CHAIN_EFFECTS,
  type Character,
  type GameEvent,
  type GameState,
  type MapDef,
  type MoveReason,
  type PlayerSetup,
  type PlayerState,
  type SpecialType,
} from './types.js';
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
    .map((s) => ({ character: s.character, kind: s.kind, items: startingStash(), position: 0, place: null }));

  return { map, players, current: 0, over: false, turn: freshTurn() };
}

type Effect =
  | { readonly kind: 'ladder'; readonly to: number }
  | { readonly kind: 'snake'; readonly to: number }
  | { readonly kind: 'special'; readonly type: SpecialType };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function effectAt(map: MapDef, position: number): Effect | null {
  const ladder = map.ladders.find((l) => l.from === position);
  if (ladder) return { kind: 'ladder', to: ladder.to };
  const snake = map.snakes.find((s) => s.from === position);
  if (snake) return { kind: 'snake', to: snake.to };
  const special = map.special.find((s) => s.square === position);
  if (special) return { kind: 'special', type: special.type };
  return null;
}

/**
 * Applies one effect and says where it moves the player, or null if the effect does not move them.
 * Special squares that are not part of the MVP have no effect yet.
 */
function resolveEffect(
  effect: Effect,
  position: number,
  rng: Rng,
): { to: number; reason: MoveReason } | null {
  if (effect.kind === 'ladder') return { to: effect.to, reason: 'ladder' };
  if (effect.kind === 'snake') return { to: effect.to, reason: 'snake' };
  switch (effect.type) {
    case 'min':
      return { to: Math.max(0, position - rng.int(1, 3)), reason: 'min' };
    case 'womp_womp':
      return { to: 0, reason: 'womp_womp' };
    default:
      return null;
  }
}

/**
 * Plays the current player's turn: roll, move, resolve effects, then pass the turn.
 * Items are used before this (see `useItem`); an item used earlier in the turn changes the roll.
 */
export function playTurn(state: GameState, rng: Rng): TurnResult {
  if (state.over) throw new Error('The game is over.');

  const { map } = state;
  const events: GameEvent[] = [];
  const players: Mutable<PlayerState>[] = state.players.map((p) => ({ ...p }));
  const player = players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');
  const { character } = player;

  let position = player.position;
  let finishedCount = players.filter((p) => p.place !== null).length;

  const moveTo = (to: number, reason: MoveReason): void => {
    events.push({ type: 'move', character, from: position, to, reason });
    position = to;
  };
  const finish = (): void => {
    finishedCount += 1;
    player.place = finishedCount;
    events.push({ type: 'finish', character, place: finishedCount });
  };

  const sides = state.turn.diceSides;
  const value = rng.int(1, sides);
  events.push({ type: 'roll', character, value, sides });

  if (position + value >= map.squares) {
    // Any roll that reaches or passes the last square finishes.
    moveTo(map.squares, 'dice');
    finish();
  } else {
    moveTo(position + value, 'dice');

    // Resolve snakes, ladders and special squares. Effects can chain, up to a limit.
    let triggered = 0;
    for (;;) {
      const effect = effectAt(map, position);
      if (!effect) break;
      if (triggered >= MAX_CHAIN_EFFECTS) {
        events.push({ type: 'chain_limit', character, position });
        break;
      }
      triggered += 1;
      const result = resolveEffect(effect, position, rng);
      if (!result || result.to === position) break;
      moveTo(result.to, result.reason);
      if (position >= map.squares) {
        finish();
        break;
      }
    }
  }

  player.position = position;

  // The game ends when only one player has not finished. That player is last.
  const unfinished = players.filter((p) => p.place === null);
  let over = false;
  if (unfinished.length === 1) {
    const last = unfinished[0];
    if (last) last.place = players.length;
    over = true;
  }

  if (over) {
    const ranked = [...players].sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    events.push({ type: 'game_over', ranking: ranked.map((p) => p.character) });
  }

  // Next player who has not finished.
  let next = state.current;
  if (!over) {
    do {
      next = (next + 1) % players.length;
    } while (players[next]?.place !== null);
  }

  return { state: { map, players, current: next, over, turn: freshTurn() }, events };
}
