import {
  ActionError,
  applyAction,
  autoAction,
  currentPlayer,
  toSnapshot,
  type Action,
  type Character,
  type GameState,
  type Rng,
} from '../rules/index.js';
import type { Batch } from '../protocol/index.js';

/** Runs a function later. Returns a function that cancels it. Injected, so tests can use a fake clock. */
export interface Timers {
  after(ms: number, run: () => void): () => void;
  /** The time now, in milliseconds (only differences are used). */
  now(): number;
}

export interface HostOptions {
  /** How long the computer "thinks" before it plays. */
  readonly aiThinkMs: number;
  /** The longest the game waits for the screens to finish showing a step before it goes on anyway. */
  readonly ackTimeoutMs: number;
  /** How long the game waits for a player who is away (disconnected) before the computer plays for them. */
  readonly graceMs: number;
  /**
   * How long a person has for each bonus item (`GameState.pending`) before the computer picks one at random.
   * 0 = no limit (a game where people share one screen).
   */
  readonly pickMs: number;
}

export const DEFAULT_HOST_OPTIONS: HostOptions = { aiThinkMs: 700, ackTimeoutMs: 20_000, graceMs: 30_000, pickMs: 10_000 };

export interface GameHostDeps {
  readonly rng: Rng;
  readonly timers: Timers;
  readonly options?: Partial<HostOptions>;
  /** Who plays each human character (a viewer id). A human character nobody owns (the player left) is played by the computer. */
  readonly owners: Partial<Record<Character, string>>;
  /** Sends a step of the game to everybody who watches. */
  readonly broadcast: (batch: Batch) => void;
  /** Called once when the game is over (after the last batch was broadcast). */
  readonly onOver?: () => void;
  /** Allow `dev_give_item`. */
  readonly allowDev?: boolean;
}

/**
 * Runs one game: it is the only thing that changes the game state. Screens send actions (`handleAction`),
 * the host checks that it is that player's turn, plays them with the rules, and broadcasts a `Batch`
 * (the events, and the game after them). The computer players play from here too, so that a game on this
 * computer and a game on the server behave the same.
 *
 * Pace: the host does not wait for animations to decide a human's move, but it waits for every screen
 * to say it has shown the last step (`ack`) before the computer plays on, so the game does not run ahead
 * of what people see. A screen that never answers is skipped after `ackTimeoutMs`.
 *
 * Bonus items: when a turn starts with a bonus (`state.pending`) the current player chooses with `choose_item`.
 * A person has `pickMs` for each pick (the timer starts when every screen has shown it); when the time is up,
 * or for the computer and for a player who is away, a random item is taken (`autoAction`).
 *
 * A viewer is a screen that watches (and maybe plays). A player whose screen is gone (`setPresent(id, false)`)
 * is replaced by the computer after `graceMs`, until they come back.
 *
 * It has no browser or Node code: it runs in the server, and in the browser for a game on this computer.
 */
export class GameHost {
  private state: GameState;
  private step = 0;
  private readonly options: HostOptions;
  private readonly owners: Partial<Record<Character, string>>;
  private readonly present = new Set<string>();
  private readonly acked = new Map<string, number>();
  /** Players whose screen has been away for longer than the grace time: the computer plays their turns quickly. */
  private readonly autopilot = new Set<string>();
  private cancelPending: (() => void) | null = null;
  private waitingForAcks = false;
  /** The step for which the wait for acknowledgements has run out. */
  private ackExpiredFor = -1;
  private overReported = false;
  private disposed = false;

  constructor(
    initial: GameState,
    private readonly deps: GameHostDeps,
  ) {
    this.state = initial;
    this.options = { ...DEFAULT_HOST_OPTIONS, ...deps.options };
    this.owners = { ...deps.owners };
  }

  get current(): GameState {
    return this.state;
  }

  /** The number of the last step that was broadcast (0 = the game has just started). */
  get seq(): number {
    return this.step;
  }

  /** A screen starts watching. It has to `ack` the game it was sent (`seq`) before the computer plays on. */
  addViewer(viewer: string): void {
    this.present.add(viewer);
    this.acked.set(viewer, -1);
    this.autopilot.delete(viewer);
  }

  /** Whether the viewer's screen is there. An owner who is away is replaced by the computer after the grace time. */
  setPresent(viewer: string, present: boolean): void {
    if (present) {
      this.present.add(viewer);
      this.acked.set(viewer, -1);
      this.autopilot.delete(viewer);
    } else {
      this.present.delete(viewer);
      this.acked.delete(viewer);
    }
    this.advance();
  }

  /** The player gave up their characters for good: the computer plays them from now on. */
  release(viewer: string): void {
    for (const character of Object.keys(this.owners) as Character[]) {
      if (this.owners[character] === viewer) delete this.owners[character];
    }
    this.present.delete(viewer);
    this.acked.delete(viewer);
    this.autopilot.delete(viewer);
    this.advance();
  }

  /** Lets the game run: the computer plays if it is its turn. Call after the first viewers were added and sent the game. */
  start(): void {
    this.advance();
  }

  /** The screen has shown everything up to step `seq`. */
  ack(viewer: string, seq: number): void {
    if (!this.present.has(viewer)) return;
    this.acked.set(viewer, Math.max(seq, this.acked.get(viewer) ?? -1));
    if (this.waitingForAcks) this.advance();
  }

  /** A player acts. Throws `ActionError` when it is not their turn or the rules do not allow it. */
  handleAction(viewer: string, action: Action): void {
    if (this.state.over) throw new ActionError('The game is over.');
    const player = currentPlayer(this.state);
    if (player.kind !== 'human' || this.owners[player.character] !== viewer) {
      throw new ActionError('It is not your turn.');
    }
    if (action.type === 'dev_give_item' && !this.deps.allowDev) {
      throw new ActionError('The developer shortcuts are off.');
    }
    this.play(action);
  }

  dispose(): void {
    this.disposed = true;
    this.cancelPending?.();
    this.cancelPending = null;
  }

  private play(action: Action): void {
    const { state, events } = applyAction(this.state, action, this.deps.rng);
    this.state = state;
    this.step++;
    this.deps.broadcast({ seq: this.step, events, state: toSnapshot(state) });
    if (state.over && !this.overReported) {
      this.overReported = true;
      this.deps.onOver?.();
    }
    this.advance();
  }

  private allAcked(): boolean {
    for (const viewer of this.present) if ((this.acked.get(viewer) ?? -1) < this.step) return false;
    return true;
  }

  /** How long until the computer plays the current turn, or null when the game waits for a person. */
  private computerDelay(): number | null {
    const player = currentPlayer(this.state);
    if (player.kind === 'ai') return this.options.aiThinkMs;
    const owner = this.owners[player.character];
    if (owner === undefined) return this.options.aiThinkMs;
    // A person who is there plays on their own; only a bonus pick has a time limit.
    if (this.present.has(owner)) return this.state.pending && this.options.pickMs > 0 ? this.options.pickMs : null;
    return this.autopilot.has(owner) ? this.options.aiThinkMs : this.options.graceMs;
  }

  /** Decides what happens next: nothing (a person is to play), or the computer plays after a pause. */
  private advance(): void {
    if (this.disposed) return;
    this.cancelPending?.();
    this.cancelPending = null;
    this.waitingForAcks = false;
    if (this.state.over) return;

    const delay = this.computerDelay();
    if (delay === null) return;

    if (!this.allAcked() && this.ackExpiredFor !== this.step) {
      this.waitingForAcks = true;
      this.cancelPending = this.deps.timers.after(this.options.ackTimeoutMs, () => {
        this.cancelPending = null;
        this.ackExpiredFor = this.step;
        this.advance();
      });
      return;
    }
    this.cancelPending = this.deps.timers.after(delay, () => {
      this.cancelPending = null;
      this.playForComputer();
    });
  }

  private playForComputer(): void {
    const player = currentPlayer(this.state);
    const owner = this.owners[player.character];
    // A human who is not there (their grace time ran out) is on autopilot until they come back.
    if (player.kind === 'human' && owner !== undefined && !this.present.has(owner)) this.autopilot.add(owner);
    this.play(autoAction(this.state, this.deps.rng));
  }
}
