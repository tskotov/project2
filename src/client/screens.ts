import {
  STASH_SIZE,
  CHARACTERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  countSeats,
  mathRng,
  seatProblems,
  shuffleSeats,
  type Character,
  type GameSettings,
  type ItemId,
  type MapDef,
  type PlayerSetup,
  type Stash,
  type Seat,
  type Seats,
} from '../rules/index.js';
import { cssColor } from './characters.js';
import { headImageUrl } from './figures.js';
import {
  FIXED_HOTKEYS,
  HOTKEY_ACTIONS,
  isModifierKey,
  keyLabel,
  normalizeKey,
  reservedReason,
  sameHotkeys,
  type HotkeyAction,
  type Hotkeys,
} from './hotkeys.js';
import { ITEM_INFO, itemImageUrl } from './itemArt.js';
import { itemSettingsPanel } from './itemSettings.js';
import { attachItemTooltip, hideItemTooltip } from './itemTooltip.js';
import { summarizeMap } from './squareInfo.js';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function panel(...children: HTMLElement[]): HTMLElement {
  const screen = el('div', 'screen');
  const box = el('div', 'screen-box');
  box.append(...children);
  screen.append(box);
  return screen;
}

/** One entry of a menu. An entry without an action is shown but disabled ("Coming soon"). */
interface MenuEntry {
  readonly label: string;
  readonly action?: () => void;
}

/** A column of big buttons, like the start menu and the Settings menu. */
function menuList(entries: readonly MenuEntry[]): HTMLElement {
  const list = el('div', 'menu');
  for (const entry of entries) {
    const button = el('button', entry.action ? 'primary' : undefined, entry.label);
    button.type = 'button';
    const { action } = entry;
    if (action) {
      button.addEventListener('click', action);
    } else {
      button.disabled = true;
      button.title = 'Coming soon';
      button.append(el('span', 'soon', 'Coming soon'));
    }
    list.append(button);
  }
  return list;
}

/** The start menu, the first thing the player sees. Start Game opens the game setup; Play Online the online window. */
export function menuScreen(onStart: () => void, onSettings: () => void, onOnline: () => void): HTMLElement {
  return panel(
    el('h1', 'menu-title', 'Snakes & Ladders'),
    menuList([
      { label: 'Start Game', action: onStart },
      { label: 'Play Online', action: onOnline },
      { label: 'Character' },
      { label: 'Story Collection' },
      { label: 'Settings', action: onSettings },
    ]),
  );
}

/** The Settings menu. Only Hotkeys works for now. Esc goes back. */
export function settingsScreen(onHotkeys: () => void, onBack: () => void): HTMLElement {
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') back();
  };
  const leave = (): void => window.removeEventListener('keydown', onKey);
  const back = (): void => {
    leave();
    onBack();
  };
  window.addEventListener('keydown', onKey);

  const backButton = el('button', 'back', 'Back');
  backButton.type = 'button';
  backButton.addEventListener('click', back);
  return panel(
    el('h1', 'menu-title', 'Settings'),
    menuList([
      {
        label: 'Hotkeys',
        action: () => {
          leave();
          onHotkeys();
        },
      },
      { label: 'Sound' },
      { label: 'Music' },
      { label: 'Language' },
      { label: 'Theme' },
    ]),
    backButton,
  );
}

/**
 * The Hotkeys menu: every hotkey, and a way to change each one (click it, then press the new key).
 * - Back goes to Settings. With unsaved changes it first asks: save, discard, or keep editing.
 * - Cancel throws away the unsaved changes (grey when there are none).
 * - Save keeps the changes and stays in the menu (grey when there is nothing to save).
 * Esc stops choosing a key, or else does what Back does.
 */
export function hotkeysScreen(
  initial: Hotkeys,
  onSave: (hotkeys: Hotkeys) => boolean,
  onBack: () => void,
): HTMLElement {
  let saved: Hotkeys = initial;
  let draft: Hotkeys = initial;
  /** The action that is waiting for a key press, if any. */
  let choosing: HotkeyAction | null = null;
  let message: { text: string; good: boolean } | null = null;

  const rows = el('ul', 'hotkeys');
  const note = el('p', 'hotkey-message');
  const back = el('button', undefined, 'Back');
  const cancel = el('button', undefined, 'Cancel');
  const save = el('button', 'primary', 'Save');
  for (const button of [back, cancel, save]) button.type = 'button';

  const dirty = (): boolean => !sameHotkeys(draft, saved);

  const render = (): void => {
    rows.replaceChildren();
    for (const { id, label } of HOTKEY_ACTIONS) {
      const row = el('li', 'hotkey');
      const key = el('button', 'key', choosing === id ? 'Press a key…' : keyLabel(draft[id]));
      key.type = 'button';
      key.classList.toggle('choosing', choosing === id);
      key.classList.toggle('changed', draft[id] !== saved[id]);
      key.setAttribute('aria-label', `${label}: ${keyLabel(draft[id])}. Click to change.`);
      key.addEventListener('click', () => {
        choosing = choosing === id ? null : id;
        message = null;
        render();
      });
      row.append(el('span', 'hotkey-label', label), key);
      rows.append(row);
    }
    for (const fixed of FIXED_HOTKEYS) {
      const row = el('li', 'hotkey fixed');
      const key = el('span', 'key locked', keyLabel(fixed.key));
      key.title = 'This key cannot be changed';
      row.append(el('span', 'hotkey-label', fixed.label), key);
      rows.append(row);
    }
    cancel.disabled = !dirty();
    save.disabled = !dirty();
    note.textContent = message?.text ?? '';
    note.classList.toggle('good', message?.good === true);
  };

  const finish = (): void => {
    window.removeEventListener('keydown', onKey, true);
    onBack();
  };

  const doSave = (): void => {
    const stored = onSave(draft);
    saved = draft;
    message = stored
      ? { text: 'Saved.', good: true }
      : { text: 'Saved for this session only: the browser does not allow saving.', good: false };
    render();
  };
  const doCancel = (): void => {
    draft = saved;
    choosing = null;
    message = null;
    render();
  };

  const screen = panel(
    el('h1', undefined, 'Hotkeys'),
    el('p', 'subtitle', 'Click a key, then press the new key. The changes count once you save them.'),
    rows,
    note,
    (() => {
      const buttons = el('div', 'buttons hotkey-buttons');
      buttons.append(back, cancel, save);
      return buttons;
    })(),
  );

  /** Back: asks first when there are unsaved changes. */
  const askBack = (): void => {
    if (!dirty()) {
      finish();
      return;
    }
    const dialog = el('div', 'screen modal');
    const box = el('div', 'screen-box confirm');
    const keep = el('button', undefined, 'Keep editing');
    const discard = el('button', undefined, 'Discard changes');
    const saveFirst = el('button', 'primary', 'Save');
    for (const button of [keep, discard, saveFirst]) button.type = 'button';
    keep.addEventListener('click', () => dialog.remove());
    discard.addEventListener('click', () => {
      doCancel();
      finish();
    });
    saveFirst.addEventListener('click', () => {
      doSave();
      finish();
    });
    const buttons = el('div', 'buttons');
    buttons.append(keep, discard, saveFirst);
    box.append(
      el('h1', undefined, 'Unsaved changes'),
      el('p', undefined, 'Do you want to save your hotkey changes before going back to Settings?'),
      buttons,
    );
    dialog.append(box);
    screen.append(dialog);
    saveFirst.focus();
  };

  back.addEventListener('click', askBack);
  cancel.addEventListener('click', doCancel);
  save.addEventListener('click', doSave);

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (choosing) {
        choosing = null;
        message = null;
        render();
      } else if (!screen.querySelector('.confirm')) {
        askBack();
      } else {
        screen.querySelector('.screen.modal')?.remove();
      }
      return;
    }
    if (!choosing) return;
    // A key is being chosen: this key press is the answer, and nothing else may react to it.
    event.preventDefault();
    event.stopPropagation();
    if (isModifierKey(event.key) || event.repeat) return;
    const key = normalizeKey(event.key);
    const reason = reservedReason(key);
    const other = HOTKEY_ACTIONS.find((a) => a.id !== choosing && draft[a.id] === key);
    if (reason) {
      message = { text: `${keyLabel(key)} cannot be used. ${reason}`, good: false };
    } else if (other) {
      message = { text: `${keyLabel(key)} is already used for "${other.label}". Pick another key, or change that one first.`, good: false };
    } else {
      draft = { ...draft, [choosing]: key };
      choosing = null;
      message = null;
    }
    render();
  };
  window.addEventListener('keydown', onKey, true);
  render();
  return screen;
}

const SEAT_LABELS: Record<Seat, string> = { human: 'Human', ai: 'AI', empty: 'Empty' };
const SEAT_ORDER: readonly Seat[] = ['human', 'ai', 'empty'];

/** What the player chooses in the New Game window. */
export interface GameSetup {
  readonly seats: Seats;
  readonly mapId: string;
  /** How items are chosen (starting items, bonus items). */
  readonly settings: GameSettings;
}

/**
 * The New Game window, a pop-up over the start menu. Players: each of the characters is set
 * to Human, AI or Empty, like the game setup in Heroes of Might and Magic III (several humans
 * share the screen and take turns). Map: which map to play. Esc, Cancel, or a click outside the
 * window closes it.
 */
export function setupScreen(
  initial: GameSetup,
  maps: readonly MapDef[],
  onStart: (setup: GameSetup) => void,
  onCancel: () => void,
): HTMLElement {
  let seats: Seats = initial.seats;
  let mapId = maps.some((m) => m.id === initial.mapId) ? initial.mapId : (maps[0]?.id ?? '');
  let settings: GameSettings = initial.settings;

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') cancel();
  };
  const close = (): void => window.removeEventListener('keydown', onKey);
  const cancel = (): void => {
    close();
    onCancel();
  };
  window.addEventListener('keydown', onKey);

  const rows = el('ul', 'seats');
  const summary = el('p', 'seat-summary');
  const problems = el('p', 'seat-problems');
  const start = el('button', 'primary', 'Start game');
  start.addEventListener('click', () => {
    if (seatProblems(seats).length === 0 && mapId) {
      close();
      onStart({ seats, mapId, settings });
    }
  });
  const back = el('button', 'back', 'Cancel');
  back.type = 'button';
  back.addEventListener('click', cancel);
  const random = el('button', undefined, 'Random');
  random.type = 'button';
  random.title = 'Give the same seats to random characters';
  random.addEventListener('click', () => {
    seats = shuffleSeats(seats, mathRng());
    render();
  });

  const mapChoices = el('div', 'chips');
  const mapDetails = el('div', 'map-details');
  const itemSettings = el('div');

  const render = (): void => {
    itemSettings.replaceChildren(
      itemSettingsPanel(settings, true, (changed) => {
        settings = changed;
        render();
      }),
    );
    rows.replaceChildren();
    for (const character of CHARACTERS) {
      const row = el('li', 'seat');
      const head = el('img', 'head');
      head.src = headImageUrl(character);
      head.alt = '';
      head.draggable = false;
      head.style.borderColor = cssColor(character);
      const name = el('span', 'seat-name', character);
      const choices = el('div', 'segmented');
      for (const seat of SEAT_ORDER) {
        const button = el('button', 'chip', SEAT_LABELS[seat]);
        button.type = 'button';
        button.classList.toggle('selected', seats[character] === seat);
        button.setAttribute('aria-pressed', String(seats[character] === seat));
        button.addEventListener('click', () => {
          seats = { ...seats, [character]: seat };
          render();
        });
        choices.append(button);
      }
      row.append(head, name, choices);
      rows.append(row);
    }

    const humans = countSeats(seats, 'human');
    const ais = countSeats(seats, 'ai');
    summary.textContent = `${humans + ais} players: ${humans} human, ${ais} AI`;
    const found = seatProblems(seats);
    problems.textContent = found.join(' ');
    start.disabled = found.length > 0 || !mapId;

    mapChoices.replaceChildren();
    for (const map of maps) {
      const button = el('button', 'chip', map.name);
      button.type = 'button';
      button.classList.toggle('selected', map.id === mapId);
      button.setAttribute('aria-pressed', String(map.id === mapId));
      button.addEventListener('click', () => {
        mapId = map.id;
        render();
      });
      mapChoices.append(button);
    }
    mapDetails.replaceChildren();
    const chosen = maps.find((m) => m.id === mapId);
    if (chosen) {
      const summary = summarizeMap(chosen);
      mapDetails.append(el('p', undefined, `${summary.squares} squares · ${summary.size}`));
      const features = el('ul', 'map-features');
      for (const feature of summary.features) {
        const item = el('li', 'feature');
        item.title = feature.text;
        item.append(feature.name, el('b', undefined, ` ×${feature.count}`));
        features.append(item);
      }
      mapDetails.append(features);
    }
  };
  render();

  const heading = el('div', 'seats-heading');
  heading.append(el('h2', undefined, 'Players'), random);

  const screen = panel(
    el('h1', undefined, 'New Game'),
    el('p', 'subtitle', `Choose the players (${MIN_PLAYERS} to ${MAX_PLAYERS}) and the map. Humans share this screen.`),
    heading,
    rows,
    summary,
    problems,
    el('h2', undefined, 'Map'),
    mapChoices,
    mapDetails,
    el('h2', undefined, 'Items'),
    itemSettings,
    start,
    back,
  );
  screen.classList.add('modal');
  // A click on the dimmed area outside the window closes it.
  screen.addEventListener('click', (event) => {
    if (event.target === screen) cancel();
  });
  return screen;
}

export function resultScreen(
  ranking: readonly PlayerSetup[],
  onPlayAgain: () => void,
  onChangeSetup: () => void,
  onMenu: () => void,
): HTMLElement {
  const humans = ranking.filter((p) => p.kind === 'human').length;
  const label = (p: PlayerSetup): string =>
    p.kind === 'ai' ? `${p.character} (AI)` : humans === 1 ? `${p.character} (You)` : p.character;

  const winner = ranking[0];
  const title = !winner
    ? 'Game over'
    : winner.kind === 'ai'
      ? `${winner.character} (AI) wins`
      : humans === 1
        ? 'You win! 🎉'
        : `${winner.character} wins! 🎉`;

  const list = el('ol', 'ranking');
  for (const player of ranking) {
    const item = el('li');
    const dot = el('span', 'dot');
    dot.style.background = cssColor(player.character);
    item.append(dot, el('span', undefined, label(player)));
    list.append(item);
  }

  const again = el('button', 'primary', 'Play again');
  again.addEventListener('click', onPlayAgain);
  const change = el('button', undefined, 'Change players');
  change.addEventListener('click', onChangeSetup);
  const menu = el('button', undefined, 'Main menu');
  menu.addEventListener('click', onMenu);
  const buttons = el('div', 'buttons');
  buttons.append(again, change, menu);

  return panel(el('h1', undefined, title), list, buttons);
}

/**
 * Shown when a player picks up an item but already holds 3: drop the new item, or click one of
 * the held items to replace it with the new one.
 */
export function fullStashScreen(
  character: Character,
  item: ItemId,
  stash: Stash,
  onChoose: (choice: 'drop' | { readonly replace: number }) => void,
): HTMLElement {
  const picture = (id: ItemId): HTMLImageElement => {
    const img = el('img', 'stash-picture');
    img.src = itemImageUrl(id, 'large');
    img.alt = ITEM_INFO[id].name;
    img.draggable = false;
    return img;
  };

  const incoming = el('div', 'stash-incoming');
  incoming.append(picture(item), el('strong', undefined, ITEM_INFO[item].name));

  const held = el('div', 'item-slots');
  for (let slot = 0; slot < STASH_SIZE; slot++) {
    const heldItem = stash[slot] ?? null;
    const button = el('button', 'item-slot usable');
    button.type = 'button';
    if (heldItem) {
      button.append(picture(heldItem));
      button.setAttribute('aria-label', `Replace ${ITEM_INFO[heldItem].name} with ${ITEM_INFO[item].name}`);
      attachItemTooltip(button, () => heldItem);
      button.addEventListener('click', () => onChoose({ replace: slot }));
    } else {
      button.disabled = true;
    }
    held.append(button);
  }

  const drop = el('button', 'primary', `Drop ${ITEM_INFO[item].name}`);
  drop.addEventListener('click', () => onChoose('drop'));

  return panel(
    el('h1', undefined, 'Your items are full'),
    el('p', 'subtitle', `${character} found a new item, but can only hold ${STASH_SIZE}.`),
    incoming,
    el('h2', undefined, 'Click an item to replace it with the new one, or drop the new item.'),
    held,
    drop,
  );
}

/**
 * Dev shortcut: lists the items of the map. Click one to add it to the stash of the player whose
 * turn it is. Esc or "Close" leaves without adding anything.
 */
export function itemPickerScreen(items: readonly ItemId[], onPick: (item: ItemId | null) => void): HTMLElement {
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') choose(null);
  };
  const choose = (item: ItemId | null): void => {
    window.removeEventListener('keydown', onKey);
    onPick(item);
  };
  window.addEventListener('keydown', onKey);

  const list = el('div', 'item-choices');
  for (const item of items) {
    const info = ITEM_INFO[item];
    const button = el('button', 'item-choice');
    button.type = 'button';
    const img = el('img', 'stash-picture');
    img.src = itemImageUrl(item, 'large');
    img.alt = '';
    img.draggable = false;
    const text = el('div');
    text.append(el('strong', undefined, info.name), el('p', undefined, info.description));
    button.append(img, text);
    attachItemTooltip(button, () => item);
    button.addEventListener('click', () => {
      hideItemTooltip();
      choose(item);
    });
    list.append(button);
  }

  const close = el('button', undefined, 'Close');
  close.addEventListener('click', () => choose(null));
  return panel(
    el('h1', undefined, 'Add an item'),
    el('p', 'subtitle', 'Click an item to add it to the stash of the player whose turn it is.'),
    items.length > 0 ? list : el('p', undefined, 'This map has no items.'),
    close,
  );
}

/** Shown when the map file is invalid: the game refuses to start and says what is wrong. */
export function mapErrorScreen(issues: readonly string[]): HTMLElement {
  const list = el('ul', 'issues');
  for (const issue of issues) list.append(el('li', undefined, issue));
  return panel(
    el('h1', undefined, 'A map file is invalid'),
    el('p', undefined, 'Fix the file in the maps folder and reload the page:'),
    list,
  );
}
