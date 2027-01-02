import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MapValidationError, parseMap } from './map.js';
import { parseMapFiles } from './mapset.js';
import { ITEM_IDS } from './types.js';

const starterText = readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8');

/** A small valid map, with a replaceable body. */
function mapText(body: string, squares = 20): string {
  return `id: test\nname: Test\nsquares: ${squares}\nlayout: { type: zigzag, columns: 5 }\n${body}`;
}

function issuesOf(text: string): readonly string[] {
  try {
    parseMap(text);
  } catch (e) {
    if (e instanceof MapValidationError) return e.issues;
    throw e;
  }
  throw new Error('Expected the map to be rejected');
}

describe('starter map file', () => {
  it('loads and matches the README', () => {
    const map = parseMap(starterText);
    expect(map.id).toBe('starter-42');
    expect(map.name).toBe('Map 42');
    expect(map.squares).toBe(42);
    expect(map.layout).toEqual({ type: 'zigzag', columns: 7 });
    expect(map.ladders).toEqual([
      { from: 3, to: 15 },
      { from: 9, to: 24 },
      { from: 26, to: 37 },
    ]);
    expect(map.snakes).toEqual([
      { from: 20, to: 6 },
      { from: 29, to: 11 },
      { from: 35, to: 21 },
      { from: 40, to: 23 },
    ]);
    expect(map.special).toEqual([
      { square: 7, type: 'gift_box' },
      { square: 10, type: 'mice' },
      { square: 13, type: 'womp_womp' },
      { square: 18, type: 'min' },
      { square: 25, type: 'quicksand' },
      { square: 27, type: 'reroll' },
      { square: 30, type: 'mice' },
      { square: 33, type: 'min' },
      { square: 39, type: 'campfire' },
    ]);
    expect(map.items).toEqual([...ITEM_IDS]);
  });
});

describe('maps folder', () => {
  // The game lists every file in maps/ in the New Game window.
  const dir = new URL('../../maps/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.yaml'));

  it('has at least one map', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('offers the Snake Charm only on maps that have snakes', () => {
    for (const file of files) {
      const map = parseMap(readFileSync(new URL(file, dir), 'utf8'));
      if (map.snakes.length === 0) expect(map.items, file).not.toContain('snake_charm');
    }
  });

  it('offers every item on the maps with snakes (Map 42 and Classic 100)', () => {
    for (const file of ['starter-42.yaml', 'classic-100.yaml']) {
      expect(parseMap(readFileSync(new URL(file, dir), 'utf8')).items, file).toEqual([...ITEM_IDS]);
    }
  });

  it('only has valid maps, with different ids and names', () => {
    const maps = files.map((f) => parseMap(readFileSync(new URL(f, dir), 'utf8')));
    expect(new Set(maps.map((m) => m.id)).size).toBe(maps.length);
    expect(new Set(maps.map((m) => m.name)).size).toBe(maps.length);
  });
});

describe('spiral layout in map files', () => {
  it('accepts a spiral that fills its grid', () => {
    const map = parseMap('id: s\nname: S\nsquares: 9\nlayout: { type: spiral, columns: 3 }\n');
    expect(map.layout).toEqual({ type: 'spiral', columns: 3 });
  });

  it('rejects a spiral that does not fill its grid', () => {
    expect(issuesOf('id: s\nname: S\nsquares: 10\nlayout: { type: spiral, columns: 3 }\n')).toEqual([
      'A spiral map must fill its grid: squares (10) must be a multiple of columns (3).',
    ]);
  });

  it('rejects an unknown layout type', () => {
    expect(issuesOf('id: s\nname: S\nsquares: 9\nlayout: { type: circle, columns: 3 }\n').join('\n')).toMatch(/layout/);
  });
});

describe('parseMap', () => {
  it('accepts a map without ladders, snakes or special squares', () => {
    const map = parseMap(mapText(''));
    expect(map.ladders).toEqual([]);
    expect(map.snakes).toEqual([]);
    expect(map.special).toEqual([]);
  });

  it('offers every item when the map has no item list', () => {
    expect(parseMap(mapText('')).items).toEqual([...ITEM_IDS]);
  });

  it('reads the item list of the map', () => {
    expect(parseMap(mapText('items: [timos_cannon]\n')).items).toEqual(['timos_cannon']);
    expect(parseMap(mapText('items: []\n')).items).toEqual([]);
  });

  it('rejects an unknown item', () => {
    expect(issuesOf(mapText('items: [lucky_eight, magic_wand]\n')).join('\n')).toMatch(/items\[1\]/);
  });

  it('rejects an item listed twice', () => {
    expect(issuesOf(mapText('items: [timos_cannon, timos_cannon]\n'))).toEqual([
      'Item "timos_cannon" is listed more than once.',
    ]);
  });

  it('rejects text that is not YAML', () => {
    expect(issuesOf('a: [unclosed')[0]).toMatch(/not valid YAML/);
  });

  it('rejects a missing field with a readable path', () => {
    const issues = issuesOf('id: x\nname: X\nlayout: { type: zigzag, columns: 5 }\n');
    expect(issues.some((i) => i.startsWith('squares'))).toBe(true);
  });

  it('rejects unknown keys (catches typos)', () => {
    const issues = issuesOf(mapText('ladder: []'));
    expect(issues.length).toBeGreaterThan(0);
  });

  it('rejects an unknown special square type', () => {
    const issues = issuesOf(mapText('special:\n  - { square: 5, type: banana }'));
    expect(issues[0]).toMatch(/^special\[0\]\.type/);
  });

  it('rejects squares outside the board', () => {
    const issues = issuesOf(mapText('ladders:\n  - { from: 3, to: 25 }\nspecial:\n  - { square: 0, type: min }'));
    expect(issues).toContain('Ladder 3 → 25: square 25 is outside the board (1–20).');
    expect(issues.some((i) => i.includes('Special square "min" at 0'))).toBe(true);
  });

  it('rejects a ladder that goes down and a snake that goes up', () => {
    const issues = issuesOf(mapText('ladders:\n  - { from: 8, to: 4 }\nsnakes:\n  - { from: 4, to: 8 }'));
    expect(issues.some((i) => i.includes('a ladder must go up'))).toBe(true);
    expect(issues.some((i) => i.includes('a snake must go down'))).toBe(true);
  });

  it('rejects a snake or special square on the last square', () => {
    const issues = issuesOf(mapText('snakes:\n  - { from: 20, to: 5 }\nspecial:\n  - { square: 20, type: min }'));
    expect(issues.some((i) => i.includes('a snake cannot start there'))).toBe(true);
    expect(issues.some((i) => i.includes('nothing can happen there'))).toBe(true);
  });

  it('allows a ladder that ends on the last square', () => {
    expect(() => parseMap(mapText('ladders:\n  - { from: 10, to: 20 }'))).not.toThrow();
  });

  it('rejects a square with two roles', () => {
    const issues = issuesOf(mapText('ladders:\n  - { from: 3, to: 9 }\nspecial:\n  - { square: 3, type: min }'));
    expect(issues).toContain('Square 3 has more than one role: ladder start, special square "min".');
  });

  it('reports every problem at once', () => {
    const issues = issuesOf(mapText('ladders:\n  - { from: 8, to: 4 }\nsnakes:\n  - { from: 4, to: 8 }'));
    expect(issues.length).toBe(2);
  });
});

describe('the default map of a set of map files', () => {
  const file = (id: string, name: string, extra = ''): [string, string] => [
    `${id}.yaml`,
    `id: ${id}\nname: ${name}\nsquares: 10\nlayout: { type: zigzag, columns: 5 }\n${extra}`,
  ];

  it('comes first, and the others follow sorted by name', () => {
    const maps = parseMapFiles([file('a', 'Alpha'), file('z', 'Zed', 'default: true\n'), file('m', 'Middle')]);
    expect(maps.map((m) => m.id)).toEqual(['z', 'a', 'm']);
    expect(maps[0]?.default).toBe(true);
  });

  it('is not needed: without one the maps are sorted by name', () => {
    const maps = parseMapFiles([file('z', 'Zed'), file('a', 'Alpha')]);
    expect(maps.map((m) => m.id)).toEqual(['a', 'z']);
  });

  it('can be set on only one map', () => {
    expect(() => parseMapFiles([file('a', 'Alpha', 'default: true\n'), file('b', 'Beta', 'default: true\n')])).toThrow(/Only one map can be the default/);
  });

  it('must be true or false', () => {
    expect(issuesOf('id: s\nname: S\nsquares: 10\ndefault: yes please\nlayout: { type: zigzag, columns: 5 }\n').join(' ')).toMatch(/default/);
  });
});
