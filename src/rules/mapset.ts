import { MapValidationError, parseMap } from './map.js';
import type { MapDef } from './types.js';

/**
 * Reads and checks a set of map files (`[file path, text]` pairs). The maps are sorted by name (so "Map 42"
 * comes before "Spiral"). Throws MapValidationError listing the problems of every bad file (each line starts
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
  return maps.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
