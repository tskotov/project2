import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../rules/index.js';
import { loadMapsFromDisk } from '../server/maps.js';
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

  it('has Map 42, Classic 100 and the Spiral', () => {
    expect(loadMaps().map((m) => m.name)).toEqual(expect.arrayContaining(['Map 42', 'Classic 100', 'Spiral']));
  });

  it('lists the default map (Map 42) first, and the others sorted by name', () => {
    const maps = loadMaps();
    expect(maps[0]?.id).toBe('starter-42');
    expect(maps.filter((m) => m.default === true).map((m) => m.id)).toEqual(['starter-42']);
    const rest = maps.slice(1).map((m) => m.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
  });

  it('gives the page and the server the same list in the same order, so they agree on the default map', () => {
    const server = loadMapsFromDisk(fileURLToPath(dir));
    expect(server.map((m) => m.id)).toEqual(loadMaps().map((m) => m.id));
    expect(server[0]?.id).toBe('starter-42');
  });
});
