import {
  ActionError,
  createGame,
  mathRng,
  playersFromSeats,
  type Action,
  type Character,
  type GameSettings,
  type ItemId,
  type MapDef,
  type Rng,
  type Seats,
} from '../../rules/index.js';
import { GameHost, type HostOptions, type Timers } from '../../host/index.js';
import type { Batch } from '../../protocol/index.js';
import type { GameLink } from './link.js';

const timers: Timers = {
  after(ms, run) {
    const handle = setTimeout(run, ms);
    return () => clearTimeout(handle);
  },
  now: () => Date.now(),
};

const VIEWER = 'this-screen';

/**
 * A game on this computer: the same `GameHost` the server uses, running in the page. Every human seat belongs
 * to this screen, so several humans can take turns at one computer. No server is needed.
 */
export function localLink(
  map: MapDef,
  seats: Seats,
  options: {
    rng?: Rng;
    dev?: boolean;
    host?: Partial<HostOptions>;
    settings?: Partial<GameSettings>;
    startItems?: Partial<Record<Character, readonly ItemId[]>>;
  } = {},
): GameLink {
  const initial = createGame(map, playersFromSeats(seats), { settings: options.settings, startItems: options.startItems });
  const controls = new Set<Character>(initial.players.filter((p) => p.kind === 'human').map((p) => p.character));
  const owners: Partial<Record<Character, string>> = {};
  for (const character of controls) owners[character] = VIEWER;

  const batchListeners = new Set<(batch: Batch) => void>();
  const errorListeners = new Set<(message: string) => void>();
  const host = new GameHost(initial, {
    rng: options.rng ?? mathRng(),
    timers,
    // People share this screen: no time limit for bonus items.
    options: { pickMs: 0, ...options.host },
    owners,
    allowDev: options.dev === true,
    broadcast: (batch) => {
      for (const listener of [...batchListeners]) listener(batch);
    },
  });
  host.addViewer(VIEWER);
  let started = false;

  return {
    initial,
    initialSeq: 0,
    controls,
    dev: options.dev === true,
    bonusSeconds: null,
    send(action: Action): void {
      try {
        host.handleAction(VIEWER, action);
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        for (const listener of [...errorListeners]) listener(error.message);
      }
    },
    ack(seq: number): void {
      host.ack(VIEWER, seq);
      // The computer waits for the first screen before it plays: start the game once the board is shown.
      if (!started) {
        started = true;
        host.start();
      }
    },
    onBatch(listener) {
      batchListeners.add(listener);
      return () => batchListeners.delete(listener);
    },
    onError(listener) {
      errorListeners.add(listener);
      return () => errorListeners.delete(listener);
    },
    close() {
      host.dispose();
      batchListeners.clear();
      errorListeners.clear();
    },
  };
}
