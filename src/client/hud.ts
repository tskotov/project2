import type { Character, PlayerState } from '../rules/index.js';
import { cssColor } from './characters.js';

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

  /**
   * `soleHuman` is the character of the only human player, who is then addressed
   * as "You". With several humans on one screen it is null and players are named.
   */
  constructor(private readonly soleHuman: Character | null) {
    const title = el('h1', undefined, 'Snakes & Ladders');
    const diceBox = el('div', 'dice-box');
    diceBox.append(this.die, this.rollButton);
    this.root.append(title, this.playerList, diceBox, this.hint, this.logList);
    this.showFace(1);
    this.rollButton.disabled = true;
  }

  /** Refreshes the player list: positions, places, and whose turn it is. */
  update(players: readonly PlayerState[], current: PlayerState | null): void {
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
      row.append(dot, name, el('span', 'status', status));
      this.playerList.append(row);
      this.rows.set(player.character, row);
    }
  }

  /** Enables the roll button and resolves when the player rolls (button, Space or Enter). */
  waitForRoll(character: Character): Promise<void> {
    this.hint.textContent =
      character === this.soleHuman
        ? 'Your turn! Click the dice or press Space.'
        : `${character}, it's your turn! Click the dice or press Space.`;
    this.rollButton.disabled = false;
    this.rollButton.focus();
    return new Promise((resolve) => {
      const done = (): void => {
        this.rollButton.removeEventListener('click', done);
        window.removeEventListener('keydown', onKey);
        this.rollButton.disabled = true;
        this.hint.textContent = '';
        resolve();
      };
      const onKey = (event: KeyboardEvent): void => {
        if (event.code === 'Space' || event.code === 'Enter') {
          event.preventDefault();
          done();
        }
      };
      this.rollButton.addEventListener('click', done);
      window.addEventListener('keydown', onKey);
    });
  }

  setWaiting(character: Character): void {
    this.hint.textContent = `${character} is playing…`;
  }

  clearHint(): void {
    this.hint.textContent = '';
  }

  /** Shows a short rolling animation, then the final face. */
  async showRoll(value: number): Promise<void> {
    this.die.classList.add('rolling');
    for (let i = 0; i < 6; i++) {
      this.showFace(1 + Math.floor(Math.random() * 6));
      await sleep(90);
    }
    this.die.classList.remove('rolling');
    this.showFace(value);
    await sleep(250);
  }

  log(message: string, highlight = false): void {
    const item = el('li', highlight ? 'highlight' : undefined, message);
    this.logList.prepend(item);
    while (this.logList.children.length > 40) this.logList.lastElementChild?.remove();
  }

  private showFace(value: number): void {
    this.die.replaceChildren();
    const pips = PIPS[value] ?? [];
    for (let cell = 0; cell < 9; cell++) {
      this.die.append(el('span', pips.includes(cell) ? 'pip' : 'pip empty'));
    }
    this.die.setAttribute('aria-label', `Dice shows ${value}`);
  }
}
