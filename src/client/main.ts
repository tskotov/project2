import {
  CHARACTERS,
  DEFAULT_SETTINGS,
  MapValidationError,
  mathRng,
  randomItems,
  type Character,
  type ItemId,
  type MapDef,
  type PlayerSetup,
} from '../rules/index.js';
import './style.css';
import { GameController, type GameCallbacks } from './controller.js';
import { preloadEmblems } from './faceTexture.js';
import { preloadFigures } from './figures.js';
import { getHotkeys, saveHotkeys } from './hotkeys.js';
import { itemSelectScreen, bonusPickScreen } from './itemScreens.js';
import { loadMaps } from './maps.js';
import type { GameLink } from './net/link.js';
import { localLink } from './net/localLink.js';
import { OnlineFlow } from './onlineFlow.js';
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
  settings: DEFAULT_SETTINGS,
};
preloadFigures();
// The look of the board. It is the wooden theme unless the page address says otherwise (?theme=classic).
const theme = themeFromLocation(window.location.search);
void preloadEmblems(theme);

/** What is running now: a game on this computer, or the online flow. */
let current: { stop(): void } | null = null;

function showMenu(): void {
  current?.stop();
  current = null;
  hudContainer.replaceChildren();
  overlay.replaceChildren(menuScreen(showSetup, showSettings, () => startOnline(null)));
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
    menuScreen(showSetup, showSettings, () => startOnline(null)),
    setupScreen(
      setup,
      maps,
      (picked) => {
        setup = picked;
        void startGame();
      },
      showMenu,
    ),
  );
}

/** What the game screen asks of the page: dialogs for choices in the middle of a game. */
function dialogs(): Omit<GameCallbacks, 'onGameOver'> {
  return {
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
    chooseBonusItem(request, stash, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) {
          resolve(null);
          return;
        }
        let shown: HTMLElement | null = null;
        const finish = (value: { item: ItemId | null; replace?: number }): void => {
          signal.removeEventListener('abort', onAbort);
          overlay.replaceChildren();
          resolve(value);
        };
        // The host went on without the player (the time was up): take the window away.
        const onAbort = (): void => {
          if (shown && overlay.contains(shown)) overlay.replaceChildren();
          resolve(null);
        };
        signal.addEventListener('abort', onAbort);
        shown = bonusPickScreen(request, (item) => {
          if (item === null || stash.includes(null)) {
            finish({ item });
            return;
          }
          // A full stash: the player throws the new item away, or one they hold.
          shown = fullStashScreen(request.character, item, stash, (choice) =>
            finish(choice === 'drop' ? { item } : { item, replace: choice.replace }),
          );
          overlay.replaceChildren(shown);
        });
        overlay.replaceChildren(shown);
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
  };
}

/** Makes the game screen for a link (a game on this computer or on the server) and starts it. */
function makeGame(link: GameLink, onGameOver: (ranking: readonly PlayerSetup[]) => void): GameController {
  const game = new GameController(boardContainer, hudContainer, link, { ...dialogs(), onGameOver }, theme);
  game.start();
  return game;
}

/**
 * A game on this computer (no server needed): the humans share the screen. Every human chooses their starting
 * items first, one after another (the computer players get random ones), then the game starts.
 */
async function startGame(): Promise<void> {
  current?.stop();
  overlay.replaceChildren();
  const map = maps.find((m) => m.id === setup.mapId) ?? maps[0];
  if (!map) return;
  const { settings, seats } = setup;
  const rng = mathRng();

  const startItems: Partial<Record<Character, ItemId[]>> = {};
  if (settings.startingItems > 0) {
    for (const character of CHARACTERS) {
      if (seats[character] === 'ai') startItems[character] = randomItems(map, settings.startingItems, rng);
    }
    const humans = CHARACTERS.filter((c) => seats[c] === 'human');
    for (const [i, character] of humans.entries()) {
      const items = await new Promise<ItemId[] | null>((resolve) => {
        overlay.replaceChildren(
          itemSelectScreen({
            character,
            items: map.items,
            count: settings.startingItems,
            seconds: null,
            hint:
              humans.length > 1
                ? `${character}'s turn to choose. The others look away: choices stay secret until the game starts.`
                : undefined,
            doneLabel: i === humans.length - 1 ? 'Start game' : 'Next player',
            onDone: resolve,
            onBack: () => resolve(null),
          }),
        );
      });
      if (!items) {
        showSetup();
        return;
      }
      startItems[character] = items;
    }
  }

  overlay.replaceChildren();
  const link = localLink(map, seats, { dev: import.meta.env.DEV, rng, settings, startItems });
  current = makeGame(link, (ranking) => {
    overlay.replaceChildren(resultScreen(ranking, () => void startGame(), showSetup, showMenu));
  });
}

/** Playing with friends on the game server. `code` is a room to join (from the page address). */
function startOnline(code: string | null): void {
  current?.stop();
  hudContainer.replaceChildren();
  const flow = new OnlineFlow(
    { overlay, hud: hudContainer, makeGame, onExit: showMenu },
    code,
  );
  current = flow;
  void flow.start();
}

// A link like ?room=ABCD brings a friend straight into that online game.
const roomInLink = new URLSearchParams(window.location.search).get('room');
if (roomInLink) startOnline(roomInLink);
else showMenu();
