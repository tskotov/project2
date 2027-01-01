import { DEFAULT_SETTINGS, SETTING_LIMITS, bonusesOn, type GameSettings } from '../rules/index.js';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A number with − and + buttons. `editable` false shows the number only. */
function stepper(
  label: string,
  value: number,
  min: number,
  max: number,
  editable: boolean,
  onChange: (value: number) => void,
  unit = (n: number): string => String(n),
): HTMLElement {
  const row = el('div', 'setting-row');
  row.append(el('span', 'setting-label', label));
  const control = el('div', 'stepper');
  const output = el('output', undefined, unit(value));
  output.setAttribute('aria-label', label);
  if (editable) {
    const minus = el('button', 'step', '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', `Less: ${label}`);
    minus.disabled = value <= min;
    minus.addEventListener('click', () => onChange(value - 1));
    const plus = el('button', 'step', '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', `More: ${label}`);
    plus.disabled = value >= max;
    plus.addEventListener('click', () => onChange(value + 1));
    control.append(minus, output, plus);
  } else {
    control.append(output);
  }
  row.append(control);
  return row;
}

/**
 * The item settings of a game (starting items, and bonus items with their switch), for the New Game window and
 * the lobby. With `editable` false (a guest in the lobby) it only shows the values. `onChange` gets the new settings.
 *
 * "Bonus items: Off" is stored as `bonusEvery` 0, so the game rules need no separate switch.
 */
export function itemSettingsPanel(
  settings: GameSettings,
  editable: boolean,
  onChange: (settings: GameSettings) => void,
): HTMLElement {
  const box = el('div', 'item-settings');
  const limits = SETTING_LIMITS;
  const on = bonusesOn(settings);

  box.append(
    stepper('Starting items', settings.startingItems, limits.startingItems.min, limits.startingItems.max, editable, (v) =>
      onChange({ ...settings, startingItems: v }),
    ),
  );

  const switchRow = el('div', 'setting-row');
  switchRow.append(el('span', 'setting-label', 'Bonus items'));
  const segmented = el('div', 'segmented');
  for (const [label, value] of [
    ['On', true],
    ['Off', false],
  ] as const) {
    const chip = el('button', 'chip', label);
    chip.type = 'button';
    chip.classList.toggle('selected', on === value);
    chip.setAttribute('aria-pressed', String(on === value));
    chip.disabled = !editable;
    chip.addEventListener('click', () => {
      if (value === on) return;
      onChange(
        value
          ? {
              ...settings,
              bonusItems: Math.max(1, settings.bonusItems),
              bonusEvery: settings.bonusEvery > 0 ? settings.bonusEvery : DEFAULT_SETTINGS.bonusEvery,
            }
          : { ...settings, bonusEvery: 0 },
      );
    });
    segmented.append(chip);
  }
  switchRow.append(segmented);
  box.append(switchRow);

  if (on) {
    const details = el('div', 'bonus-details');
    details.append(
      stepper('Items per bonus', settings.bonusItems, 1, limits.bonusItems.max, editable, (v) =>
        onChange({ ...settings, bonusItems: v }),
      ),
      stepper('Bonus every', settings.bonusEvery, 1, limits.bonusEvery.max, editable, (v) =>
        onChange({ ...settings, bonusEvery: v }),
        (n) => (n === 1 ? '1 turn' : `${n} turns`),
      ),
      stepper('First bonus on turn', settings.firstBonusTurn, limits.firstBonusTurn.min, limits.firstBonusTurn.max, editable, (v) =>
        onChange({ ...settings, firstBonusTurn: v }),
        (n) => (n === 0 ? '1 (first)' : String(n)),
      ),
    );
    box.append(details);
  }
  box.append(el('p', 'setting-note', settingsSummary(settings)));
  return box;
}

/** The settings in a sentence, for the lobby and the setup window. */
export function settingsSummary(settings: GameSettings): string {
  const start =
    settings.startingItems === 0
      ? 'Nobody chooses items before the game.'
      : `Everybody chooses ${settings.startingItems} item${settings.startingItems === 1 ? '' : 's'} before the game.`;
  if (!bonusesOn(settings)) return `${start} No bonus items during the game.`;
  const first = Math.max(1, settings.firstBonusTurn);
  const n = settings.bonusItems;
  return `${start} On their turn ${first}, and then every ${settings.bonusEvery === 1 ? 'turn' : `${settings.bonusEvery} turns`}, a player chooses ${n} more item${n === 1 ? '' : 's'}.`;
}
