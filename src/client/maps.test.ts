import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../rules/index.js';
import { loadMaps } from './maps.js';

describe('loadMaps', () => {
  // A new map file in the maps folder has to show up in the New Game window without any other change.
  const dir = new URL('../../maps/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.yaml'));
  const onDisk = files.map((f) => parseMap(readFileSync(new URL(f, dir), 'utf8')));

  it('finds every map file in the maps folder', () => {
    const loaded = loadMaps();
    expect(loaded).toHaveLength(files.length);
    expect(loaded.map((m) => m.id).sort()).toEqual(onDisk.map((m) => m.id).sort());
  });

  it('has Map 42 and the Spiral', () => {
    expect(loadMaps().map((m) => m.name)).toEqual(expect.arrayContaining(['Map 42', 'Spiral']));
  });

  it('sorts the maps by name, so Map 42 stays the first one', () => {
    const names = loadMaps().map((m) => m.name);
    expect(names[0]).toBe('Map 42');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
  });
});
