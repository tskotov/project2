import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap } from './map.js';
import { squareKind } from './squares.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

describe('squareKind', () => {
  it('tells what each square of Map 42 is', () => {
    const kinds = (squares: number[]) => squares.map((n) => squareKind(starter, n));
    expect(kinds([0, 42])).toEqual(['start', 'finish']);
    expect(kinds([3, 9, 26])).toEqual(['ladder', 'ladder', 'ladder']);
    expect(kinds([20, 29, 35, 40])).toEqual(['snake', 'snake', 'snake', 'snake']);
    expect(kinds([10, 30])).toEqual(['mice', 'mice']);
    expect(kinds([13, 18, 33])).toEqual(['womp_womp', 'min', 'min']);
  });

  it('calls every other square plain, including the tops of ladders and the tails of snakes', () => {
    expect(squareKind(starter, 1)).toBe('plain');
    expect(squareKind(starter, 15)).toBe('plain'); // top of the ladder from 3
    expect(squareKind(starter, 6)).toBe('plain'); // tail of the snake from 20
  });
});
