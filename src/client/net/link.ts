import type { Action, Character, GameState } from '../../rules/index.js';
import type { Batch } from '../../protocol/index.js';

/**
 * How the game screen talks to whoever runs the game: a game on this computer (`localLink`) or the game
 * server (`remoteLink`). The screen never plays the rules itself: it sends what the player wants to do
 * (`send`), and shows what comes back (`onBatch`).
 */
export interface GameLink {
  /** The game when the screen started (a game that is already running is joined at its current state). */
  readonly initial: GameState;
  /** The number of the last step already contained in `initial`. */
  readonly initialSeq: number;
  /** The characters this screen plays. Several humans on one screen (hot-seat) give several; a watcher has none. */
  readonly controls: ReadonlySet<Character>;
  /** The developer shortcuts work (adding an item to the current player). */
  readonly dev: boolean;
  /** Seconds a person has for each bonus item (an online game), or null when there is no time limit. */
  readonly bonusSeconds: number | null;
  /** Asks for something. The answer is a batch, or an error (`onError`). */
  send(action: Action): void;
  /** Says this screen has shown everything up to step `seq`: the computer may play on. */
  ack(seq: number): void;
  /** Listens for steps of the game. Returns a function that stops listening. */
  onBatch(listener: (batch: Batch) => void): () => void;
  /** Listens for actions the host refused. Returns a function that stops listening. */
  onError(listener: (message: string) => void): () => void;
  /** Stops the game on this side (for a game on this computer, the game ends; online, the player just stops watching). */
  close(): void;
}
