/**
 * Playable characters, in the fixed turn order.
 * Taras is drawn (see `DISABLED_LOOKS` in `client/figureArt.ts`) but switched off for now. To turn him
 * on: add 'Taras' at the end of this list, give him a stand color in `client/characters.ts`, move his
 * look into `LOOKS` in `client/figureArt.ts`, and add him to the default seats in `client/main.ts`.
 */
export const CHARACTERS = ['Lila', 'Luna', 'May', 'Jake', 'Alex', 'Zoro'] as const;
export type Character = (typeof CHARACTERS)[number];

/** IDs of special squares, as used in map files. */
export const SPECIAL_TYPES = [
  'min',
  'womp_womp',
  'little_story',
  'helper',
  'good_or_bad',
  'the_x',
  'reroll',
  'tell_a_joke',
  'miss_a_turn',
  'swap_with_loser',
  'mice',
  'gift_box',
  'quicksand',
  'campfire',
] as const;
export type SpecialType = (typeof SPECIAL_TYPES)[number];

/** A ladder (from < to) or a snake (from > to). */
export interface Link {
  readonly from: number;
  readonly to: number;
}

export interface SpecialSquare {
  readonly square: number;
  readonly type: SpecialType;
}

/**
 * How the squares are drawn on the grid.
 * - zigzag: row 0 runs left to right, row 1 right to left, and so on.
 * - spiral: starts in a corner and winds inwards, so the last square (the finish) is in the middle.
 *   The squares must fill the whole grid (`squares` is a multiple of `columns`).
 */
export type MapLayout =
  | { readonly type: 'zigzag'; readonly columns: number }
  | { readonly type: 'spiral'; readonly columns: number };

export interface MapDef {
  readonly id: string;
  readonly name: string;
  /**
   * The map a new game starts with (the first one in the New Game window and in a new room). At most one map of
   * a set can have it (see `parseMapFiles`); without one, the maps are listed by name and the first is the default.
   */
  readonly default?: boolean;
  /** Squares are numbered 1..squares. The start is position 0 and is not a square. */
  readonly squares: number;
  readonly layout: MapLayout;
  readonly ladders: readonly Link[];
  readonly snakes: readonly Link[];
  readonly special: readonly SpecialSquare[];
  /** The items that can be found on this map (a map file without a list offers every item). */
  readonly items: readonly ItemId[];
}

/** IDs of special items (what each one does is defined in `items.ts`). */
export const ITEM_IDS = [
  'lucky_eight',
  'timos_cannon',
  'energy_shield',
  'double_roll',
  'tiny_three',
  'snake_charm',
  'mud_puddle',
  'sticky_fingers',
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** A player can hold this many items. A slot is an item or null (free). */
export const STASH_SIZE = 3;
export type Stash = readonly (ItemId | null)[];

export type PlayerKind = 'human' | 'ai';

export interface PlayerSetup {
  readonly character: Character;
  readonly kind: PlayerKind;
}

export interface PlayerState {
  readonly character: Character;
  readonly kind: PlayerKind;
  /** Items held, `STASH_SIZE` slots. Using an item frees its slot; the other items stay where they are. */
  readonly items: Stash;
  /** 0 = start, 1..squares = on the board. Reaching `squares` means finished. */
  readonly position: number;
  /** Final place (1 = first), or null while still playing. */
  readonly place: number | null;
  /** How many turns this player has started (the turn they are playing now included). Bonus items count these. */
  readonly turns: number;
  /**
   * Under an Energy Shield: items used by other players cannot target this player. The shield is
   * raised when the item is used and drops when the turn comes back to this player.
   */
  readonly shielded: boolean;
  /** Under a Snake Charm: the next snake this player lands on does nothing (it lasts until it is used). */
  readonly charmed: boolean;
  /** Hit by a Mud Puddle: the die is a D3 on this player's next turn (then the mud is gone). */
  readonly muddy: boolean;
}

/** What has happened so far in the current player's turn (reset when the turn passes). */
export interface TurnState {
  /** Only one item can be used per turn. */
  readonly itemUsed: boolean;
  /** Number of sides of the die rolled this turn (6, unless an item changed it). */
  readonly diceSides: number;
  /** A Double Roll was used: the player rolls twice and keeps one of the two rolls. */
  readonly doubleRoll: boolean;
  /** The two rolls of a Double Roll, once they are rolled (`rollTwice`) and before one is kept. */
  readonly rolls: readonly number[] | null;
}

/**
 * What is chosen when a game is created about the items players pick themselves (see `settings.ts`).
 * Starting items are chosen before the game; bonus items are offered during the game, on some of a player's own turns.
 */
export interface GameSettings {
  /** How many items each player chooses before the first turn (0 to `STASH_SIZE`). */
  readonly startingItems: number;
  /** How many items a player may choose at each bonus (0 to `STASH_SIZE`). 0 = no bonus items. */
  readonly bonusItems: number;
  /** A bonus comes every this many of the player's own turns (0 = no bonus items). */
  readonly bonusEvery: number;
  /** The player's own turn number of the first bonus (0 counts as 1: the very first turn). */
  readonly firstBonusTurn: number;
}

/** A player is choosing an item (or choosing not to): the turn waits until every pick is done. */
export interface PendingPick {
  readonly character: Character;
  /** How many picks are still to do, this one included. */
  readonly left: number;
  /**
   * Where the picks come from. `bonus`: the turn started with a bonus, and goes on (use an item, roll) after the
   * last pick. `gift_box`: the player stopped on a Gift Box at the end of their move, and the turn passes to the
   * next player after the pick.
   */
  readonly source: 'bonus' | 'gift_box';
}

export interface GameState {
  readonly map: MapDef;
  readonly settings: GameSettings;
  /** Set while the current player has an item to choose (a bonus, or a Gift Box): rolling and using items wait for it. */
  readonly pending: PendingPick | null;
  /** Players in turn order. */
  readonly players: readonly PlayerState[];
  /** Index into `players` of the player whose turn it is. */
  readonly current: number;
  readonly over: boolean;
  readonly turn: TurnState;
}

export type MoveReason = 'dice' | 'ladder' | 'snake' | 'min' | 'womp_womp' | 'cannon';

export type GameEvent =
  | {
      readonly type: 'roll';
      readonly character: Character;
      readonly value: number;
      readonly sides: number;
      /** For a Double Roll: the two rolls this one was kept from. Absent for a normal roll. */
      readonly from?: readonly number[];
    }
  /** The player stopped on a Reroll square and rolls again (a `roll` event and the move follow). */
  | { readonly type: 'reroll'; readonly character: Character; readonly square: number }
  /** A Double Roll rolled two dice. The player keeps one (see `playTurn`). */
  | { readonly type: 'double_roll'; readonly character: Character; readonly values: readonly number[]; readonly sides: number }
  | { readonly type: 'item_used'; readonly character: Character; readonly item: ItemId; readonly slot: number }
  | { readonly type: 'item_picked'; readonly character: Character; readonly item: ItemId; readonly slot: number }
  /** The new item was thrown away (full stash, and the player kept what they had). */
  | { readonly type: 'item_dropped'; readonly character: Character; readonly item: ItemId }
  /** Full stash: the item in `slot` was thrown away and replaced by the new one. */
  | {
      readonly type: 'item_replaced';
      readonly character: Character;
      readonly item: ItemId;
      readonly slot: number;
      readonly dropped: ItemId;
    }
  /** Stopping on a Mice Square: a mouse stole the item in `slot` (it is gone for good). */
  | { readonly type: 'mouse_stole'; readonly character: Character; readonly item: ItemId; readonly slot: number }
  /** Stopping on a Mice Square with no items: the mouse leaves with nothing. */
  | { readonly type: 'mouse_found_nothing'; readonly character: Character }
  /** Timo's Cannon hit `square`: everybody there is pushed back `steps` squares (see the `move` events that follow). */
  | {
      readonly type: 'cannon_fired';
      readonly character: Character;
      readonly square: number;
      readonly steps: number;
      /** Players on the square who are protected (an Energy Shield, or standing on a Campfire): they are not pushed. */
      readonly blocked: readonly Character[];
    }
  /** The player's turn began with a bonus: they may choose `left` items (each of them can be skipped). */
  | { readonly type: 'bonus_offer'; readonly character: Character; readonly left: number }
  /** The player stopped on a Gift Box: they may choose an item (or none) before the turn passes. */
  | { readonly type: 'gift_offer'; readonly character: Character; readonly square: number }
  /** The player stopped on a Quicksand square and sank: they are stuck until they roll `QUICKSAND_ESCAPE` or more. */
  | { readonly type: 'quicksand_sunk'; readonly character: Character; readonly square: number }
  /** A stuck player rolled too low (`value` < `needed`): they stay where they are and the turn passes. */
  | {
      readonly type: 'quicksand_stuck';
      readonly character: Character;
      readonly square: number;
      readonly value: number;
      readonly needed: number;
    }
  /** A stuck player rolled enough and pulls free (the move follows). */
  | { readonly type: 'quicksand_free'; readonly character: Character; readonly square: number; readonly value: number }
  /** The player chose not to take a bonus item. */
  | { readonly type: 'item_skipped'; readonly character: Character }
  /** The turn came back to a player: their Energy Shield is gone. */
  | { readonly type: 'shield_down'; readonly character: Character }
  /** A Snake Charm saved the player from the snake on `square`: they stay there and the charm is used up. */
  | { readonly type: 'snake_charmed'; readonly character: Character; readonly square: number }
  /** A Mud Puddle hit `target`: their next roll is a D3. */
  | { readonly type: 'mud_thrown'; readonly character: Character; readonly target: Character }
  /** The turn came to a muddy player: their die is a D3 this turn, and the mud is gone. */
  | { readonly type: 'mud_roll'; readonly character: Character }
  /** Sticky Fingers: `thief` took the item in the victim's `fromSlot` (it goes to the thief's `slot`). */
  | {
      readonly type: 'item_stolen';
      readonly character: Character;
      readonly victim: Character;
      readonly item: ItemId;
      readonly slot: number;
      readonly fromSlot: number;
    }
  | {
      readonly type: 'move';
      readonly character: Character;
      readonly from: number;
      readonly to: number;
      readonly reason: MoveReason;
    }
  | { readonly type: 'chain_limit'; readonly character: Character; readonly position: number }
  | { readonly type: 'finish'; readonly character: Character; readonly place: number }
  | { readonly type: 'game_over'; readonly ranking: readonly Character[] };

/** A single turn cannot trigger more than this many effects (special squares, snakes, ladders). */
export const MAX_CHAIN_EFFECTS = 10;

/** The sides of the die on the turn of a muddy player, and under a Tiny Three. */
export const MUD_DICE_SIDES = 3;
export const TINY_DICE_SIDES = 3;

/** A player stuck in Quicksand gets out by rolling at least this much. */
export const QUICKSAND_ESCAPE = 4;
