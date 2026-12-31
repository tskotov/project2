/**
 * The hotkeys of the game: what each key does, the defaults, the rules for choosing a key, and saving.
 * Keys are `KeyboardEvent.key` values (a single character is lower case: "q", "1", " " for Space).
 */

/** The things a key can be set to do. */
export type HotkeyAction = 'roll' | 'item1' | 'item2' | 'item3';

export interface HotkeyInfo {
  readonly id: HotkeyAction;
  /** What the player reads in the Hotkeys menu. */
  readonly label: string;
}

/** All the actions that can be given a key, in the order the Hotkeys menu lists them. */
export const HOTKEY_ACTIONS: readonly HotkeyInfo[] = [
  { id: 'roll', label: 'Roll the dice' },
  { id: 'item1', label: 'Use the item in slot 1' },
  { id: 'item2', label: 'Use the item in slot 2' },
  { id: 'item3', label: 'Use the item in slot 3' },
];

export type Hotkeys = Readonly<Record<HotkeyAction, string>>;

export const DEFAULT_HOTKEYS: Hotkeys = { roll: ' ', item1: '1', item2: '2', item3: '3' };

/** Keys that always do the same thing and cannot be changed. Shown in the Hotkeys menu, locked. */
export const FIXED_HOTKEYS: readonly { readonly label: string; readonly key: string }[] = [
  { label: 'Roll the dice (as well)', key: 'Enter' },
  { label: 'Close a window or cancel a choice', key: 'Escape' },
  { label: 'Keep the first or second roll (Double Roll)', key: '1 / 2' },
];

/** The item slot (0, 1, 2) of an item action, or null for the other actions. */
export function itemSlotOf(action: HotkeyAction | null): number | null {
  switch (action) {
    case 'item1':
      return 0;
    case 'item2':
      return 1;
    case 'item3':
      return 2;
    default:
      return null;
  }
}

/** One way to write a key: a single character in lower case ("Q" and "q" are the same key). */
export function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ' ': 'Space',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
  Backspace: '⌫',
  Delete: 'Del',
};

/** How a key is shown to the player: "Space", "Q", "1", "F5". */
export function keyLabel(key: string): string {
  return KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

/** Keys that are only modifiers: pressing one alone does not choose a key. */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'Fn', 'OS']);

export function isModifierKey(key: string): boolean {
  return MODIFIER_KEYS.has(key);
}

/** Why a key cannot be given to an action, or null if it can. */
export function reservedReason(key: string): string | null {
  switch (key) {
    case 'Escape':
      return 'Esc always closes a window or cancels a choice.';
    case 'Enter':
      return 'Enter is also used to press buttons.';
    case 'Tab':
      return 'Tab is used to move between buttons.';
    default:
      return null;
  }
}

/** The problems with a set of hotkeys (empty = fine): reserved keys, and one key used twice. */
export function checkHotkeys(hotkeys: Hotkeys): string[] {
  const problems: string[] = [];
  const used = new Map<string, string>();
  for (const { id, label } of HOTKEY_ACTIONS) {
    const key = hotkeys[id];
    const reason = reservedReason(key);
    if (reason) problems.push(`${label}: ${keyLabel(key)} cannot be used. ${reason}`);
    const other = used.get(key);
    if (other) problems.push(`${keyLabel(key)} is used for both "${other}" and "${label}".`);
    used.set(key, label);
  }
  return problems;
}

/** The action a key is set to, or null. */
export function actionForKey(hotkeys: Hotkeys, key: string): HotkeyAction | null {
  const normal = normalizeKey(key);
  return HOTKEY_ACTIONS.find((a) => hotkeys[a.id] === normal)?.id ?? null;
}

export function sameHotkeys(a: Hotkeys, b: Hotkeys): boolean {
  return HOTKEY_ACTIONS.every(({ id }) => a[id] === b[id]);
}

// ---- Saving ----

const STORAGE_KEY = 'snakes-and-ladders.hotkeys';

/** The part of localStorage that is used (so tests can give a fake one). */
export interface HotkeyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The browser's storage, or null when it is not available (it can be blocked, e.g. in a private window). */
function browserStorage(): HotkeyStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the saved hotkeys. Anything missing or not valid falls back to the default: a key that is
 * not a text, an unknown action, and a saved set that breaks the rules (a reserved key, a key used twice).
 */
export function loadHotkeys(storage: HotkeyStorage | null = browserStorage()): Hotkeys {
  let saved: unknown;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    saved = text ? JSON.parse(text) : null;
  } catch {
    return DEFAULT_HOTKEYS;
  }
  if (typeof saved !== 'object' || saved === null) return DEFAULT_HOTKEYS;
  const record = saved as Record<string, unknown>;
  const loaded = Object.fromEntries(
    HOTKEY_ACTIONS.map(({ id }) => {
      const key = record[id];
      return [id, typeof key === 'string' && key.length > 0 ? normalizeKey(key) : DEFAULT_HOTKEYS[id]];
    }),
  ) as Record<HotkeyAction, string>;
  return checkHotkeys(loaded).length === 0 ? loaded : DEFAULT_HOTKEYS;
}

let current: Hotkeys | null = null;

/** The hotkeys in use right now (read from the saved ones the first time). */
export function getHotkeys(): Hotkeys {
  current ??= loadHotkeys();
  return current;
}

/**
 * Makes these the hotkeys in use and saves them in the browser. Returns false if they could not be
 * saved (they still work until the page is closed).
 */
export function saveHotkeys(hotkeys: Hotkeys, storage: HotkeyStorage | null = browserStorage()): boolean {
  if (checkHotkeys(hotkeys).length > 0) throw new Error(`Invalid hotkeys: ${checkHotkeys(hotkeys).join(' ')}`);
  current = { ...hotkeys };
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(hotkeys));
    return true;
  } catch {
    return false;
  }
}
