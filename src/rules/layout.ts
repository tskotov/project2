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

/**
 * A wall on the edge between two neighbouring cells of the grid. `inside` is a cell of the board
 * (or the start pad); `other` is the cell on the far side of the wall, which can be outside the grid.
 */
export interface Wall {
  readonly inside: Cell;
  readonly other: Cell;
}

/**
 * The walls that make a spiral look like a spiral: a wall on every edge between two neighbouring
 * squares that are not next to each other along the path (the path never crosses it), and a wall all
 * around the board. Nothing closes the start pad's open end, so the path starts at a gate. Layouts
 * other than the spiral have no walls.
 */
export function wallsOf(map: MapDef): Wall[] {
  if (map.layout.type !== 'spiral') return [];
  const { columns } = map.layout;
  const rows = rowCount(map);
  const walls: Wall[] = [];

  // The square on each cell of the grid, and the start pad (position 0) just left of the first square.
  const squareAt = new Map<string, number>();
  for (let square = 1; square <= map.squares; square++) {
    const { col, row } = cellOf(map, square);
    squareAt.set(`${col},${row}`, square);
  }
  const pad = cellOf(map, 0);
  squareAt.set(`${pad.col},${pad.row}`, 0);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const here = squareAt.get(`${col},${row}`);
      if (here === undefined) continue;
      const inside: Cell = { col, row };
      // The neighbours to the right and above: each edge between two cells is looked at once.
      for (const other of [{ col: col + 1, row }, { col, row: row + 1 }]) {
        const there = squareAt.get(`${other.col},${other.row}`);
        if (there === undefined) walls.push({ inside, other }); // the edge of the board
        else if (Math.abs(there - here) !== 1) walls.push({ inside, other });
      }
      // The left edge and the bottom edge of the board (the gate of the start pad is left open).
      if (col === 0 && !(row === pad.row)) walls.push({ inside, other: { col: -1, row } });
      if (row === 0) walls.push({ inside, other: { col, row: -1 } });
    }
  }

  // The start pad is a corridor: walls along both of its long sides, and none at its open end.
  walls.push({ inside: pad, other: { col: pad.col, row: pad.row + 1 } });
  walls.push({ inside: pad, other: { col: pad.col, row: pad.row - 1 } });
  return walls;
}
