import starterMapText from '../../maps/starter-42.yaml?raw';
import { MapValidationError, parseMap, type MapDef } from '../rules/index.js';
import './style.css';
import { GameController } from './controller.js';
import { mapErrorScreen, resultScreen, setupScreen, type SetupChoice } from './screens.js';

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app element');

const boardContainer = document.createElement('div');
boardContainer.className = 'board';
const hudContainer = document.createElement('div');
hudContainer.className = 'hud-container';
const overlay = document.createElement('div');
overlay.className = 'overlay';
app.append(boardContainer, hudContainer, overlay);

let map: MapDef;
try {
  map = parseMap(starterMapText);
} catch (error) {
  const issues = error instanceof MapValidationError ? error.issues : [String(error)];
  overlay.replaceChildren(mapErrorScreen(issues));
  throw error;
}

let choice: SetupChoice = { human: 'random', ai: 'random' };
let current: GameController | null = null;

function showSetup(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(
    setupScreen(choice, (picked) => {
      choice = picked;
      startGame();
    }),
  );
}

function startGame(): void {
  current?.stop();
  overlay.replaceChildren();
  const game = new GameController(boardContainer, hudContainer, map, choice, {
    onGameOver(ranking, human) {
      overlay.replaceChildren(resultScreen(ranking, human, startGame, showSetup));
    },
  });
  current = game;
  void game.run();
}

showSetup();
