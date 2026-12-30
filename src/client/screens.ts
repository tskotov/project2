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
  type ItemId,
  type MapDef,
  type PlayerSetup,
  type Stash,
  type Seat,
  type Seats,
} from '../rules/index.js';
import { cssColor } from './characters.js';
import { headImageUrl } from './figures.js';
import { ITEM_INFO, itemImageUrl } from './itemArt.js';
import { attachItemTooltip, hideItemTooltip } from './itemTooltip.js';
import { summarizeMap } from './squareInfo.js';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function panel(...children: HTMLElement[]): HTMLElement {
  const screen = el('div', 'screen');
  const box = el('div', 'screen-box');
  box.append(...children);
  screen.append(box);
  return screen;
}

/** One entry of the start menu. Only Start Game works for now; the others are shown but disabled. */
interface MenuEntry {
  readonly label: string;
  readonly enabled: boolean;
}

const MENU_ENTRIES: readonly MenuEntry[] = [
  { label: 'Start Game', enabled: true },
  { label: 'Character', enabled: false },
  { label: 'Story Collection', enabled: false },
  { label: 'Settings', enabled: false },
];

/** The start menu, the first thing the player sees. Start Game opens the game setup. */
export function menuScreen(onStart: () => void): HTMLElement {
  const list = el('div', 'menu');
  for (const entry of MENU_ENTRIES) {
    const button = el('button', entry.enabled ? 'primary' : undefined, entry.label);
    button.type = 'button';
    if (entry.enabled) {
      button.addEventListener('click', onStart);
    } else {
      button.disabled = true;
      button.title = 'Coming soon';
      button.append(el('span', 'soon', 'Coming soon'));
    }
    list.append(button);
  }
  return panel(el('h1', 'menu-title', 'Snakes & Ladders'), list);
}

const SEAT_LABELS: Record<Seat, string> = { human: 'Human', ai: 'AI', empty: 'Empty' };
const SEAT_ORDER: readonly Seat[] = ['human', 'ai', 'empty'];

/** What the player chooses in the New Game window. */
export interface GameSetup {
  readonly seats: Seats;
  readonly mapId: string;
}

/**
 * The New Game window, a pop-up over the start menu. Players: each of the six characters is set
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
      onStart({ seats, mapId });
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

  const render = (): void => {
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
    el('p', 'subtitle', `Choose who plays (${MIN_PLAYERS} to ${MAX_PLAYERS} players) and on which map. Humans share this screen and take turns.`),
    heading,
    rows,
    summary,
    problems,
    el('h2', undefined, 'Map'),
    mapChoices,
    mapDetails,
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
