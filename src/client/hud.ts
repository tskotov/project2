import { actionForKey, getHotkeys } from './hotkeys.js';
import { STASH_SIZE, type Character, type PlayerState } from '../rules/index.js';
import { cssColor } from './characters.js';
import { itemImageUrl } from './itemArt.js';
import { attachItemTooltip, hideItemTooltip } from './itemTooltip.js';

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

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

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The side panel: players, dice, roll button and the message log. */
export class Hud {
  readonly root = el('aside', 'hud');
  private readonly playerList = el('ul', 'players');
  private readonly die = el('div', 'die');
  private readonly rollButton = el('button', 'roll', 'Roll the dice');
  private readonly hint = el('p', 'hint');
  private readonly logList = el('ul', 'log');
  private readonly rows = new Map<Character, HTMLElement>();
  /** While true (a dialog is open), the roll button and keys do nothing. */
  blocked = false;

  /**
   * `soleHuman` is the character of the only human player, who is then addressed
   * as "You". With several humans on one screen it is null and players are named.
   */
  constructor(private readonly soleHuman: Character | null) {
    const title = el('h1', undefined, 'Snakes & Ladders');
    const diceBox = el('div', 'dice-box');
    diceBox.append(this.die, this.rollButton);
    this.root.append(title, this.playerList, diceBox, this.hint, this.logList);
    this.showFace(1, 6);
    this.rollButton.disabled = true;
  }

  /** Refreshes the player list: positions, places, and whose turn it is. */
  update(players: readonly PlayerState[], current: PlayerState | null): void {
    hideItemTooltip();
    this.playerList.replaceChildren();
    this.rows.clear();
    for (const player of players) {
      const row = el('li', 'player');
      if (current && player.character === current.character) row.classList.add('current');
      const dot = el('span', 'dot');
      dot.style.background = cssColor(player.character);
      const who = player.kind === 'ai' ? 'AI' : player.character === this.soleHuman ? 'You' : 'Human';
      const name = el('span', 'name', `${player.character} (${who})`);
      const status =
        player.place !== null
          ? `#${player.place}`
          : player.position === 0
            ? 'at start'
            : `square ${player.position}`;
      row.append(dot, name, this.itemIcons(player), el('span', 'status', status));
      this.playerList.append(row);
      this.rows.set(player.character, row);
    }
  }

  /** The small icons of a player's items (3 slots, empty ones are outlines), shown in the player list. */
  private itemIcons(player: PlayerState): HTMLElement {
    const box = el('span', 'mini-items');
    for (let slot = 0; slot < STASH_SIZE; slot++) {
      const item = player.items[slot] ?? null;
      const icon = el('span', item ? 'mini-slot' : 'mini-slot empty');
      if (item) {
        const img = el('img');
        img.src = itemImageUrl(item, 'small');
        img.alt = '';
        img.draggable = false;
        icon.append(img);
        icon.tabIndex = 0;
        attachItemTooltip(icon, () => item);
      }
      box.append(icon);
    }
    return box;
  }

  /**
   * Enables the roll button (also the roll hotkey, Space by default, and Enter). `onRoll` is called once; the returned function
   * switches the button off again (for example when the player uses an item instead).
   */
  enableRoll(hint: string, onRoll: () => void): () => void {
    this.hint.textContent = hint;
    this.rollButton.disabled = false;
    this.rollButton.focus();
    const stop = (): void => {
      this.rollButton.removeEventListener('click', roll);
      window.removeEventListener('keydown', onKey);
      this.rollButton.disabled = true;
      this.hint.textContent = '';
    };
    const roll = (): void => {
      if (this.blocked) return;
      stop();
      onRoll();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // The roll key from the Hotkeys menu (Space by default); Enter always works too.
      if (actionForKey(getHotkeys(), event.key) === 'roll' || event.key === 'Enter') {
        event.preventDefault();
        roll();
      }
    };
    this.rollButton.addEventListener('click', roll);
    window.addEventListener('keydown', onKey);
    return stop;
  }

  setWaiting(character: Character): void {
    this.hint.textContent = `${character} is playing…`;
  }

  clearHint(): void {
    this.hint.textContent = '';
  }

  /** Shows a short rolling animation, then the final face. */
  async showRoll(value: number, sides = 6): Promise<void> {
    this.die.classList.add('rolling');
    for (let i = 0; i < 6; i++) {
      this.showFace(1 + Math.floor(Math.random() * sides), sides);
      await sleep(90);
    }
    this.die.classList.remove('rolling');
    this.showFace(value, sides);
    await sleep(250);
  }

  log(message: string, highlight = false): void {
    const item = el('li', highlight ? 'highlight' : undefined, message);
    this.logList.prepend(item);
    while (this.logList.children.length > 40) this.logList.lastElementChild?.remove();
  }

  /** A six-sided die shows pips. Other dice show the number, with the kind of die in the corner. */
  private showFace(value: number, sides: number): void {
    this.die.replaceChildren();
    this.die.classList.toggle('numeric', sides !== 6);
    this.die.dataset.sides = String(sides);
    if (sides === 6) {
      const pips = PIPS[value] ?? [];
      for (let cell = 0; cell < 9; cell++) {
        this.die.append(el('span', pips.includes(cell) ? 'pip' : 'pip empty'));
      }
    } else {
      this.die.append(el('span', 'die-number', String(value)));
    }
    this.die.setAttribute('aria-label', `D${sides} shows ${value}`);
  }
}
