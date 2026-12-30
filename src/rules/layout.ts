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
 * The cells of a spiral in order: along the bottom row to the right, up the right column, along the
 * top row to the left, down the left column, then the same again one ring further in.
 * The last cell is in the middle (for a square grid with an odd side).
 */
export function spiralCells(columns: number, rows: number): Cell[] {
  const cells: Cell[] = [];
  let left = 0;
  let right = columns - 1;
  let bottom = 0;
  let top = rows - 1;
  while (left <= right && bottom <= top) {
    for (let col = left; col <= right; col++) cells.push({ col, row: bottom });
    for (let row = bottom + 1; row <= top; row++) cells.push({ col: right, row });
    if (bottom < top) for (let col = right - 1; col >= left; col--) cells.push({ col, row: top });
    if (left < right) for (let row = top - 1; row > bottom; row--) cells.push({ col: left, row });
    left++;
    right--;
    bottom++;
    top--;
  }
  return cells;
}

const spirals = new WeakMap<MapDef, readonly Cell[]>();

/**
 * Grid cell of a position. Position 0 (the start) sits just before square 1, outside the grid.
 * Zigzag: row 0 runs left to right, row 1 right to left, and so on. Spiral: see `spiralCells`.
 */
export function cellOf(map: MapDef, position: number): Cell {
  if (position === 0) return { col: -1, row: 0 };
  const { columns } = map.layout;
  if (map.layout.type === 'spiral') {
    let cells = spirals.get(map);
    if (!cells) {
      cells = spiralCells(columns, rowCount(map));
      spirals.set(map, cells);
    }
    const cell = cells[position - 1];
    if (!cell) throw new Error(`Square ${position} is not on the spiral.`);
    return cell;
  }
  const index = position - 1;
  const row = Math.floor(index / columns);
  const offset = index % columns;
  return { col: row % 2 === 0 ? offset : columns - 1 - offset, row };
}
