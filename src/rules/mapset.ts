import { MapValidationError, parseMap } from './map.js';
import type { MapDef } from './types.js';

/**
 * Reads and checks a set of map files (`[file path, text]` pairs). The map with `default: true` comes first (it is
 * what a new game starts with; at most one map can have it), and the others follow sorted by name. Without a
 * default map, all of them are sorted by name. Throws MapValidationError listing the problems of every bad file (each line starts
 * with the file name). Used by the client (files bundled by Vite) and by the server (files read from disk).
 */
export function parseMapFiles(files: Iterable<readonly [path: string, text: string]>): MapDef[] {
  const maps: MapDef[] = [];
  const issues: string[] = [];
  for (const [path, text] of files) {
    const file = path.split('/').pop() ?? path;
    try {
      maps.push(parseMap(text));
    } catch (error) {
      if (error instanceof MapValidationError) issues.push(...error.issues.map((issue) => `${file}: ${issue}`));
      else issues.push(`${file}: ${String(error)}`);
    }
  }
  if (maps.length === 0 && issues.length === 0) issues.push('There is no map file in the maps folder.');
  if (issues.length > 0) throw new MapValidationError(issues);

  const seen = new Set<string>();
  for (const map of maps) {
    if (seen.has(map.id)) throw new MapValidationError([`Two maps have the id "${map.id}".`]);
    seen.add(map.id);
  }
  const defaults = maps.filter((m) => m.default === true);
  if (defaults.length > 1) {
    throw new MapValidationError([`Only one map can be the default, but ${defaults.map((m) => `"${m.id}"`).join(' and ')} say default: true.`]);
  }
  // The default map first, then by name. The same list is used by the page and by the server, so they agree.
  const byName = (a: MapDef, b: MapDef): number => a.name.localeCompare(b.name, undefined, { numeric: true });
  return maps.sort((a, b) => Number(b.default === true) - Number(a.default === true) || byName(a, b));
}
