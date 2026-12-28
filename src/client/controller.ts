import {
  assignCharacters,
  createGame,
  currentPlayer,
  mathRng,
  playTurn,
  type Character,
  type GameEvent,
  type GameState,
  type MapDef,
  type Rng,
} from '../rules/index.js';
import { Board } from './board.js';
import { Hud } from './hud.js';
import type { SetupChoice } from './screens.js';

const AI_THINK_MS = 700;
const AFTER_TURN_MS = 250;
const RESULT_DELAY_MS = 900;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function describe(event: GameEvent, human: Character): string | null {
  const who = (c: Character): string => (c === human ? `${c} (you)` : c);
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
  /** Called when the game is over, with the final ranking. */
  onGameOver(ranking: readonly Character[], human: Character): void;
}

/** Runs one game: turns, AI, animations, and the side panel. */
export class GameController {
  readonly board: Board;
  readonly hud: Hud;
  private state: GameState;
  private stopped = false;
  private readonly human: Character;

  constructor(
    boardContainer: HTMLElement,
    hudContainer: HTMLElement,
    map: MapDef,
    choice: SetupChoice,
    private readonly callbacks: GameCallbacks,
    private readonly rng: Rng = mathRng(),
  ) {
    const { human, ai } = assignCharacters(choice.human, choice.ai, this.rng);
    this.human = human;
    this.state = createGame(map, [
      { character: human, kind: 'human' },
      { character: ai, kind: 'ai' },
    ]);

    this.board = new Board(boardContainer, map);
    this.board.setPlayers(this.state.players);
    this.hud = new Hud(human);
    hudContainer.replaceChildren(this.hud.root);
    this.hud.update(this.state.players, currentPlayer(this.state));
    this.hud.log(`You are ${human}. The AI is ${ai}. Good luck!`, true);
  }

  /** Plays the game until it is over, or until stop() is called. */
  async run(): Promise<void> {
    while (!this.state.over && !this.stopped) {
      const player = currentPlayer(this.state);
      if (player.kind === 'human') {
        await this.hud.waitForRoll();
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
        .map((p) => p.character);
      if (!this.stopped) this.callbacks.onGameOver(ranking, this.human);
    }
  }

  /** Abandons the game (for example when the player starts a new one). */
  stop(): void {
    this.stopped = true;
    this.board.dispose();
  }

  private async play(event: GameEvent): Promise<void> {
    const message = describe(event, this.human);
    if (event.type === 'roll') {
      await this.hud.showRoll(event.value);
    }
    if (message) this.hud.log(message, event.type === 'finish' || event.type === 'chain_limit');
    if (event.type === 'move') {
      await this.board.moveToken(event.character, event.from, event.to, event.reason);
    }
  }
}
