import {
  CHARACTERS,
  type Character,
  type GameEvent,
  type GameSettings,
  type GameState,
  type ItemId,
  type MapDef,
  type PendingPick,
  type PlayerSetup,
  type PlayerState,
  QUICKSAND_ESCAPE,
} from './types.js';
import { arrive, endIfOver, startNextTurn, type Scene } from './effects.js';
import { freshTurn, stashOf } from './items.js';
import { beginTurn, makeSettings, startItemProblems } from './settings.js';
import { isStuck } from './squares.js';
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

/** What a new game can be given besides the map and the players. */
export interface NewGameOptions {
  /** Changes to the default settings (see `DEFAULT_SETTINGS`). */
  readonly settings?: Partial<GameSettings>;
  /** The items each player chose before the game (up to 3, all from the map's list). Nobody has items without this. */
  readonly startItems?: Partial<Readonly<Record<Character, readonly ItemId[]>>>;
}

/**
 * Creates a new game. Players are put in the fixed character turn order. The first player's turn has begun:
 * if it is a bonus turn (for example when the first bonus is on turn 1), `pending` is set.
 */
export function createGame(map: MapDef, setups: readonly PlayerSetup[], options: NewGameOptions = {}): GameState {
  if (setups.length < 2 || setups.length > CHARACTERS.length) {
    throw new Error(`A game needs 2 to ${CHARACTERS.length} players, got ${setups.length}.`);
  }
  const seen = new Set<Character>();
  for (const { character } of setups) {
    if (seen.has(character)) throw new Error(`Character ${character} is used more than once.`);
    seen.add(character);
  }
  const settings = makeSettings(options.settings);

  const players = [...setups]
    .sort((a, b) => CHARACTERS.indexOf(a.character) - CHARACTERS.indexOf(b.character))
    .map((s) => {
      const chosen = options.startItems?.[s.character] ?? [];
      const problems = startItemProblems(map, chosen);
      if (problems.length > 0) throw new Error(`${s.character}: ${problems.join(' ')}`);
      return { character: s.character, kind: s.kind, items: stashOf(chosen), position: 0, place: null, turns: 0, shielded: false, charmed: false, muddy: false } as PlayerState;
    })
    .map((p) => ({ ...p }));

  const first = players[0];
  const pending: PendingPick | null = first ? beginTurn(settings, first, []) : null;
  return { map, settings, pending, players, current: 0, over: false, turn: freshTurn() };
}

/** The index of the highest roll (the first one if they are equal). */
function higher(rolls: readonly number[]): number {
  return rolls.indexOf(Math.max(...rolls));
}

/**
 * The current player's Double Roll: rolls the dice twice and keeps both rolls in the turn, so the player
 * can see them and choose. Then `playTurn(state, rng, keep)` plays the turn with roll number `keep` (0 or 1).
 * Needs a Double Roll to have been used this turn (`useItem`), and cannot be done twice.
 */
export function rollTwice(state: GameState, rng: Rng): TurnResult {
  if (state.over) throw new Error('The game is over.');
  if (!state.turn.doubleRoll) throw new Error('A Double Roll has not been used this turn.');
  if (state.turn.rolls) throw new Error('The dice were already rolled twice this turn.');
  const player = currentPlayer(state);
  const sides = state.turn.diceSides;
  const values = [rng.int(1, sides), rng.int(1, sides)];
  return {
    state: { ...state, turn: { ...state.turn, rolls: values } },
    events: [{ type: 'double_roll', character: player.character, values, sides }],
  };
}

/**
 * Plays the current player's turn: roll, move, resolve effects, then pass the turn.
 * Items are used before this (see `useItem`); an item used earlier in the turn changes the roll.
 * After a Double Roll was rolled (`rollTwice`), `keep` is which of the two rolls to play (0 or 1; the higher
 * one if it is left out).
 */
export function playTurn(state: GameState, rng: Rng, keep?: number): TurnResult {
  if (state.over) throw new Error('The game is over.');

  const { map } = state;
  const scene: Scene = {
    map,
    players: state.players.map((p) => ({ ...p })),
    events: [],
    diceSides: state.turn.diceSides,
    ownTurn: true,
    gift: null,
  };
  const player = scene.players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');

  const sides = state.turn.diceSides;
  const { rolls, doubleRoll } = state.turn;
  if (keep !== undefined && !rolls) throw new Error('There is no Double Roll to choose from: call rollTwice first.');
  let value: number;
  if (rolls) {
    // A Double Roll that was rolled: keep the chosen roll (the higher one if nobody chose).
    const index = keep ?? higher(rolls);
    const chosen = rolls[index];
    if (chosen === undefined) throw new Error(`There is no roll number ${index + 1} to keep.`);
    value = chosen;
    scene.events.push({ type: 'roll', character: player.character, value, sides, from: rolls });
  } else if (doubleRoll) {
    // A Double Roll that nobody rolled yet (the computer, or a caller that skipped rollTwice): roll twice, keep the higher.
    const first = rng.int(1, sides);
    const second = rng.int(1, sides);
    scene.events.push({ type: 'double_roll', character: player.character, values: [first, second], sides });
    value = Math.max(first, second);
    scene.events.push({ type: 'roll', character: player.character, value, sides, from: [first, second] });
  } else {
    value = rng.int(1, sides);
    scene.events.push({ type: 'roll', character: player.character, value, sides });
  }
  if (isStuck(map, player) && value < QUICKSAND_ESCAPE) {
    // Stuck in Quicksand and the roll was too low: the player stays, and the turn passes.
    scene.events.push({ type: 'quicksand_stuck', character: player.character, square: player.position, value, needed: QUICKSAND_ESCAPE });
  } else {
    if (isStuck(map, player)) {
      scene.events.push({ type: 'quicksand_free', character: player.character, square: player.position, value });
    }
    // Any roll that reaches or passes the last square finishes (see `arrive`).
    arrive(scene, player, player.position + value, 'dice', rng);
  }

  const over = endIfOver(scene);
  if (!over && scene.gift !== null) {
    // The player stopped on a Gift Box: the turn waits for their pick, and passes after it (`applyAction`, `choose_item`).
    const gift: PendingPick = { character: scene.gift, left: 1, source: 'gift_box' };
    return { state: { map, settings: state.settings, pending: gift, players: scene.players, current: state.current, over, turn: freshTurn() }, events: scene.events };
  }
  // The turn comes to the next player: their Energy Shield, if any, is gone, and their turn may start with a bonus.
  let current = state.current;
  let pending: PendingPick | null = null;
  let turn = freshTurn();
  if (!over) ({ current, pending, turn } = startNextTurn(state.settings, scene, state.current));
  return { state: { map, settings: state.settings, pending, players: scene.players, current, over, turn }, events: scene.events };
}
