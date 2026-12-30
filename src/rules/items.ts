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

export interface ItemDef {
  readonly id: ItemId;
  readonly timing: ItemTiming;
}

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  /** The die rolled this turn has 8 sides instead of 6. */
  lucky_eight: { id: 'lucky_eight', timing: 'before_roll' },
};

/** Every player starts with these items (first slots). */
export const STARTING_ITEMS: readonly ItemId[] = ['lucky_eight'];

export const DEFAULT_DICE_SIDES = 6;

export function startingStash(): Stash {
  return Array.from({ length: STASH_SIZE }, (_, slot) => STARTING_ITEMS[slot] ?? null);
}

export function freshTurn(): TurnState {
  return { itemUsed: false, diceSides: DEFAULT_DICE_SIDES };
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

/** Whether the current player can use the item in `slot` right now. */
export function canUseItem(state: GameState, slot: number): boolean {
  if (state.over || state.turn.itemUsed) return false;
  const item = state.players[state.current]?.items[slot];
  return item !== undefined && item !== null;
}

function applyItem(item: ItemId, turn: TurnState): TurnState {
  switch (item) {
    case 'lucky_eight':
      return { ...turn, diceSides: 8 };
  }
}

/**
 * The current player uses the item in `slot`, before rolling. The slot becomes free (the other
 * items do not move) and only one item can be used per turn.
 */
export function useItem(state: GameState, slot: number): ItemResult {
  if (state.over) throw new Error('The game is over.');
  const player = state.players[state.current];
  if (!player) throw new Error('Invalid game state: no current player');
  if (state.turn.itemUsed) throw new Error('Only one item can be used per turn.');
  const item = player.items[slot];
  if (!item) throw new Error(`There is no item in slot ${slot + 1}.`);

  const items = player.items.map((it, i) => (i === slot ? null : it));
  const next = withStash(state, player.character, items);
  return {
    state: { ...next, turn: { ...applyItem(item, state.turn), itemUsed: true } },
    events: [{ type: 'item_used', character: player.character, item, slot }],
  };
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
