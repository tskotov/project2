import {
  STASH_SIZE,
  canUseItem,
  createGame,
  currentPlayer,
  giveItem,
  mathRng,
  nextFreeSlot,
  playTurn,
  useItem,
  type Character,
  type GameEvent,
  type GameState,
  type ItemId,
  type MapDef,
  type PlayerSetup,
  type PlayerState,
  type Rng,
  type Stash,
} from '../rules/index.js';
import { Board } from './board.js';
import { Hud } from './hud.js';
import { ITEM_INFO } from './itemArt.js';
import { ItemBar } from './itemBar.js';

const AI_THINK_MS = 700;
const AFTER_TURN_MS = 250;
const RESULT_DELAY_MS = 900;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `soleHuman` is set when exactly one human plays: that character is called "(you)". */
function describe(event: GameEvent, soleHuman: Character | null): string | null {
  const who = (c: Character): string => (c === soleHuman ? `${c} (you)` : c);
  switch (event.type) {
    case 'roll':
      return `${who(event.character)} rolled a ${event.value}${event.sides === 6 ? '' : ` (D${event.sides})`}.`;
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
    case 'item_used':
      return `${who(event.character)} uses ${ITEM_INFO[event.item].name}.`;
    case 'item_picked':
      return `${who(event.character)} picks up ${ITEM_INFO[event.item].name}.`;
    case 'item_dropped':
      return `${who(event.character)}'s items are full: ${ITEM_INFO[event.item].name} is dropped.`;
    case 'item_replaced':
      return `${who(event.character)} swaps ${ITEM_INFO[event.dropped].name} for ${ITEM_INFO[event.item].name}.`;
  }
}

/** What a human can do at the start of their turn. */
type HumanAction = { readonly kind: 'roll' } | { readonly kind: 'item'; readonly slot: number };

export interface GameCallbacks {
  /** Called when the game is over, with the final ranking (first place first). */
  onGameOver(ranking: readonly PlayerSetup[]): void;
  /** A human picked up an item but the stash is full: drop the new item, or replace one of the held items. */
  chooseForFullStash(
    character: Character,
    item: ItemId,
    stash: Stash,
  ): Promise<'drop' | { readonly replace: number }>;
}

/** Runs one game: turns, items, AI, animations, and the side panel. */
export class GameController {
  readonly board: Board;
  readonly hud: Hud;
  readonly itemBar = new ItemBar();
  private state: GameState;
  private stopped = false;
  private readonly soleHuman: Character | null;
  /** A dialog is open (full stash): the roll is on hold. */
  private busy = false;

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
    boardContainer.append(this.itemBar.root);
    this.hud = new Hud(this.soleHuman);
    hudContainer.replaceChildren(this.hud.root);
    this.refresh();
    this.hud.log(this.welcome(), true);
    if (import.meta.env.DEV) this.hud.log('Dev shortcut: press I to give the current player an item.');
  }

  /** Plays the game until it is over, or until stop() is called. */
  async run(): Promise<void> {
    while (!this.state.over && !this.stopped) {
      const player = currentPlayer(this.state);
      if (player.kind === 'human') {
        // Use an item first if you like (one per turn), then roll.
        for (;;) {
          const action = await this.waitForHumanAction(player);
          if (this.stopped) return;
          if (action.kind === 'roll') break;
          const used = useItem(this.state, action.slot);
          this.state = used.state;
          for (const event of used.events) await this.play(event);
          this.refresh();
        }
      } else {
        // The AI ignores items for now.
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
      this.refresh();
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
    this.itemBar.root.remove();
  }

  /**
   * A player picks up an item. With a free slot it is added. With a full stash a human chooses
   * (drop the new item, or replace one they hold), and the AI drops the new item.
   */
  async giveItemTo(character: Character, item: ItemId): Promise<void> {
    const player = this.state.players.find((p) => p.character === character);
    if (!player) return;

    let whenFull: 'drop' | { readonly replace: number } = 'drop';
    if (nextFreeSlot(player.items) === null && player.kind === 'human') {
      this.setBusy(true);
      whenFull = await this.callbacks.chooseForFullStash(character, item, player.items);
      this.setBusy(false);
      if (this.stopped) return;
    }
    // The stash may have changed while the dialog was open, so give from the latest state.
    const given = giveItem(this.state, character, item, whenFull);
    this.state = given.state;
    for (const event of given.events) await this.play(event);
    this.refresh();
  }

  private waitForHumanAction(player: PlayerState): Promise<HumanAction> {
    return new Promise((resolve) => {
      const canUse = [...Array(STASH_SIZE).keys()].some((slot) => canUseItem(this.state, slot));
      const { diceSides } = this.state.turn;
      const hint =
        (player.character === this.soleHuman
          ? 'Your turn! Click the dice or press Space.'
          : `${player.character}, it's your turn! Click the dice or press Space.`) +
        (diceSides !== 6 ? ` You roll a D${diceSides} this turn.` : canUse ? ' Or use an item first.' : '');

      const onDevKey = (event: KeyboardEvent): void => {
        if (event.key.toLowerCase() === 'i' && !this.busy) void this.giveItemTo(player.character, 'lucky_eight');
      };
      const done = (action: HumanAction): void => {
        stopRoll();
        stopUse();
        window.removeEventListener('keydown', onDevKey);
        resolve(action);
      };
      const stopRoll = this.hud.enableRoll(hint, () => done({ kind: 'roll' }));
      const stopUse = this.itemBar.enableUse((slot) => {
        if (!this.busy && canUseItem(this.state, slot)) done({ kind: 'item', slot });
      });
      if (import.meta.env.DEV) window.addEventListener('keydown', onDevKey);
    });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.hud.blocked = busy;
  }

  /** Redraws the player list and the item bar from the current state. */
  private refresh(): void {
    const state = this.state;
    const current = state.over ? null : currentPlayer(state);
    this.hud.update(state.players, current);
    const usable = new Set<number>();
    if (current?.kind === 'human') {
      for (let slot = 0; slot < STASH_SIZE; slot++) if (canUseItem(state, slot)) usable.add(slot);
    }
    this.itemBar.show(current, usable);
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
      await this.hud.showRoll(event.value, event.sides);
    }
    if (message) {
      const highlight = event.type === 'finish' || event.type === 'chain_limit' || event.type.startsWith('item_');
      this.hud.log(message, highlight);
    }
    if (event.type === 'move') {
      await this.board.moveToken(event.character, event.from, event.to, event.reason);
    }
  }
}
