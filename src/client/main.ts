import starterMapText from '../../maps/starter-42.yaml?raw';
import { MapValidationError, parseMap, playersFromSeats, type MapDef, type Seats } from '../rules/index.js';
import './style.css';
import { GameController } from './controller.js';
import { preloadFigures } from './figures.js';
import { fullStashScreen, itemPickerScreen, mapErrorScreen, menuScreen, resultScreen, setupScreen } from './screens.js';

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

let seats: Seats = { Lila: 'human', Luna: 'ai', May: 'empty', Jake: 'empty', Alex: 'empty', Zoro: 'empty' };
preloadFigures();

let current: GameController | null = null;

function showMenu(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(menuScreen(showSetup));
}

function showSetup(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(
    setupScreen(
      seats,
      (picked) => {
        seats = picked;
        startGame();
      },
      showMenu,
    ),
  );
}

function startGame(): void {
  current?.stop();
  overlay.replaceChildren();
  const game = new GameController(boardContainer, hudContainer, map, playersFromSeats(seats), {
    onGameOver(ranking) {
      overlay.replaceChildren(resultScreen(ranking, startGame, showSetup, showMenu));
    },
    chooseForFullStash(character, item, stash) {
      return new Promise((resolve) => {
        overlay.replaceChildren(
          fullStashScreen(character, item, stash, (choice) => {
            overlay.replaceChildren();
            resolve(choice);
          }),
        );
      });
    },
    chooseDevItem(items) {
      return new Promise((resolve) => {
        overlay.replaceChildren(
          itemPickerScreen(items, (choice) => {
            overlay.replaceChildren();
            resolve(choice);
          }),
        );
      });
    },
  });
  current = game;
  void game.run();
}

showMenu();
