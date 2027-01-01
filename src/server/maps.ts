import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMapFiles, type MapDef } from '../rules/index.js';

/** Reads and checks every `*.yaml` map file in `dir`. Throws MapValidationError (the server does not start with a bad map). */
export function loadMapsFromDisk(dir: string): MapDef[] {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.yaml'))
    .sort()
    .map((name): [string, string] => [name, readFileSync(join(dir, name), 'utf8')]);
  return parseMapFiles(files);
}
