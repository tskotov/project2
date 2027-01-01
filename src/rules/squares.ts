import type { MapDef, PlayerState, SpecialType } from './types.js';

/** What a square is: the start pad, the finish, a ladder bottom, a snake head, a special square, or nothing special. */
export type SquareKind = 'start' | 'finish' | 'plain' | 'ladder' | 'snake' | SpecialType;

/** The kind of a square (0 = the start). The client has to describe every kind (see `squareInfo.ts`). */
export function squareKind(map: MapDef, square: number): SquareKind {
  if (square === 0) return 'start';
  if (square === map.squares) return 'finish';
  if (map.ladders.some((l) => l.from === square)) return 'ladder';
  if (map.snakes.some((s) => s.from === square)) return 'snake';
  return map.special.find((s) => s.square === square)?.type ?? 'plain';
}

/**
 * Whether a player is stuck in Quicksand: they stand on a Quicksand square and have not got out yet. There is no
 * flag for it: a player can only be on a Quicksand square because they stopped there, so it follows from where
 * they are (and a cannon shot that pushes them away frees them).
 */
export function isStuck(map: MapDef, player: Pick<PlayerState, 'position' | 'place'>): boolean {
  return player.place === null && squareKind(map, player.position) === 'quicksand';
}

/**
 * Whether other players' items cannot target this player: they are under an Energy Shield, or they stand on a
 * Campfire. Every item that targets other players (the cannon today) must use this, not `shielded` alone.
 */
export function isProtected(map: MapDef, player: Pick<PlayerState, 'position' | 'place' | 'shielded'>): boolean {
  return player.shielded || (player.place === null && squareKind(map, player.position) === 'campfire');
}
