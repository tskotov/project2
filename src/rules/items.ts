import { arrive, endIfOver, expireShield, nextUnfinished, type Scene } from './effects.js';
import type { Rng } from './rng.js';
import { beginTurn } from './settings.js';
import {
  STASH_SIZE,
  type Character,
  type GameEvent,
  type GameState,
  type ItemId,
  type PlayerState,
  type Stash,
  type TurnState,
} from './types.js';

/**
 * When an item can be used. For now every item is activated by the player before they roll.
 * Items that react to a game action (a roll, stopping on a square) will add more timings here
 * and need a pause in the turn where the player can use them.
 */
export type ItemTiming = 'before_roll';

/** What the player has to pick when they use the item: nothing, or a square with a player on it. */
export type ItemTargeting = 'none' | 'occupied_square';

export interface ItemDef {
  readonly id: ItemId;
  readonly timing: ItemTiming;
  readonly targeting: ItemTargeting;
}

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  /** The die rolled this turn has 8 sides instead of 6. */
  lucky_eight: { id: 'lucky_eight', timing: 'before_roll', targeting: 'none' },
  /** Pick a square with a player on it: everybody there is pushed back 1 to 3 squares. */
  timos_cannon: { id: 'timos_cannon', timing: 'before_roll', targeting: 'occupied_square' },
  /**
   * The player cannot be targeted by other players' items until their next turn. It is the player's one
   * item for the turn like any other, and the player rolls and moves as usual.
   */
  energy_shield: { id: 'energy_shield', timing: 'before_roll', targeting: 'none' },
  /**
   * The player rolls the dice twice and keeps one of the two rolls, after seeing both. The client calls
   * `rollTwice` (see game.ts) when the player rolls, shows both dice, and passes the chosen one to `playTurn`.
   */
  double_roll: { id: 'double_roll', timing: 'before_roll', targeting: 'none' },
};

/** The cannon pushes players back by a random number of squares between these. */
export const CANNON_MIN_STEPS = 1;
export const CANNON_MAX_STEPS = 3;

export const DEFAULT_DICE_SIDES = 6;

/** A stash holding `items` in the first slots and nothing in the others. */
export function stashOf(items: readonly ItemId[] = []): Stash {
  return Array.from({ length: STASH_SIZE }, (_, slot) => items[slot] ?? null);
}

export function freshTurn(): TurnState {
  return { itemUsed: false, diceSides: DEFAULT_DICE_SIDES, doubleRoll: false, rolls: null };
}

/** The first free slot, or null if the stash is full. */
export function nextFreeSlot(stash: Stash): number | null {
  const slot = stash.indexOf(null);
  return slot === -1 ? null : slot;
}

export interface ItemResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

function withStash(state: GameState, character: Character, items: Stash): GameState {
  return {
    ...state,
    players: state.players.map((p): PlayerState => (p.character === character ? { ...p, items } : p)),
  };
}

/**
 * Whether the current player can use the item in `slot` right now. An item that needs a target
 * cannot be used when there is nothing to pick (the cannon when nobody is on a square yet).
 */
export function canUseItem(state: GameState, slot: number): boolean {
  if (state.over || state.turn.itemUsed) return false;
  const item = state.players[state.current]?.items[slot];
  if (item === undefined || item === null) return false;
  return ITEMS[item].targeting !== 'occupied_square' || cannonTargets(state).length > 0;
}

/**
 * The squares Timo's Cannon can hit: squares 1..last with at least one player who can be hit (still
 * playing, and not under an Energy Shield). The start (0) cannot be hit. A square where everybody is
 * shielded cannot be picked: there is nobody to hit.
 */
export function cannonTargets(state: GameState): number[] {
  const squares = new Set<number>();
  for (const p of state.players) {
    if (p.place === null && !p.shielded && p.position >= 1 && p.position <= state.map.squares) squares.add(p.position);
  }
  return [...squares].sort((a, b) => a - b);
}

/**
 * The current player uses the item in `slot`, before rolling. The slot becomes free (the other
 * items do not move) and only one item can be used per turn. An item that needs a target
 * (`ITEMS[item].targeting`) also needs `target.square`. `rng` is for items with a random result.
 */
export function useItem(
  state: GameState,
  slot: number,
  rng: Rng,
  target: { readonly square?: number } = {},
): ItemResult {
  if (state.over) throw new Error('The game is over.');
  const player = state.players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');
  if (state.turn.itemUsed) throw new Error('Only one item can be used per turn.');
  const item = player.items[slot];
  if (!item) throw new Error(`There is no item in slot ${slot + 1}.`);

  const items = player.items.map((it, i) => (i === slot ? null : it));
  const used: GameEvent = { type: 'item_used', character: player.character, item, slot };
  const next = withStash(state, player.character, items);
  const turn: TurnState = { ...state.turn, itemUsed: true };

  switch (item) {
    case 'lucky_eight':
      return { state: { ...next, turn: { ...turn, diceSides: 8 } }, events: [used] };
    case 'double_roll':
      return { state: { ...next, turn: { ...turn, doubleRoll: true } }, events: [used] };
    case 'energy_shield':
      return {
        state: {
          ...next,
          players: next.players.map((p): PlayerState => (p.character === player.character ? { ...p, shielded: true } : p)),
          turn,
        },
        events: [used],
      };
    case 'timos_cannon': {
      const square = target.square;
      if (square === undefined || !cannonTargets(state).includes(square)) {
        throw new Error('Pick a square with at least one player on it.');
      }
      return fireCannon({ ...next, turn }, used, square, rng);
    }
  }
}

/** Timo's Cannon: everybody on `square` is pushed back 1 to 3 squares, then lands (and gets the square's effect). */
function fireCannon(state: GameState, used: GameEvent, square: number, rng: Rng): ItemResult {
  const { map } = state;
  const shooter = state.players[state.current];
  if (!shooter) throw new Error('Invalid game state: no current player');
  // The players the shot pushes are not taking their turn: a Reroll square does not give them a free roll.
  const scene: Scene = {
    map,
    players: state.players.map((p) => ({ ...p })),
    events: [used],
    diceSides: state.turn.diceSides,
    ownTurn: false,
  };

  const steps = rng.int(CANNON_MIN_STEPS, CANNON_MAX_STEPS);
  // Players on the square at the moment of the shot, in turn order. A player under an Energy Shield is not hit.
  const onSquare = scene.players.filter((p) => p.place === null && p.position === square);
  const blocked = onSquare.filter((p) => p.shielded).map((p) => p.character);
  scene.events.push({ type: 'cannon_fired', character: shooter.character, square, steps, blocked });

  // Never below the start.
  for (const victim of onSquare.filter((p) => !p.shielded)) {
    arrive(scene, victim, Math.max(0, square - steps), 'cannon', rng);
  }

  const over = endIfOver(scene);
  // If the shooter was pushed to the finish, they have no roll left: the turn passes.
  const shooterOut = scene.players[state.current]?.place !== null;
  if (over || !shooterOut) {
    return { state: { ...state, players: scene.players, over }, events: scene.events };
  }
  const current = nextUnfinished(scene.players, state.current);
  expireShield(scene, current);
  const next = scene.players[current];
  const pending = next ? beginTurn(state.settings, next, scene.events) : null;
  return { state: { ...state, players: scene.players, current, pending, turn: freshTurn() }, events: scene.events };
}

/**
 * A player picks up an item. It goes to the next free slot. If the stash is full, `whenFull`
 * decides: 'drop' throws the new item away (the default), `{ replace: slot }` throws away the item
 * in that slot and puts the new one there.
 */
export function giveItem(
  state: GameState,
  character: Character,
  item: ItemId,
  whenFull: 'drop' | { readonly replace: number } = 'drop',
): ItemResult {
  const player = state.players.find((p) => p.character === character);
  if (!player) throw new Error(`${character} is not playing.`);

  const free = nextFreeSlot(player.items);
  if (free !== null) {
    const items = player.items.map((it, i) => (i === free ? item : it));
    return { state: withStash(state, character, items), events: [{ type: 'item_picked', character, item, slot: free }] };
  }

  if (whenFull === 'drop') {
    return { state, events: [{ type: 'item_dropped', character, item }] };
  }
  const dropped = player.items[whenFull.replace];
  if (!dropped) throw new Error(`There is no item in slot ${whenFull.replace + 1} to replace.`);
  const items = player.items.map((it, i) => (i === whenFull.replace ? item : it));
  return {
    state: withStash(state, character, items),
    events: [{ type: 'item_replaced', character, item, slot: whenFull.replace, dropped }],
  };
}
