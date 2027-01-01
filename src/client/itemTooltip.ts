import type { ItemId } from '../rules/index.js';
import { ITEM_INFO, itemImageUrl } from './itemArt.js';

let tip: HTMLElement | null = null;
let picture: HTMLImageElement;
let title: HTMLElement;
let text: HTMLElement;

function ensureTip(): HTMLElement {
  if (tip) return tip;
  tip = document.createElement('div');
  tip.className = 'item-tip';
  tip.setAttribute('role', 'tooltip');
  picture = document.createElement('img');
  picture.alt = '';
  title = document.createElement('strong');
  text = document.createElement('p');
  const body = document.createElement('div');
  body.append(title, text);
  tip.append(picture, body);
  document.body.append(tip);
  return tip;
}

export function hideItemTooltip(): void {
  if (tip) tip.style.display = 'none';
}

/** Shows the pop-up for `item` next to `target`, with an optional extra line (for example "Tap again to use it."). */
export function showItemTooltip(target: HTMLElement, item: ItemId, note?: string): void {
  const box = ensureTip();
  const info = ITEM_INFO[item];
  picture.src = itemImageUrl(item, 'large');
  title.textContent = info.name;
  text.textContent = note ? `${info.description} ${note}` : info.description;
  box.style.display = 'flex';

  // Below the item, centered on it, and kept inside the window.
  const rect = target.getBoundingClientRect();
  const width = box.offsetWidth;
  const height = box.offsetHeight;
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
  const below = rect.bottom + 8;
  const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 8) : below;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

/** Shows the item's name and description in a pop-up while the mouse is over `target` (or it has focus). */
export function attachItemTooltip(target: HTMLElement, item: () => ItemId | null): void {
  const enter = (): void => {
    const id = item();
    if (id) showItemTooltip(target, id);
  };
  target.addEventListener('mouseenter', enter);
  target.addEventListener('focus', enter);
  target.addEventListener('mouseleave', hideItemTooltip);
  target.addEventListener('blur', hideItemTooltip);
}
