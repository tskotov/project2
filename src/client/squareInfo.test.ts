import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPECIAL_TYPES, parseMap } from '../rules/index.js';
import { SQUARE_INFO, describeSquare, summarizeMap } from './squareInfo.js';

const read = (file: string): string => readFileSync(new URL(`../../maps/${file}`, import.meta.url), 'utf8');
const map = parseMap(read('starter-42.yaml'));
const spiral = parseMap(read('spiral-49.yaml'));
const classic = parseMap(read('classic-100.yaml'));

describe('square descriptions', () => {
  it('exist for every kind of square, including every special square type', () => {
    expect(Object.keys(SQUARE_INFO).sort()).toEqual(['start', 'finish', 'plain', 'ladder', 'snake', ...SPECIAL_TYPES].sort());
    for (const describe of Object.values(SQUARE_INFO)) {
      const { name, text } = describe({ to: 7 });
      expect(describe({ to: null }).text, name).not.toMatch(/null|undefined/);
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

describe('the descriptions of the Gift Box, Quicksand and Campfire', () => {
  it('say what the square does', () => {
    expect(SQUARE_INFO.gift_box({ to: null }).text).toContain('choose one item');
    expect(SQUARE_INFO.gift_box({ to: null }).text).toContain('own turn');
    expect(SQUARE_INFO.quicksand({ to: null }).text).toContain('4 or more');
    expect(SQUARE_INFO.campfire({ to: null }).text).toContain('cannot target you');
  });

  it('are real descriptions, not the "coming soon" ones', () => {
    for (const kind of ['gift_box', 'quicksand', 'campfire'] as const) {
      expect(SQUARE_INFO[kind]({ to: null }).text, kind).not.toMatch(/Coming soon|Nothing happens yet/);
    }
  });
});

describe('map summary (the hint in the New Game window)', () => {
  const counts = (m: typeof map): Record<string, number> =>
    Object.fromEntries(summarizeMap(m).features.map((f) => [f.name, f.count]));

  it('lists everything on Map 42, including the Mice Squares', () => {
    const summary = summarizeMap(map);
    expect(summary.squares).toBe(42);
    expect(summary.size).toBe('7 × 6 zigzag');
    expect(counts(map)).toEqual({
      Ladder: 3,
      Snake: 4,
      'Min Square': 2,
      'Womp Womp': 1,
      Reroll: 1,
      'Mice Square': 2,
      'Gift Box': 1,
      Quicksand: 1,
      Campfire: 1,
    });
  });

  it('lists everything on Classic 100', () => {
    const summary = summarizeMap(classic);
    expect(summary.squares).toBe(100);
    expect(summary.size).toBe('10 × 10 zigzag');
    expect(counts(classic)).toEqual({
      Ladder: 8,
      Snake: 8,
      'Min Square': 3,
      'Womp Womp': 1,
      Reroll: 2,
      'Mice Square': 3,
      'Gift Box': 3,
      Quicksand: 3,
      Campfire: 2,
    });
  });

  it('describes every square of Classic 100', () => {
    for (let square = 0; square <= classic.squares; square++) {
      const { name, text } = describeSquare(classic, square);
      expect(name, `square ${square}`).not.toBe('');
      expect(text, `square ${square}`).not.toMatch(/null|undefined|NaN|Coming soon/);
    }
  });

  it('lists everything on the Spiral', () => {
    const summary = summarizeMap(spiral);
    expect(summary.squares).toBe(49);
    expect(summary.size).toBe('7 × 7 spiral');
    expect(counts(spiral)).toEqual({ 'Min Square': 8, 'Womp Womp': 1, Reroll: 2, 'Mice Square': 3 });
  });

  it('is worked out from the map, so it accounts for every ladder, snake and special square', () => {
    // Any map: the numbers in the hint add up to what the map file contains.
    for (const m of [map, spiral]) {
      const total = summarizeMap(m).features.reduce((sum, f) => sum + f.count, 0);
      expect(total).toBe(m.ladders.length + m.snakes.length + m.special.length);
    }
  });

  it('describes each kind in the hint with text that has no target square', () => {
    for (const feature of summarizeMap(map).features) {
      expect(feature.text).not.toMatch(/null|undefined/);
      expect(feature.text.length).toBeGreaterThan(10);
    }
  });
});
