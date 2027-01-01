import type { Rng } from './rng.js';
import {
  STASH_SIZE,
  type Character,
  type GameEvent,
  type GameSettings,
  type ItemId,
  type MapDef,
  type PendingPick,
} from './types.js';

/** The values a new game starts with. */
export const DEFAULT_SETTINGS: GameSettings = { startingItems: 3, bonusItems: 1, bonusEvery: 3, firstBonusTurn: 4 };

/** The smallest and largest value of each setting. */
export const SETTING_LIMITS: Readonly<Record<keyof GameSettings, { readonly min: number; readonly max: number }>> = {
  startingItems: { min: 0, max: STASH_SIZE },
  bonusItems: { min: 0, max: STASH_SIZE },
  bonusEvery: { min: 0, max: 15 },
  firstBonusTurn: { min: 0, max: 15 },
};

/** The default settings with some values changed. Throws if a value is out of range (see `settingsProblems`). */
export function makeSettings(changes: Partial<GameSettings> = {}): GameSettings {
  const settings = { ...DEFAULT_SETTINGS, ...changes };
  const problems = settingsProblems(settings);
  if (problems.length > 0) throw new Error(problems.join(' '));
  return settings;
}

/** What is wrong with the settings (empty list = fine). */
export function settingsProblems(settings: GameSettings): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(SETTING_LIMITS) as (keyof GameSettings)[]) {
    const { min, max } = SETTING_LIMITS[key];
    const value = settings[key];
    if (!Number.isInteger(value) || value < min || value > max) {
      problems.push(`${key} must be a whole number from ${min} to ${max}.`);
    }
  }
  return problems;
}

/** Whether bonus items are given at all in a game with these settings. */
export function bonusesOn(settings: GameSettings): boolean {
  return settings.bonusItems > 0 && settings.bonusEvery > 0;
}

/**
 * Whether the player's own turn number `turn` (1 is the first) starts with a bonus. The first bonus is on
 * `firstBonusTurn` (0 counts as 1), then every `bonusEvery` turns: with 4 and 3 that is turns 4, 7, 10, ...
 */
export function isBonusTurn(settings: GameSettings, turn: number): boolean {
  if (!bonusesOn(settings)) return false;
  const first = Math.max(1, settings.firstBonusTurn);
  return turn >= first && (turn - first) % settings.bonusEvery === 0;
}

/**
 * A player's turn begins: counts it and, if it is a bonus turn, offers the bonus (adds a `bonus_offer` event
 * and returns what is pending). `player` is changed in place: pass a copy.
 */
export function beginTurn(
  settings: GameSettings,
  player: { turns: number; readonly character: Character },
  events: GameEvent[],
): PendingPick | null {
  player.turns += 1;
  if (!isBonusTurn(settings, player.turns)) return null;
  events.push({ type: 'bonus_offer', character: player.character, left: settings.bonusItems });
  return { character: player.character, left: settings.bonusItems, source: 'bonus' };
}

/** What is wrong with the starting items of one player (empty list = fine). */
export function startItemProblems(map: MapDef, items: readonly ItemId[], count?: number): string[] {
  const problems: string[] = [];
  if (items.length > STASH_SIZE) problems.push(`A player can hold only ${STASH_SIZE} items.`);
  if (count !== undefined && items.length !== count) problems.push(`Choose exactly ${count} items.`);
  for (const item of items) {
    if (!map.items.includes(item)) problems.push(`${item} is not on this map.`);
  }
  return problems;
}

/** `count` items of the map, chosen at random (the same item can come up again). For computer players and timeouts. */
export function randomItems(map: MapDef, count: number, rng: Rng): ItemId[] {
  const items: ItemId[] = [];
  for (let i = 0; i < count; i++) {
    const item = map.items[rng.int(0, map.items.length - 1)];
    if (item) items.push(item);
  }
  return items;
}
