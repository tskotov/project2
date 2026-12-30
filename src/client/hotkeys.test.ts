import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOTKEYS,
  HOTKEY_ACTIONS,
  actionForKey,
  checkHotkeys,
  isModifierKey,
  itemSlotOf,
  keyLabel,
  loadHotkeys,
  normalizeKey,
  reservedReason,
  sameHotkeys,
  saveHotkeys,
  type HotkeyStorage,
  type Hotkeys,
} from './hotkeys.js';

/** A tiny fake of localStorage. */
function fakeStorage(initial: Record<string, string> = {}): HotkeyStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const KEY = 'snakes-and-ladders.hotkeys';

describe('defaults', () => {
  it('Space rolls the dice and 1, 2, 3 use the items in slots 1, 2, 3', () => {
    expect(DEFAULT_HOTKEYS).toEqual({ roll: ' ', item1: '1', item2: '2', item3: '3' });
    expect(actionForKey(DEFAULT_HOTKEYS, ' ')).toBe('roll');
    expect(itemSlotOf(actionForKey(DEFAULT_HOTKEYS, '1'))).toBe(0);
    expect(itemSlotOf(actionForKey(DEFAULT_HOTKEYS, '2'))).toBe(1);
    expect(itemSlotOf(actionForKey(DEFAULT_HOTKEYS, '3'))).toBe(2);
  });

  it('are valid, and every action has one', () => {
    expect(checkHotkeys(DEFAULT_HOTKEYS)).toEqual([]);
    expect(HOTKEY_ACTIONS.map((a) => a.id).sort()).toEqual(Object.keys(DEFAULT_HOTKEYS).sort());
  });
});

describe('keys', () => {
  it('treats upper and lower case as the same key', () => {
    expect(normalizeKey('Q')).toBe('q');
    expect(normalizeKey('Enter')).toBe('Enter');
    expect(actionForKey({ ...DEFAULT_HOTKEYS, item1: 'q' }, 'Q')).toBe('item1');
  });

  it('finds nothing for a key that is not set', () => {
    expect(actionForKey(DEFAULT_HOTKEYS, 'x')).toBeNull();
    expect(itemSlotOf(null)).toBeNull();
    expect(itemSlotOf('roll')).toBeNull();
  });

  it('has readable names', () => {
    expect(keyLabel(' ')).toBe('Space');
    expect(keyLabel('q')).toBe('Q');
    expect(keyLabel('1')).toBe('1');
    expect(keyLabel('F5')).toBe('F5');
    expect(keyLabel('ArrowLeft')).toBe('←');
  });

  it('knows the modifier keys, which alone do not choose a key', () => {
    for (const key of ['Shift', 'Control', 'Alt', 'Meta']) expect(isModifierKey(key)).toBe(true);
    expect(isModifierKey('a')).toBe(false);
  });

  it('keeps Esc, Enter and Tab for itself', () => {
    for (const key of ['Escape', 'Enter', 'Tab']) expect(reservedReason(key), key).not.toBeNull();
    expect(reservedReason('q')).toBeNull();
    expect(reservedReason(' ')).toBeNull();
  });
});

describe('checkHotkeys', () => {
  it('rejects a key used twice', () => {
    const problems = checkHotkeys({ ...DEFAULT_HOTKEYS, item2: '1' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/1 is used for both "Use the item in slot 1" and "Use the item in slot 2"/);
  });

  it('rejects a reserved key', () => {
    expect(checkHotkeys({ ...DEFAULT_HOTKEYS, roll: 'Escape' })[0]).toMatch(/Esc cannot be used/);
  });

  it('accepts any other change, such as swapping two keys', () => {
    expect(checkHotkeys({ ...DEFAULT_HOTKEYS, item1: '2', item2: '1' })).toEqual([]);
  });
});

describe('sameHotkeys', () => {
  it('compares every action', () => {
    expect(sameHotkeys(DEFAULT_HOTKEYS, { ...DEFAULT_HOTKEYS })).toBe(true);
    expect(sameHotkeys(DEFAULT_HOTKEYS, { ...DEFAULT_HOTKEYS, item3: 'x' })).toBe(false);
  });
});

describe('saving and loading', () => {
  const custom: Hotkeys = { roll: 'r', item1: 'q', item2: 'w', item3: 'e' };

  it('gives the defaults when nothing is saved', () => {
    expect(loadHotkeys(fakeStorage())).toEqual(DEFAULT_HOTKEYS);
    expect(loadHotkeys(null)).toEqual(DEFAULT_HOTKEYS);
  });

  it('saves, and loads what was saved', () => {
    const storage = fakeStorage();
    expect(saveHotkeys(custom, storage)).toBe(true);
    expect(JSON.parse(storage.data[KEY] ?? '')).toEqual(custom);
    expect(loadHotkeys(storage)).toEqual(custom);
  });

  it('does not save hotkeys that break the rules', () => {
    const storage = fakeStorage();
    expect(() => saveHotkeys({ ...custom, item1: 'Escape' }, storage)).toThrow(/Invalid hotkeys/);
    expect(() => saveHotkeys({ ...custom, item2: 'q' }, storage)).toThrow(/Invalid hotkeys/);
    expect(storage.data[KEY]).toBeUndefined();
  });

  it('says so when the storage cannot be used, and the hotkeys still work for now', () => {
    const broken: HotkeyStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(saveHotkeys(custom, broken)).toBe(false);
    expect(saveHotkeys(custom, null)).toBe(false);
  });

  it('falls back to the defaults for saved text that is not valid', () => {
    expect(loadHotkeys(fakeStorage({ [KEY]: 'not json' }))).toEqual(DEFAULT_HOTKEYS);
    expect(loadHotkeys(fakeStorage({ [KEY]: '42' }))).toEqual(DEFAULT_HOTKEYS);
    expect(loadHotkeys(fakeStorage({ [KEY]: 'null' }))).toEqual(DEFAULT_HOTKEYS);
  });

  it('uses the default for an action that is missing or wrong, and keeps the rest', () => {
    const storage = fakeStorage({ [KEY]: JSON.stringify({ roll: 'r', item1: 7, item2: '', extra: 'x' }) });
    expect(loadHotkeys(storage)).toEqual({ roll: 'r', item1: '1', item2: '2', item3: '3' });
  });

  it('falls back to the defaults when the saved set breaks the rules', () => {
    expect(loadHotkeys(fakeStorage({ [KEY]: JSON.stringify({ ...custom, item1: 'Escape' }) }))).toEqual(DEFAULT_HOTKEYS);
    expect(loadHotkeys(fakeStorage({ [KEY]: JSON.stringify({ ...custom, item2: 'q' }) }))).toEqual(DEFAULT_HOTKEYS);
  });
});
