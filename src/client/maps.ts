import { parseMapFiles, type MapDef } from '../rules/index.js';

/** Every map file in the maps folder, as text. Add a file there and it shows up in the game. */
const files = import.meta.glob<string>('../../maps/*.yaml', { query: '?raw', import: 'default', eager: true });

/** The maps for a game on this computer. (An online game uses the maps of the server.) Throws MapValidationError. */
export function loadMaps(): MapDef[] {
  return parseMapFiles(Object.entries(files));
}
