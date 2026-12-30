import type { SquareDescription } from './squareInfo.js';

/** The description of the square under the mouse, in the top left corner of the board. */
export class SquareTip {
  readonly root = document.createElement('div');
  private readonly name = document.createElement('strong');
  private readonly where = document.createElement('span');
  private readonly text = document.createElement('p');

  constructor() {
    this.root.className = 'square-tip';
    this.root.hidden = true;
    this.where.className = 'square-where';
    const head = document.createElement('div');
    head.className = 'square-head';
    head.append(this.name, this.where);
    this.root.append(head, this.text);
  }

  /** Shows the square (0 = the start), or hides the tip when `info` is null. */
  show(square: number, info: SquareDescription | null): void {
    this.root.hidden = info === null;
    if (!info) return;
    this.name.textContent = info.name;
    this.where.textContent = square === 0 ? '' : `Square ${square}`;
    this.text.textContent = info.text;
  }
}
