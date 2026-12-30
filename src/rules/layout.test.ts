import { describe, expect, it } from 'vitest';
import { cellOf, rowCount } from './layout.js';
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
