import { MapValidationError, playersFromSeats, type MapDef } from '../rules/index.js';
import './style.css';
import { GameController } from './controller.js';
import { preloadEmblems } from './faceTexture.js';
import { preloadFigures } from './figures.js';
import { getHotkeys, saveHotkeys } from './hotkeys.js';
import { loadMaps } from './maps.js';
import { themeFromLocation } from './theme/index.js';
import {
  fullStashScreen,
  itemPickerScreen,
  mapErrorScreen,
  hotkeysScreen,
  menuScreen,
  resultScreen,
  setupScreen,
  settingsScreen,
  type GameSetup,
} from './screens.js';

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app element');

const boardContainer = document.createElement('div');
boardContainer.className = 'board';
const hudContainer = document.createElement('div');
hudContainer.className = 'hud-container';
const overlay = document.createElement('div');
overlay.className = 'overlay';
app.append(boardContainer, hudContainer, overlay);

let maps: MapDef[];
try {
  maps = loadMaps();
} catch (error) {
  const issues = error instanceof MapValidationError ? error.issues : [String(error)];
  overlay.replaceChildren(mapErrorScreen(issues));
  throw error;
}

/** What the player picked in the New Game window last time (it is the starting point next time). */
let setup: GameSetup = {
  seats: { Lila: 'human', Luna: 'ai', May: 'empty', Jake: 'empty', Alex: 'empty', Zoro: 'empty' },
  mapId: maps[0]?.id ?? '',
};
preloadFigures();
// The look of the board. It is the wooden theme unless the page address says otherwise (?theme=classic).
const theme = themeFromLocation(window.location.search);
void preloadEmblems(theme);

let current: GameController | null = null;

function showMenu(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(menuScreen(showSetup, showSettings));
}

/** The Settings menu (opened from the start menu). */
function showSettings(): void {
  overlay.replaceChildren(settingsScreen(showHotkeys, showMenu));
}

/** The Hotkeys menu (opened from Settings). */
function showHotkeys(): void {
  overlay.replaceChildren(hotkeysScreen(getHotkeys(), saveHotkeys, showSettings));
}

/** The New Game window, a pop-up over the start menu. */
function showSetup(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(
    menuScreen(showSetup, showSettings),
    setupScreen(
      setup,
      maps,
      (picked) => {
        setup = picked;
        startGame();
      },
      showMenu,
    ),
  );
}

function startGame(): void {
  current?.stop();
  overlay.replaceChildren();
  const map = maps.find((m) => m.id === setup.mapId) ?? maps[0];
  if (!map) return;
  const game = new GameController(boardContainer, hudContainer, map, playersFromSeats(setup.seats), {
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
  }, undefined, theme);
  current = game;
  void game.run();
}

showMenu();
