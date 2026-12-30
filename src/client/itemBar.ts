import { STASH_SIZE, type PlayerState } from '../rules/index.js';
import { cssColor } from './characters.js';
import { itemImageUrl } from './itemArt.js';
import { attachItemTooltip, hideItemTooltip } from './itemTooltip.js';

/**
 * The items of the player whose turn it is: three flat squares at the top of the board, in the
 * middle. A human player can click an item to use it (when the rules allow it).
 */
export class ItemBar {
  readonly root = document.createElement('div');
  private readonly caption = document.createElement('div');
  private readonly slots: HTMLButtonElement[] = [];
  private player: PlayerState | null = null;
  private usable: ReadonlySet<number> = new Set();
  private onUse: ((slot: number) => void) | null = null;

  constructor() {
    this.root.className = 'item-bar';
    this.caption.className = 'item-caption';
    const row = document.createElement('div');
    row.className = 'item-slots';
    for (let slot = 0; slot < STASH_SIZE; slot++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'item-slot';
      const number = document.createElement('span');
      number.className = 'slot-number';
      number.textContent = String(slot + 1);
      button.append(number);
      button.addEventListener('click', () => {
        if (this.usable.has(slot)) this.onUse?.(slot);
      });
      attachItemTooltip(button, () => this.player?.items[slot] ?? null);
      this.slots.push(button);
      row.append(button);
    }
    this.root.append(this.caption, row);
  }

  /** Shows the player's items. `usable` lists the slots that can be clicked right now. */
  show(player: PlayerState | null, usable: ReadonlySet<number>): void {
    hideItemTooltip();
    this.player = player;
    this.usable = usable;
    this.root.hidden = player === null;
    if (!player) return;

    this.caption.replaceChildren();
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = cssColor(player.character);
    this.caption.append(dot, `${player.character}'s items`);

    this.slots.forEach((button, slot) => {
      const item = player.items[slot] ?? null;
      button.querySelector('img')?.remove();
      button.classList.toggle('empty', item === null);
      button.classList.toggle('usable', usable.has(slot));
      button.setAttribute('aria-disabled', String(!usable.has(slot)));
      button.setAttribute('aria-label', item ? `Slot ${slot + 1}: ${item}` : `Slot ${slot + 1}: empty`);
      if (item) {
        const img = document.createElement('img');
        img.src = itemImageUrl(item, 'large');
        img.alt = '';
        img.draggable = false;
        button.prepend(img);
      }
    });
  }

  /** Lets the player click the usable items until the returned function is called. */
  enableUse(onUse: (slot: number) => void): () => void {
    this.onUse = onUse;
    return () => {
      if (this.onUse === onUse) this.onUse = null;
    };
  }
}
