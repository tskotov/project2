import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPECIAL_TYPES, parseMap } from '../rules/index.js';
import { SQUARE_INFO, describeSquare } from './squareInfo.js';

const map = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

describe('square descriptions', () => {
  it('exist for every kind of square, including every special square type', () => {
    expect(Object.keys(SQUARE_INFO).sort()).toEqual(['start', 'finish', 'plain', 'ladder', 'snake', ...SPECIAL_TYPES].sort());
    for (const describe of Object.values(SQUARE_INFO)) {
      const { name, text } = describe({ to: 7 });
      expect(name.length).toBeGreaterThan(0);
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toMatch(/null|undefined/);
    }
  });

  it('describe every square of Map 42', () => {
    for (let square = 0; square <= map.squares; square++) {
      const { name, text } = describeSquare(map, square);
      expect(name, `square ${square}`).not.toBe('');
      expect(text, `square ${square}`).not.toMatch(/null|undefined|NaN/);
    }
  });

  it('say where ladders and snakes lead', () => {
    expect(describeSquare(map, 3).text).toContain('square 15');
    expect(describeSquare(map, 20).text).toContain('square 6');
  });

  it('describe the Mice Square on squares 10 and 30', () => {
    for (const square of [10, 30]) {
      const { name, text } = describeSquare(map, square);
      expect(name).toBe('Mice Square');
      expect(text).toContain('steals one of your items');
    }
  });
});
