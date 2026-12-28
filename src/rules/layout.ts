import type { MapDef } from './types.js';

export interface Cell {
  /** Column from the left, starting at 0. The start (position 0) is at column -1. */
  readonly col: number;
  /** Row from the bottom, starting at 0. */
  readonly row: number;
}

export function rowCount(map: MapDef): number {
  return Math.ceil(map.squares / map.layout.columns);
}

/**
 * Grid cell of a position on the zigzag board.
 * Row 0 runs left to right, row 1 right to left, and so on.
 * Position 0 (the start) sits just before square 1, outside the grid.
 */
export function cellOf(map: MapDef, position: number): Cell {
  if (position === 0) return { col: -1, row: 0 };
  const { columns } = map.layout;
  const index = position - 1;
  const row = Math.floor(index / columns);
  const offset = index % columns;
  return { col: row % 2 === 0 ? offset : columns - 1 - offset, row };
}
