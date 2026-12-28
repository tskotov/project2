/** Playable characters, in the fixed turn order. */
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

export interface MapDef {
  readonly id: string;
  readonly name: string;
  /** Squares are numbered 1..squares. The start is position 0 and is not a square. */
  readonly squares: number;
  readonly layout: { readonly type: 'zigzag'; readonly columns: number };
  readonly ladders: readonly Link[];
  readonly snakes: readonly Link[];
  readonly special: readonly SpecialSquare[];
}

export type PlayerKind = 'human' | 'ai';

export interface PlayerSetup {
  readonly character: Character;
  readonly kind: PlayerKind;
}

export interface PlayerState {
  readonly character: Character;
  readonly kind: PlayerKind;
  /** 0 = start, 1..squares = on the board. Reaching `squares` means finished. */
  readonly position: number;
  /** Final place (1 = first), or null while still playing. */
  readonly place: number | null;
}

export interface GameState {
  readonly map: MapDef;
  /** Players in turn order. */
  readonly players: readonly PlayerState[];
  /** Index into `players` of the player whose turn it is. */
  readonly current: number;
  readonly over: boolean;
}

export type MoveReason = 'dice' | 'ladder' | 'snake' | 'min' | 'womp_womp';

export type GameEvent =
  | { readonly type: 'roll'; readonly character: Character; readonly value: number }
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
