import { CHARACTERS, type Character, type CharacterChoice } from '../rules/index.js';
import { cssColor } from './characters.js';

export interface SetupChoice {
  readonly human: CharacterChoice;
  readonly ai: CharacterChoice;
}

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

/** Game setup: pick your character and the AI's character (or random for either). */
export function setupScreen(initial: SetupChoice, onStart: (choice: SetupChoice) => void): HTMLElement {
  let human: CharacterChoice = initial.human;
  let ai: CharacterChoice = initial.ai;

  const humanGroup = el('div', 'chips');
  const aiGroup = el('div', 'chips');
  const start = el('button', 'primary', 'Start game');
  start.addEventListener('click', () => onStart({ human, ai }));

  const chip = (
    group: HTMLElement,
    choice: CharacterChoice,
    selected: boolean,
    disabled: boolean,
    pick: () => void,
  ): void => {
    const button = el('button', 'chip', choice === 'random' ? 'Random' : choice);
    button.type = 'button';
    button.classList.toggle('selected', selected);
    button.disabled = disabled;
    if (choice !== 'random') {
      const dot = el('span', 'dot');
      dot.style.background = cssColor(choice);
      button.prepend(dot);
    }
    button.addEventListener('click', pick);
    group.append(button);
  };

  const render = (): void => {
    humanGroup.replaceChildren();
    aiGroup.replaceChildren();
    const choices: CharacterChoice[] = ['random', ...CHARACTERS];
    for (const choice of choices) {
      chip(humanGroup, choice, human === choice, choice !== 'random' && ai === choice, () => {
        human = choice;
        render();
      });
      chip(aiGroup, choice, ai === choice, choice !== 'random' && human === choice, () => {
        ai = choice;
        render();
      });
    }
  };
  render();

  return panel(
    el('h1', undefined, 'Snakes & Ladders'),
    el('p', 'subtitle', 'Race the AI to the last square.'),
    el('h2', undefined, 'Your character'),
    humanGroup,
    el('h2', undefined, 'AI opponent'),
    aiGroup,
    start,
  );
}

export function resultScreen(
  ranking: readonly Character[],
  human: Character,
  onPlayAgain: () => void,
  onChangeSetup: () => void,
): HTMLElement {
  const won = ranking[0] === human;
  const list = el('ol', 'ranking');
  ranking.forEach((character) => {
    const item = el('li');
    const dot = el('span', 'dot');
    dot.style.background = cssColor(character);
    item.append(dot, el('span', undefined, `${character} ${character === human ? '(You)' : '(AI)'}`));
    list.append(item);
  });

  const again = el('button', 'primary', 'Play again');
  again.addEventListener('click', onPlayAgain);
  const change = el('button', undefined, 'Change characters');
  change.addEventListener('click', onChangeSetup);
  const buttons = el('div', 'buttons');
  buttons.append(again, change);

  return panel(el('h1', undefined, won ? 'You win! 🎉' : 'The AI wins'), list, buttons);
}

/** Shown when the map file is invalid: the game refuses to start and says what is wrong. */
export function mapErrorScreen(issues: readonly string[]): HTMLElement {
  const list = el('ul', 'issues');
  for (const issue of issues) list.append(el('li', undefined, issue));
  return panel(
    el('h1', undefined, 'The map file is invalid'),
    el('p', undefined, 'Fix maps/starter-42.yaml and reload the page:'),
    list,
  );
}
