import { isTouchScreen } from './boardTouch.js';
import { actionForKey, getHotkeys } from './hotkeys.js';
import { STASH_SIZE, type Character, type PlayerState } from '../rules/index.js';
import { cssColor } from './characters.js';
import { headImageUrl } from './figures.js';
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

/** A small robot head: the mark of a computer player, on the corner of the portrait. */
const AI_BADGE_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">' +
    '<circle cx="12" cy="12" r="11.2" fill="#ffffff" stroke="#2a2233" stroke-width="1.6"/>' +
    '<path d="M12 4.2 L12 7.4" stroke="#2a2233" stroke-width="1.8" stroke-linecap="round"/>' +
    '<circle cx="12" cy="3.8" r="1.6" fill="#ff5a5f" stroke="#2a2233" stroke-width="1"/>' +
    '<rect x="5.6" y="7.6" width="12.8" height="9.8" rx="3" fill="#b9c6dc" stroke="#2a2233" stroke-width="1.6"/>' +
    '<circle cx="9.4" cy="12" r="1.7" fill="#2f80ed"/><circle cx="14.6" cy="12" r="1.7" fill="#2f80ed"/>' +
    '<path d="M9.6 15.2 L14.4 15.2" stroke="#2a2233" stroke-width="1.3" stroke-linecap="round"/>' +
    '</svg>',
)}`;

/** Small pictures for the statuses of the player list (a swirl of sand, a flame). */
const svgUrl = (body: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${body}</svg>`)}`;
const SAND_URL = svgUrl(
  '<circle cx="12" cy="12" r="11" fill="#d9b56a" stroke="#2a2233" stroke-width="1.6"/>' +
    '<path d="M12 12 C12 10 15 10 15 12 C15 15 9 15 9 11.5 C9 7.5 16 7 17 12 C18 17 11 19 7.5 16" fill="none" stroke="#7a4f1c" stroke-width="1.7" stroke-linecap="round"/>',
);
const FIRE_URL = svgUrl(
  '<circle cx="12" cy="12" r="11" fill="#ffe9c2" stroke="#2a2233" stroke-width="1.6"/>' +
    '<path d="M12 3.5 C15 8 18 10 16.5 15 C15.5 18.5 8.5 18.5 7.5 15 C6.5 11 10 9.5 12 3.5 Z" fill="#f58a2a" stroke="#2a2233" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M12 10.5 C13.8 12.5 14.4 14 13.6 15.6 C13 16.8 11 16.8 10.4 15.6 C9.6 14 11 12.5 12 10.5 Z" fill="#ffd45a"/>',
);

const CHARM_URL = svgUrl(
  '<circle cx="12" cy="12" r="11" fill="#fff3c2" stroke="#2a2233" stroke-width="1.6"/>' +
    '<path d="M6.5 14.5 L17.5 14.5 L16.4 20 L7.6 20 Z" fill="#c78443" stroke="#2a2233" stroke-width="1.3" stroke-linejoin="round"/>' +
    '<path d="M12 14.6 C7.6 13 16 11 12 8.4 C10 7 12 5 13 4.4" fill="none" stroke="#2a2233" stroke-width="4.2" stroke-linecap="round"/>' +
    '<path d="M12 14.6 C7.6 13 16 11 12 8.4 C10 7 12 5 13 4.4" fill="none" stroke="#3ca35a" stroke-width="2.4" stroke-linecap="round"/>',
);
const MUD_URL = svgUrl(
  '<circle cx="12" cy="12" r="11" fill="#f1e0c8" stroke="#2a2233" stroke-width="1.6"/>' +
    '<path d="M4.4 15.4 C3.6 12.4 7 11.2 9.4 12 C11 10.4 15 10.8 16 12.8 C19.2 12.6 20 15.8 18.2 17.4 C16.2 19.2 11.6 19.2 8.8 18.6 C6.2 18.4 4.8 17 4.4 15.4 Z" fill="#7a4f2b" stroke="#2a2233" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<circle cx="13.6" cy="15.6" r="1.4" fill="#b98449"/>',
);

/** A status shown next to a player's name (some come from the square they stand on, some from items). */
export type Status = 'stuck' | 'campfire' | 'charmed' | 'muddy';

const STATUS_INFO: Readonly<Record<Status, { readonly url: string; readonly title: string }>> = {
  stuck: { url: SAND_URL, title: 'Stuck in quicksand: needs a roll of 4 or more to get out' },
  campfire: { url: FIRE_URL, title: "At the campfire: other players' items cannot target this player" },
  charmed: { url: CHARM_URL, title: 'Snake Charm: the next snake this player lands on does nothing' },
  muddy: { url: MUD_URL, title: 'Muddy: rolls a D3 on their next turn' },
};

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

  constructor() {
    const title = el('h1', undefined, 'Snakes & Ladders');
    const diceBox = el('div', 'dice-box');
    diceBox.append(this.die, this.rollButton);
    this.root.append(title, this.playerList, diceBox, this.hint, this.logList);
    this.showFace(1, 6);
    this.rollButton.disabled = true;
  }

  /**
   * Refreshes the player list. One line per player: the head of the character (with a small robot badge
   * if the computer plays it), the name, buffs and debuffs (an Energy Shield, for now), and the three
   * items. A player who has finished also shows their place. Where a player stands is on the board.
   */
  update(
    players: readonly PlayerState[],
    current: PlayerState | null,
    statusesOf: (player: PlayerState) => readonly Status[] = () => [],
  ): void {
    hideItemTooltip();
    this.playerList.replaceChildren();
    this.rows.clear();
    for (const player of players) {
      const row = el('li', 'player');
      if (current && player.character === current.character) row.classList.add('current');
      row.title = `${player.character}: ${player.kind === 'ai' ? 'computer player' : 'human player'}`;

      const portrait = el('span', 'portrait');
      const head = el('img', 'head');
      head.src = headImageUrl(player.character);
      head.alt = '';
      head.draggable = false;
      head.style.borderColor = cssColor(player.character);
      portrait.append(head);
      if (player.kind === 'ai') {
        const badge = el('img', 'ai-badge');
        badge.src = AI_BADGE_URL;
        badge.alt = 'Computer player';
        badge.draggable = false;
        portrait.append(badge);
      }

      const statuses = el('span', 'statuses');
      if (player.shielded) statuses.append(this.shieldBadge());
      if (player.place === null) for (const status of statusesOf(player)) statuses.append(this.statusBadge(status));

      row.append(portrait, el('span', 'name', player.character), statuses, this.itemIcons(player));
      if (player.place !== null) row.append(el('span', 'place', `#${player.place}`));
      this.playerList.append(row);
      this.rows.set(player.character, row);
    }
  }

  /** A small shield next to the name of a player who is under an Energy Shield. */
  private shieldBadge(): HTMLElement {
    const badge = el('span', 'shield-badge');
    badge.title = 'Energy Shield: no items can target this player until their next turn';
    const img = el('img');
    img.src = itemImageUrl('energy_shield', 'small');
    img.alt = 'Energy Shield';
    img.draggable = false;
    badge.append(img);
    return badge;
  }

  /** A small picture next to the name of a player: stuck in Quicksand, at a Campfire, charmed or muddy. */
  private statusBadge(status: Status): HTMLElement {
    const info = STATUS_INFO[status];
    const badge = el('span', `shield-badge status-${status}`);
    badge.title = info.title;
    const img = el('img');
    img.src = info.url;
    img.alt = info.title;
    img.draggable = false;
    badge.append(img);
    return badge;
  }

  /**
   * Lets the player choose one of `eligible` by clicking their row in the list (for an item that targets a player).
   * Those rows are highlighted and the others dimmed. On a touch screen the first tap selects a row and a second tap
   * on the same row confirms. `onPick` is called once; the returned function ends the choice (and is called when
   * `signal` aborts).
   */
  startPlayerPick(eligible: readonly Character[], touch: boolean, onPick: (character: Character) => void, signal: AbortSignal): void {
    let selected: Character | null = null;
    const cleanups: (() => void)[] = [];
    const end = (): void => {
      for (const undo of cleanups.splice(0)) undo();
      this.playerList.classList.remove('picking-player');
    };
    this.playerList.classList.add('picking-player');
    for (const [character, row] of this.rows) {
      if (!eligible.includes(character)) {
        row.classList.add('not-targetable');
        cleanups.push(() => row.classList.remove('not-targetable'));
        continue;
      }
      row.classList.add('targetable');
      row.tabIndex = 0;
      const choose = (): void => {
        if (touch && selected !== character) {
          for (const other of this.rows.values()) other.classList.remove('selected');
          selected = character;
          row.classList.add('selected');
          return;
        }
        end();
        onPick(character);
      };
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          choose();
        }
      };
      row.addEventListener('click', choose);
      row.addEventListener('keydown', onKey);
      cleanups.push(() => {
        row.classList.remove('targetable', 'selected');
        row.removeAttribute('tabindex');
        row.removeEventListener('click', choose);
        row.removeEventListener('keydown', onKey);
      });
    }
    signal.addEventListener('abort', end, { once: true });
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

  /** Shows who the game is waiting for (a computer player "is playing", a person at another screen is waited for). */
  /** A bonus item is being chosen by somebody else. */
  setChoosing(character: Character): void {
    this.hint.textContent = `${character} is choosing an item…`;
  }

  setWaiting(character: Character, person = false): void {
    this.hint.textContent = person ? `Waiting for ${character}…` : `${character} is playing…`;
  }

  clearHint(): void {
    this.hint.textContent = '';
  }

  /** Shows a short rolling animation, then the final face. */
  async showRoll(value: number, sides = 6): Promise<void> {
    await this.tumble(this.die, value, sides);
    await sleep(250);
  }

  /** Tumbles a die for a moment, then shows `value`. */
  private async tumble(target: HTMLElement, value: number, sides: number): Promise<void> {
    target.classList.add('rolling');
    for (let i = 0; i < 6; i++) {
      this.renderFace(target, 1 + Math.floor(Math.random() * sides), sides);
      await sleep(90);
    }
    target.classList.remove('rolling');
    this.renderFace(target, value, sides);
  }

  /** The two dice of a Double Roll, while they are on the screen. */
  private pair: { readonly box: HTMLElement; readonly dice: HTMLButtonElement[]; readonly values: readonly number[]; readonly sides: number } | null = null;
  /** The die the player clicked, until the roll that was kept comes back from the game. */
  private pickedIndex: number | null = null;

  /**
   * A Double Roll: two dice tumble side by side (everybody who watches sees them). They stay until the
   * roll that is kept arrives (`finishDoubleRoll`). `animate: false` puts them there at once (a screen that
   * joins a game while the player is choosing).
   */
  async showDoubleRoll(values: readonly number[], sides: number, animate = true): Promise<void> {
    this.removePair();
    const box = el('div', 'dice-pair');
    const dice = values.map((_, i) => {
      const die = el('button', 'die choice');
      die.type = 'button';
      die.disabled = true;
      die.setAttribute('aria-label', `Roll ${i + 1}`);
      return die;
    });
    box.append(...dice);
    this.die.hidden = true;
    this.die.before(box);
    this.pair = { box, dice, values, sides };
    this.pickedIndex = null;
    if (animate) {
      this.hint.textContent = 'Double Roll!';
      await Promise.all(dice.map((die, i) => this.tumble(die, values[i] ?? 1, sides)));
      await sleep(200);
    } else {
      dice.forEach((die, i) => this.renderFace(die, values[i] ?? 1, sides));
    }
  }

  /**
   * The player whose turn it is chooses which roll to keep, by clicking a die (or pressing 1 or 2). Resolves
   * with the index of the chosen roll (0 or 1), or -1 if the choice is abandoned (`abandonChoice`).
   */
  async pickRoll(values: readonly number[], sides: number): Promise<number> {
    if (!this.pair) await this.showDoubleRoll(values, sides, false);
    const pair = this.pair;
    if (!pair) return -1;
    this.hint.textContent = isTouchScreen() ? 'Keep which roll? Tap a die.' : 'Keep which roll? Click a die (or press 1 or 2).';
    return new Promise<number>((resolve) => {
      const done = (choice: number): void => {
        window.removeEventListener('keydown', onKey);
        this.abortChoice = null;
        if (choice >= 0) {
          this.pickedIndex = choice;
          pair.dice.forEach((die, i) => {
            die.disabled = true;
            die.classList.toggle('kept', i === choice);
          });
        }
        this.hint.textContent = '';
        resolve(choice);
      };
      const onKey = (event: KeyboardEvent): void => {
        if (event.ctrlKey || event.metaKey || event.altKey || this.blocked) return;
        const choice = event.key === '1' ? 0 : event.key === '2' ? 1 : -1;
        if (choice < 0 || choice >= pair.dice.length) return;
        event.preventDefault();
        done(choice);
      };
      pair.dice.forEach((die, i) => {
        die.disabled = false;
        die.addEventListener('click', () => {
          if (!this.blocked) done(i);
        });
      });
      window.addEventListener('keydown', onKey);
      pair.dice[0]?.focus();
      this.abortChoice = () => done(-1);
    });
  }

  /** The roll that was kept is known: mark it, drop the other die, and show the kept roll as the die of the turn. */
  async finishDoubleRoll(value: number, from: readonly number[], sides: number, instant = false): Promise<void> {
    const pair = this.pair;
    if (pair && !instant) {
      const index = this.pickedIndex ?? Math.max(0, from.indexOf(value));
      pair.dice.forEach((die, i) => {
        die.disabled = true;
        die.classList.add(i === index ? 'kept' : 'dropped');
      });
      await sleep(600);
    }
    this.removePair();
    this.renderFace(this.die, value, sides);
  }

  private removePair(): void {
    this.pair?.box.remove();
    this.pair = null;
    this.pickedIndex = null;
    this.die.hidden = false;
  }

  /** Leaves a Double Roll choice that is waiting (the game is abandoned, or something else happened first). */
  private abortChoice: (() => void) | null = null;

  abandonChoice(): void {
    this.abortChoice?.();
  }

  log(message: string, highlight = false): void {
    const item = el('li', highlight ? 'highlight' : undefined, message);
    this.logList.prepend(item);
    while (this.logList.children.length > 40) this.logList.lastElementChild?.remove();
  }

  private showFace(value: number, sides: number): void {
    this.renderFace(this.die, value, sides);
  }

  /** Shows a roll at once, without the tumbling. */
  setDie(value: number, sides: number): void {
    this.renderFace(this.die, value, sides);
  }

  /** A six-sided die shows pips. Other dice show the number, with the kind of die in the corner. */
  private renderFace(target: HTMLElement, value: number, sides: number): void {
    target.replaceChildren();
    target.classList.toggle('numeric', sides !== 6);
    target.dataset.sides = String(sides);
    if (sides === 6) {
      const pips = PIPS[value] ?? [];
      for (let cell = 0; cell < 9; cell++) {
        target.append(el('span', pips.includes(cell) ? 'pip' : 'pip empty'));
      }
    } else {
      target.append(el('span', 'die-number', String(value)));
    }
    target.setAttribute('aria-label', `D${sides} shows ${value}`);
  }
}
