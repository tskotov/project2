import type { MapDef, SpecialType } from './types.js';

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
