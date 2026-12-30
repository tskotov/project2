import {
  createGame,
  currentPlayer,
  mathRng,
  playTurn,
  type Character,
  type GameEvent,
  type GameState,
  type MapDef,
  type PlayerSetup,
  type Rng,
} from '../rules/index.js';
import { Board } from './board.js';
import { Hud } from './hud.js';

const AI_THINK_MS = 700;
const AFTER_TURN_MS = 250;
const RESULT_DELAY_MS = 900;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `soleHuman` is set when exactly one human plays: that character is called "(you)". */
function describe(event: GameEvent, soleHuman: Character | null): string | null {
  const who = (c: Character): string => (c === soleHuman ? `${c} (you)` : c);
  switch (event.type) {
    case 'roll':
      return `${who(event.character)} rolled a ${event.value}.`;
    case 'move':
      switch (event.reason) {
        case 'dice':
          return null;
        case 'ladder':
          return `${who(event.character)} climbs a ladder: ${event.from} → ${event.to}.`;
        case 'snake':
          return `${who(event.character)} is bitten by a snake: ${event.from} → ${event.to}.`;
        case 'min':
          return `Min Square! ${who(event.character)} moves back ${event.from - event.to}: ${event.from} → ${event.to}.`;
        case 'womp_womp':
          return `Womp Womp! ${who(event.character)} is sent back to the start.`;
      }
      return null;
    case 'chain_limit':
      return `Too many chained effects! ${who(event.character)} stays on square ${event.position} and the turn passes.`;
    case 'finish':
      return `${who(event.character)} reached the finish in place ${event.place}!`;
    case 'game_over':
      return null;
  }
}

export interface GameCallbacks {
  /** Called when the game is over, with the final ranking (first place first). */
  onGameOver(ranking: readonly PlayerSetup[]): void;
}

/** Runs one game: turns, AI, animations, and the side panel. */
export class GameController {
  readonly board: Board;
  readonly hud: Hud;
  private state: GameState;
  private stopped = false;
  private readonly soleHuman: Character | null;

  constructor(
    boardContainer: HTMLElement,
    hudContainer: HTMLElement,
    map: MapDef,
    players: readonly PlayerSetup[],
    private readonly callbacks: GameCallbacks,
    private readonly rng: Rng = mathRng(),
  ) {
    this.state = createGame(map, players);
    const humans = this.state.players.filter((p) => p.kind === 'human');
    this.soleHuman = humans.length === 1 ? (humans[0]?.character ?? null) : null;

    this.board = new Board(boardContainer, map);
    this.board.setPlayers(this.state.players);
    this.hud = new Hud(this.soleHuman);
    hudContainer.replaceChildren(this.hud.root);
    this.hud.update(this.state.players, currentPlayer(this.state));
    this.hud.log(this.welcome(), true);
  }

  /** Plays the game until it is over, or until stop() is called. */
  async run(): Promise<void> {
    while (!this.state.over && !this.stopped) {
      const player = currentPlayer(this.state);
      if (player.kind === 'human') {
        await this.hud.waitForRoll(player.character);
      } else {
        this.hud.setWaiting(player.character);
        await sleep(AI_THINK_MS);
      }
      if (this.stopped) return;

      const { state, events } = playTurn(this.state, this.rng);
      for (const event of events) {
        if (this.stopped) return;
        await this.play(event);
      }
      this.state = state;
      this.hud.clearHint();
      this.hud.update(state.players, state.over ? null : currentPlayer(state));
      await sleep(AFTER_TURN_MS);
    }

    if (this.state.over && !this.stopped) {
      await sleep(RESULT_DELAY_MS);
      const ranking = [...this.state.players]
        .sort((a, b) => (a.place ?? 0) - (b.place ?? 0))
        .map((p) => ({ character: p.character, kind: p.kind }));
      if (!this.stopped) this.callbacks.onGameOver(ranking);
    }
  }

  /** Abandons the game (for example when the player starts a new one). */
  stop(): void {
    this.stopped = true;
    this.board.dispose();
  }

  private welcome(): string {
    const humans = this.state.players.filter((p) => p.kind === 'human').map((p) => p.character);
    const ais = this.state.players.filter((p) => p.kind === 'ai').map((p) => p.character);
    const parts: string[] = [];
    parts.push(this.soleHuman ? `You are ${this.soleHuman}.` : `Humans: ${humans.join(', ')}.`);
    if (ais.length > 0) parts.push(`AI: ${ais.join(', ')}.`);
    return `${parts.join(' ')} Good luck!`;
  }

  private async play(event: GameEvent): Promise<void> {
    const message = describe(event, this.soleHuman);
    if (event.type === 'roll') {
      await this.hud.showRoll(event.value);
    }
    if (message) this.hud.log(message, event.type === 'finish' || event.type === 'chain_limit');
    if (event.type === 'move') {
      await this.board.moveToken(event.character, event.from, event.to, event.reason);
    }
  }
}
