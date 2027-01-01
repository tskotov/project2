import type { Character, ItemId } from '../rules/index.js';
import { cssColor } from './characters.js';
import { headImageUrl } from './figures.js';
import { ITEM_INFO, itemImageUrl } from './itemArt.js';
import { el, panel } from './screens.js';

/** Counts down `seconds` in `target` ("Time left: 0:27"). It stops by itself when the window is taken off the page. */
export function startCountdown(target: HTMLElement, seconds: number, onZero?: () => void): void {
  const endsAt = Date.now() + seconds * 1000;
  target.classList.add('countdown');
  const show = (): boolean => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    target.textContent = left === 0 ? 'Time is up…' : `Time left: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    target.classList.toggle('urgent', left <= 5);
    return left > 0;
  };
  show();
  const timer = setInterval(() => {
    if (!target.isConnected) {
      clearInterval(timer);
      return;
    }
    if (!show()) {
      clearInterval(timer);
      onZero?.();
    }
  }, 250);
}

function picture(item: ItemId): HTMLImageElement {
  const img = el('img', 'stash-picture');
  img.src = itemImageUrl(item, 'large');
  img.alt = '';
  img.draggable = false;
  return img;
}

/** One item as a card: picture, name and what it does. */
function itemCard(item: ItemId, onPick: () => void): HTMLButtonElement {
  const info = ITEM_INFO[item];
  const card = el('button', 'item-choice');
  card.type = 'button';
  const text = el('div');
  text.append(el('strong', undefined, info.name), el('p', undefined, info.description));
  card.append(picture(item), text);
  card.addEventListener('click', onPick);
  return card;
}

function whoIs(character: Character): HTMLElement {
  const head = el('img', 'head');
  head.src = headImageUrl(character);
  head.alt = '';
  head.draggable = false;
  head.style.borderColor = cssColor(character);
  const row = el('div', 'who-picks');
  row.append(head, el('strong', undefined, character));
  return row;
}

export interface ItemSelection {
  readonly character: Character;
  /** Every item that can be chosen (the map's list). */
  readonly items: readonly ItemId[];
  /** How many items to choose. */
  readonly count: number;
  /** Shows a countdown of this many seconds (an online game), or none. */
  readonly seconds: number | null;
  /** What was chosen before (coming back to the window). */
  readonly initial?: readonly ItemId[];
  /** The choice changed (online, it is sent as a draft). */
  readonly onChange?: (items: ItemId[]) => void;
  /** The player pressed the button with the final choice. */
  readonly onDone: (items: ItemId[]) => void;
  /** A way back (the New Game window of a local game). */
  readonly onBack?: () => void;
  /** Says it is a shared screen: the others should look away. */
  readonly hint?: string;
  readonly doneLabel?: string;
}

/**
 * The window where a player chooses their starting items: every item of the map (the same one can be chosen
 * again), `count` of them. A click on an item adds it, a click on a chosen one removes it.
 */
export function itemSelectScreen(options: ItemSelection): HTMLElement {
  const chosen: ItemId[] = [...(options.initial ?? [])].slice(0, options.count);

  const slots = el('div', 'item-slots chosen-items');
  const done = el('button', 'primary');
  done.type = 'button';
  const render = (): void => {
    slots.replaceChildren();
    for (let i = 0; i < options.count; i++) {
      const item = chosen[i];
      const slot = el('button', item ? 'item-slot usable' : 'item-slot empty');
      slot.type = 'button';
      if (item) {
        slot.append(picture(item));
        slot.setAttribute('aria-label', `Remove ${ITEM_INFO[item].name}`);
        slot.addEventListener('click', () => {
          chosen.splice(i, 1);
          render();
          options.onChange?.([...chosen]);
        });
      } else {
        slot.disabled = true;
        slot.setAttribute('aria-label', 'Empty slot');
      }
      slots.append(slot);
    }
    const left = options.count - chosen.length;
    done.disabled = left > 0;
    done.textContent = left > 0 ? `Choose ${left} more` : (options.doneLabel ?? 'Done');
  };

  const list = el('div', 'item-choices');
  for (const item of options.items) {
    list.append(
      itemCard(item, () => {
        if (chosen.length >= options.count) return;
        chosen.push(item);
        render();
        options.onChange?.([...chosen]);
      }),
    );
  }
  done.addEventListener('click', () => {
    if (chosen.length === options.count) options.onDone([...chosen]);
  });
  render();

  const countdown = el('p', 'subtitle');
  if (options.seconds !== null) startCountdown(countdown, options.seconds);

  const parts: HTMLElement[] = [
    whoIs(options.character),
    el('h1', undefined, options.count === 1 ? 'Choose your item' : `Choose your ${options.count} items`),
    el('p', 'subtitle', options.hint ?? 'Your choice stays secret until the game starts. The same item can be chosen more than once.'),
  ];
  if (options.seconds !== null) parts.push(countdown);
  parts.push(slots, list, done);
  if (options.onBack) {
    const back = el('button', 'back', 'Back');
    back.type = 'button';
    back.addEventListener('click', options.onBack);
    parts.push(back);
  }
  const screen = panel(...parts);
  screen.classList.add('modal', 'picking');
  return screen;
}

export interface BonusRequest {
  readonly character: Character;
  readonly items: readonly ItemId[];
  /** How many bonus picks this player still has, this one included. */
  readonly left: number;
  /** Where the picks come from: the bonus of a turn, or a Gift Box the player stopped on. */
  readonly source?: 'bonus' | 'gift_box';
  readonly seconds: number | null;
}

/** The pop-up of a bonus turn or a Gift Box: choose an item to add, or take nothing. */
export function bonusPickScreen(request: BonusRequest, onChoose: (item: ItemId | null) => void): HTMLElement {
  const list = el('div', 'item-choices');
  for (const item of request.items) list.append(itemCard(item, () => onChoose(item)));

  const skip = el('button', undefined, 'Take no item');
  skip.type = 'button';
  skip.addEventListener('click', () => onChoose(null));

  const countdown = el('p', 'subtitle');
  if (request.seconds !== null) startCountdown(countdown, request.seconds);

  const parts: HTMLElement[] = [
    whoIs(request.character),
    el('h1', undefined, request.source === 'gift_box' ? 'Gift Box' : 'Bonus item'),
    el(
      'p',
      'subtitle',
      request.source === 'gift_box'
        ? 'You opened a Gift Box! Choose an item to add to your stash, or take nothing.'
        : request.left > 1
          ? `Choose an item to add to your stash (${request.left} picks left), or take nothing.`
          : 'Choose an item to add to your stash, or take nothing.',
    ),
  ];
  if (request.seconds !== null) parts.push(countdown);
  parts.push(request.items.length > 0 ? list : el('p', undefined, 'This map has no items.'), skip);
  const screen = panel(...parts);
  screen.classList.add('modal', 'picking');
  return screen;
}

/** The window of somebody who is not choosing: who the game waits for. */
export function pickingWaitScreen(title: string, text: string, seconds: number | null, leave?: () => void): HTMLElement {
  const countdown = el('p', 'subtitle');
  if (seconds !== null) startCountdown(countdown, seconds);
  const parts: HTMLElement[] = [el('h1', undefined, title), el('p', 'subtitle', text)];
  if (seconds !== null) parts.push(countdown);
  if (leave) {
    const button = el('button', 'back', 'Leave game');
    button.type = 'button';
    button.addEventListener('click', leave);
    parts.push(button);
  }
  const screen = panel(...parts);
  screen.classList.add('modal');
  return screen;
}
