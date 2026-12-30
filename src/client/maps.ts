import { MapValidationError, parseMap, type MapDef } from '../rules/index.js';

/** Every map file in the maps folder, as text. Add a file there and it shows up in the game. */
const files = import.meta.glob<string>('../../maps/*.yaml', { query: '?raw', import: 'default', eager: true });

/**
 * Reads and checks all the map files. The maps are sorted by name (so "Map 42" comes before "Spiral"). Throws MapValidationError listing the
 * problems of every bad file (each line starts with the file name).
 */
export function loadMaps(): MapDef[] {
  const maps: MapDef[] = [];
  const issues: string[] = [];
  for (const [path, text] of Object.entries(files)) {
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
