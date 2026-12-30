import { describe, expect, it } from 'vitest';
import { cellOf, rowCount, spiralCells } from './layout.js';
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
