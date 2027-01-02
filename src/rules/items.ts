import { DEFAULT_DICE_SIDES, arrive, endIfOver, freshTurn, startNextTurn, type Scene } from './effects.js';
import type { Rng } from './rng.js';
import { isProtected, isStuck } from './squares.js';
import {
  STASH_SIZE,
  type Character,
  type GameEvent,
  type GameState,
  type ItemId,
  type PlayerState,
  type Stash,
  type TurnState,
  TINY_DICE_SIDES,
} from './types.js';

export { DEFAULT_DICE_SIDES, freshTurn };

/**
 * When an item can be used. For now every item is activated by the player before they roll.
 * Items that react to a game action (a roll, stopping on a square) will add more timings here
 * and need a pause in the turn where the player can use them.
 */
export type ItemTiming = 'before_roll';

/** What the player has to pick when they use the item: nothing, a square with a player on it, or another player. */
export type ItemTargeting = 'none' | 'occupied_square' | 'player';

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
  /** The die rolled this turn has 3 sides instead of 6: slow, but safe. Useless (so not allowed) while stuck in Quicksand. */
  tiny_three: { id: 'tiny_three', timing: 'before_roll', targeting: 'none' },
  /** The next snake the player lands on does nothing (`PlayerState.charmed`, until it is used). */
  snake_charm: { id: 'snake_charm', timing: 'before_roll', targeting: 'none' },
  /** Pick another player: their next roll is a D3 (`PlayerState.muddy`, until their next turn). */
  mud_puddle: { id: 'mud_puddle', timing: 'before_roll', targeting: 'player' },
  /** Pick another player: a random item of theirs goes to the user's stash. */
  sticky_fingers: { id: 'sticky_fingers', timing: 'before_roll', targeting: 'player' },
};

/** The cannon pushes players back by a random number of squares between these. */
export const CANNON_MIN_STEPS = 1;
export const CANNON_MAX_STEPS = 3;

/** A stash holding `items` in the first slots and nothing in the others. */
export function stashOf(items: readonly ItemId[] = []): Stash {
  return Array.from({ length: STASH_SIZE }, (_, slot) => items[slot] ?? null);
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
  const player = state.players[state.current];
  const item = player?.items[slot];
  if (!player || item === undefined || item === null) return false;
  switch (item) {
    case 'timos_cannon':
      return cannonTargets(state).length > 0;
    case 'mud_puddle':
    case 'sticky_fingers':
      return itemTargets(state, item).length > 0;
    case 'tiny_three':
      // A D3 never gives the 4 a stuck player needs to get out, so it cannot help them.
      return !isStuck(state.map, player);
    case 'snake_charm':
      return state.map.snakes.length > 0 && !player.charmed;
    case 'lucky_eight':
    case 'energy_shield':
    case 'double_roll':
      return true;
  }
}

/**
 * The players the current player's `item` (one that targets a player) can be used on: the others who are still
 * playing and are not protected (an Energy Shield, or a Campfire). A Mud Puddle also needs a target that is not
 * muddy already; Sticky Fingers one that holds an item.
 */
export function itemTargets(state: GameState, item: ItemId): Character[] {
  if (ITEMS[item].targeting !== 'player') return [];
  return state.players
    .filter((p, index) => {
      if (index === state.current || p.place !== null || isProtected(state.map, p)) return false;
      if (item === 'mud_puddle') return !p.muddy;
      if (item === 'sticky_fingers') return p.items.some((held) => held !== null);
      return true;
    })
    .map((p) => p.character);
}

/**
 * The squares Timo's Cannon can hit: squares 1..last with at least one player who can be hit (still
 * playing, and not protected: an Energy Shield, or standing on a Campfire). The start (0) cannot be hit.
 * A square where everybody is protected cannot be picked: there is nobody to hit.
 */
export function cannonTargets(state: GameState): number[] {
  const squares = new Set<number>();
  for (const p of state.players) {
    if (p.place === null && !isProtected(state.map, p) && p.position >= 1 && p.position <= state.map.squares) squares.add(p.position);
  }
  return [...squares].sort((a, b) => a - b);
}

/**
 * The current player uses the item in `slot`, before rolling. The slot becomes free (the other
 * items do not move) and only one item can be used per turn. An item that needs a target
 * (`ITEMS[item].targeting`) also needs `target.square` (a square with a player on it) or `target.character` (a player). `rng` is for items with a random result.
 */
export function useItem(
  state: GameState,
  slot: number,
  rng: Rng,
  target: { readonly square?: number; readonly character?: Character } = {},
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
    case 'tiny_three':
      return { state: { ...next, turn: { ...turn, diceSides: TINY_DICE_SIDES } }, events: [used] };
    case 'snake_charm':
      return {
        state: {
          ...next,
          players: next.players.map((p): PlayerState => (p.character === player.character ? { ...p, charmed: true } : p)),
          turn,
        },
        events: [used],
      };
    case 'mud_puddle': {
      const victim = target.character;
      if (victim === undefined || !itemTargets(state, item).includes(victim)) {
        throw new Error('Pick a player who can be hit by it.');
      }
      return {
        state: { ...next, players: next.players.map((p): PlayerState => (p.character === victim ? { ...p, muddy: true } : p)), turn },
        events: [used, { type: 'mud_thrown', character: player.character, target: victim }],
      };
    }
    case 'sticky_fingers': {
      const victim = target.character;
      if (victim === undefined || !itemTargets(state, item).includes(victim)) {
        throw new Error('Pick a player who has an item you can take.');
      }
      return stealFrom({ ...next, turn }, used, player.character, victim, rng);
    }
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

/**
 * Sticky Fingers: a random item of `victim` goes to the thief. The slot of the Sticky Fingers was freed when it was
 * used, so the thief always has room.
 */
function stealFrom(state: GameState, used: GameEvent, thief: Character, victim: Character, rng: Rng): ItemResult {
  const from = state.players.find((p) => p.character === victim);
  const to = state.players.find((p) => p.character === thief);
  if (!from || !to) throw new Error('Invalid game state: no such player');
  const held = from.items.flatMap((item, slot) => (item === null ? [] : [{ item, slot }]));
  const taken = held[rng.int(0, held.length - 1)];
  const free = nextFreeSlot(to.items);
  if (!taken || free === null) throw new Error('There is nothing to steal.');
  const players = state.players.map((p): PlayerState => {
    if (p.character === victim) return { ...p, items: p.items.map((item, slot) => (slot === taken.slot ? null : item)) };
    if (p.character === thief) return { ...p, items: p.items.map((item, slot) => (slot === free ? taken.item : item)) };
    return p;
  });
  return {
    state: { ...state, players },
    events: [used, { type: 'item_stolen', character: thief, victim, item: taken.item, slot: free, fromSlot: taken.slot }],
  };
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
    gift: null,
  };

  const steps = rng.int(CANNON_MIN_STEPS, CANNON_MAX_STEPS);
  // Players on the square at the moment of the shot, in turn order. A protected player is not hit.
  const onSquare = scene.players.filter((p) => p.place === null && p.position === square);
  const blocked = onSquare.filter((p) => isProtected(map, p)).map((p) => p.character);
  scene.events.push({ type: 'cannon_fired', character: shooter.character, square, steps, blocked });

  // Never below the start.
  for (const victim of onSquare.filter((p) => !isProtected(map, p))) {
    arrive(scene, victim, Math.max(0, square - steps), 'cannon', rng);
  }

  const over = endIfOver(scene);
  // If the shooter was pushed to the finish, they have no roll left: the turn passes.
  const shooterOut = scene.players[state.current]?.place !== null;
  if (over || !shooterOut) {
    return { state: { ...state, players: scene.players, over }, events: scene.events };
  }
  const { current, pending, turn } = startNextTurn(state.settings, scene, state.current);
  return { state: { ...state, players: scene.players, current, pending, turn }, events: scene.events };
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
