import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { ITEM_IDS, SPECIAL_TYPES, type MapDef } from './types.js';

/** Thrown when a map file cannot be read or breaks the map rules. Lists every problem found. */
export class MapValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid map:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'MapValidationError';
    this.issues = issues;
  }
}

const int = z.number().int();
const link = z.strictObject({ from: int, to: int });

const mapSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  default: z.boolean().optional(),
  squares: int.min(2),
  layout: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('zigzag'), columns: int.min(1) }),
    z.strictObject({ type: z.literal('spiral'), columns: int.min(1) }),
  ]),
  ladders: z.array(link).default([]),
  snakes: z.array(link).default([]),
  special: z.array(z.strictObject({ square: int, type: z.enum(SPECIAL_TYPES) })).default([]),
  items: z.array(z.enum(ITEM_IDS)).default([...ITEM_IDS]),
});

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((part, i) => (typeof part === 'number' ? `[${part}]` : i === 0 ? String(part) : `.${String(part)}`))
    .join('');
}

/** Reads a map from YAML text, checks it, and returns it. Throws MapValidationError. */
export function parseMap(text: string): MapDef {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (e) {
    throw new MapValidationError([`The file is not valid YAML: ${(e as Error).message}`]);
  }

  const parsed = mapSchema.safeParse(raw);
  if (!parsed.success) {
    throw new MapValidationError(
      parsed.error.issues.map((issue) => {
        const where = formatPath(issue.path);
        return where ? `${where}: ${issue.message}` : issue.message;
      }),
    );
  }

  const map: MapDef = parsed.data;
  const issues = checkMapRules(map);
  if (issues.length > 0) throw new MapValidationError(issues);
  return map;
}

/** The map rules that a valid structure can still break. Returns a list of problems (empty = ok). */
export function checkMapRules(map: MapDef): string[] {
  const issues: string[] = [];
  const last = map.squares;

  if (map.layout.type === 'spiral' && map.squares % map.layout.columns !== 0) {
    issues.push(
      `A spiral map must fill its grid: squares (${map.squares}) must be a multiple of columns (${map.layout.columns}).`,
    );
  }
  const inBoard = (n: number): boolean => n >= 1 && n <= last;

  // Which roles each square has, to catch squares used twice.
  const roles = new Map<number, string[]>();
  const addRole = (square: number, role: string): void => {
    roles.set(square, [...(roles.get(square) ?? []), role]);
  };

  for (const { from, to } of map.ladders) {
    const label = `Ladder ${from} → ${to}`;
    for (const n of [from, to]) {
      if (!inBoard(n)) issues.push(`${label}: square ${n} is outside the board (1–${last}).`);
    }
    if (to <= from) issues.push(`${label}: a ladder must go up (its "to" must be higher than "from").`);
    addRole(from, 'ladder start');
  }

  for (const { from, to } of map.snakes) {
    const label = `Snake ${from} → ${to}`;
    for (const n of [from, to]) {
      if (!inBoard(n)) issues.push(`${label}: square ${n} is outside the board (1–${last}).`);
    }
    if (to >= from) issues.push(`${label}: a snake must go down (its "to" must be lower than "from").`);
    if (from === last) {
      issues.push(`${label}: reaching the last square finishes the game, so a snake cannot start there.`);
    }
    addRole(from, 'snake head');
  }

  for (const { square, type } of map.special) {
    if (!inBoard(square)) {
      issues.push(`Special square "${type}" at ${square}: square ${square} is outside the board (1–${last}).`);
    } else if (square === last) {
      issues.push(`Special square "${type}" at ${square}: reaching the last square finishes the game, so nothing can happen there.`);
    }
    addRole(square, `special square "${type}"`);
  }

  const seenItems = new Set<string>();
  for (const item of map.items) {
    if (seenItems.has(item)) issues.push(`Item "${item}" is listed more than once.`);
    seenItems.add(item);
  }

  for (const [square, list] of roles) {
    if (list.length > 1) issues.push(`Square ${square} has more than one role: ${list.join(', ')}.`);
  }

  return issues;
}
