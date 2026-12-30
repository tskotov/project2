import { describe, expect, it } from 'vitest';
import { cellOf, rowCount, spiralCells, wallsOf, type Wall } from './layout.js';
import type { MapDef } from './types.js';

const map: MapDef = {
  id: 't',
  name: 't',
  squares: 42,
  layout: { type: 'zigzag', columns: 7 },
  ladders: [],
  snakes: [],
  special: [],
  items: [],
};

describe('zigzag layout', () => {
  it('derives the number of rows', () => {
    expect(rowCount(map)).toBe(6);
  });

  it('puts the start before square 1, outside the grid', () => {
    expect(cellOf(map, 0)).toEqual({ col: -1, row: 0 });
  });

  it('runs the first row left to right', () => {
    expect(cellOf(map, 1)).toEqual({ col: 0, row: 0 });
    expect(cellOf(map, 7)).toEqual({ col: 6, row: 0 });
  });

  it('runs the second row right to left', () => {
    expect(cellOf(map, 8)).toEqual({ col: 6, row: 1 });
    expect(cellOf(map, 14)).toEqual({ col: 0, row: 1 });
  });

  it('runs the sixth row (an odd row index) right to left, so square 42 is top-left', () => {
    expect(cellOf(map, 36)).toEqual({ col: 6, row: 5 });
    expect(cellOf(map, 42)).toEqual({ col: 0, row: 5 });
  });
});

describe('spiral layout', () => {
  const spiral: MapDef = { ...map, squares: 49, layout: { type: 'spiral', columns: 7 } };

  it('is 7 x 7 for 49 squares in 7 columns', () => {
    expect(rowCount(spiral)).toBe(7);
  });

  it('puts the start before square 1, outside the grid, like the zigzag', () => {
    expect(cellOf(spiral, 0)).toEqual({ col: -1, row: 0 });
  });

  it('runs along the bottom row, up the right side, along the top, and down the left side', () => {
    expect(cellOf(spiral, 1)).toEqual({ col: 0, row: 0 });
    expect(cellOf(spiral, 7)).toEqual({ col: 6, row: 0 });
    expect(cellOf(spiral, 8)).toEqual({ col: 6, row: 1 });
    expect(cellOf(spiral, 13)).toEqual({ col: 6, row: 6 });
    expect(cellOf(spiral, 14)).toEqual({ col: 5, row: 6 });
    expect(cellOf(spiral, 19)).toEqual({ col: 0, row: 6 });
    expect(cellOf(spiral, 20)).toEqual({ col: 0, row: 5 });
    expect(cellOf(spiral, 24)).toEqual({ col: 0, row: 1 });
  });

  it('winds inwards, one ring at a time', () => {
    expect(cellOf(spiral, 25)).toEqual({ col: 1, row: 1 }); // the second ring starts here
    expect(cellOf(spiral, 41)).toEqual({ col: 2, row: 2 }); // the third ring
  });

  it('ends in the middle: the finish (square 49) is at the center', () => {
    expect(cellOf(spiral, 49)).toEqual({ col: 3, row: 3 });
  });

  it('visits every cell once, always stepping to a neighbouring cell', () => {
    const cells = spiralCells(7, 7);
    expect(cells).toHaveLength(49);
    expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(49);
    cells.forEach((cell, i) => {
      const before = i === 0 ? { col: -1, row: 0 } : cells[i - 1]!;
      expect(Math.abs(cell.col - before.col) + Math.abs(cell.row - before.row), `step ${i + 1}`).toBe(1);
    });
  });

  it('also works for a rectangle that is not square', () => {
    const cells = spiralCells(4, 3);
    expect(cells).toHaveLength(12);
    expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(12);
  });

  it('rejects asking for a square that is not on the spiral', () => {
    expect(() => cellOf(spiral, 50)).toThrow(/not on the spiral/);
  });
});

describe('walls of a spiral', () => {
  const spiral = (size: number): MapDef => ({ ...map, squares: size * size, layout: { type: 'spiral', columns: size } });
  const key = (w: Wall): string => `${w.inside.col},${w.inside.row}|${w.other.col},${w.other.row}`;
  const inGrid = (c: { col: number; row: number }, size: number): boolean =>
    c.col >= 0 && c.row >= 0 && c.col < size && c.row < size;

  it('has no walls on a zigzag map', () => {
    expect(wallsOf(map)).toEqual([]);
  });

  it('puts a wall between neighbouring squares that are not next to each other on the path (3 x 3)', () => {
    // The path: (0,0) (1,0) (2,0) (2,1) (2,2) (1,2) (0,2) (0,1) (1,1).
    const inner = wallsOf(spiral(3))
      .filter((w) => inGrid(w.other, 3) && inGrid(w.inside, 3))
      .map(key)
      .sort();
    expect(inner).toEqual(['0,0|0,1', '1,0|1,1', '1,1|1,2', '1,1|2,1'].sort());
  });

  it('never puts a wall between two squares that are next to each other on the path', () => {
    const map7 = spiral(7);
    const next = new Set<string>();
    for (let square = 1; square < map7.squares; square++) {
      const a = cellOf(map7, square);
      const b = cellOf(map7, square + 1);
      next.add(`${a.col},${a.row}|${b.col},${b.row}`);
      next.add(`${b.col},${b.row}|${a.col},${a.row}`);
    }
    for (const w of wallsOf(map7)) {
      expect(next.has(`${w.inside.col},${w.inside.row}|${w.other.col},${w.other.row}`), key(w)).toBe(false);
    }
  });

  it('has every wall once, and each is on the edge of two neighbouring cells', () => {
    const walls = wallsOf(spiral(7));
    expect(new Set(walls.map(key)).size).toBe(walls.length);
    for (const w of walls) {
      expect(Math.abs(w.inside.col - w.other.col) + Math.abs(w.inside.row - w.other.row)).toBe(1);
    }
  });

  it('closes the board all around, except the gate at the start', () => {
    const walls = wallsOf(spiral(7)).map(key);
    // The first square's left side is where the start pad is: open.
    expect(walls).not.toContain('0,0|-1,0');
    // Every other edge of the board has a wall.
    expect(walls).toContain('0,0|0,-1');
    expect(walls).toContain('0,3|-1,3');
    expect(walls).toContain('6,6|6,7');
    expect(walls).toContain('6,2|7,2');
    // The start pad has a wall along both of its long sides.
    expect(walls).toContain('-1,0|-1,1');
    expect(walls).toContain('-1,0|-1,-1');
  });

  it('closes the finish in the middle: all four sides are walls or lead to the previous square only', () => {
    const map7 = spiral(7);
    const walls = wallsOf(map7).map(key);
    // The finish (49) is at (3,3) and is entered from square 48 at (2,3)... the other three sides are walls.
    const around = [
      ['3,3|4,3', true],
      ['3,3|3,4', true],
      ['3,2|3,3', true],
      ['2,3|3,3', false],
    ] as const;
    for (const [edge, wall] of around) expect(walls.includes(edge), edge).toBe(wall);
  });
});
