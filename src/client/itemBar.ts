import { STASH_SIZE, type ItemId, type PlayerState } from '../rules/index.js';
import { cssColor } from './characters.js';
import { itemImageUrl } from './itemArt.js';
import { isTouchScreen } from './boardTouch.js';
import { attachItemTooltip, hideItemTooltip, showItemTooltip } from './itemTooltip.js';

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
  private readonly keyBadges: HTMLElement[] = [];
  /** On a touch screen the first tap on an item shows what it does; the slot that was tapped once. */
  private armed: number | null = null;

  constructor() {
    this.root.className = 'item-bar';
    this.caption.className = 'item-caption';
    const row = document.createElement('div');
    row.className = 'item-slots';
    for (let slot = 0; slot < STASH_SIZE; slot++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'item-slot';
      // The hotkey of the slot, in the corner (it follows the Hotkeys menu, see `setKeyLabels`).
      const number = document.createElement('span');
      number.className = 'slot-number';
      number.textContent = String(slot + 1);
      this.keyBadges.push(number);
      button.append(number);
      button.addEventListener('click', () => {
        const item = this.player?.items[slot] ?? null;
        // A finger has no hover to read the description, and a tap must not use an item by accident:
        // the first tap shows what it does, a second tap on the same item uses it.
        if (isTouchScreen() && item && this.armed !== slot) {
          this.arm(slot, button, item);
          return;
        }
        this.disarm();
        if (this.usable.has(slot)) this.onUse?.(slot);
      });
      attachItemTooltip(button, () => this.player?.items[slot] ?? null);
      this.slots.push(button);
      row.append(button);
    }
    this.root.append(this.caption, row);
    // A tap anywhere else closes the description again.
    const away = (event: PointerEvent): void => {
      if (!this.root.isConnected && this.armed === null) {
        // This bar is gone (the game ended): stop listening.
        document.removeEventListener('pointerdown', away);
        return;
      }
      if (this.armed !== null && !this.root.contains(event.target as Node)) this.disarm();
    };
    document.addEventListener('pointerdown', away);
  }

  private arm(slot: number, button: HTMLElement, item: ItemId): void {
    this.armed = slot;
    this.slots.forEach((b, i) => b.classList.toggle('armed', i === slot));
    showItemTooltip(button, item, this.usable.has(slot) ? 'Tap it again to use it.' : 'It cannot be used right now.');
  }

  private disarm(): void {
    this.armed = null;
    this.slots.forEach((b) => b.classList.remove('armed'));
    hideItemTooltip();
  }

  /** Shows the hotkeys of the three slots (for example "1", "2", "Q") in the corner of each slot. */
  setKeyLabels(labels: readonly string[]): void {
    this.keyBadges.forEach((badge, slot) => {
      badge.textContent = labels[slot] ?? String(slot + 1);
    });
  }

  /** Shows the player's items. `usable` lists the slots that can be clicked right now. */
  show(player: PlayerState | null, usable: ReadonlySet<number>): void {
    this.disarm();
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
