import {
  ITEMS,
  STASH_SIZE,
  canUseItem,
  cannonTargets,
  createGame,
  currentPlayer,
  giveItem,
  mathRng,
  nextFreeSlot,
  playTurn,
  rollTwice,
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
import { actionForKey, getHotkeys, itemSlotOf, keyLabel } from './hotkeys.js';
import { ItemBar } from './itemBar.js';
import { describeSquare } from './squareInfo.js';
import { SquareTip } from './squareTip.js';
import { getTheme, type Theme } from './theme/index.js';

const AI_THINK_MS = 700;
const AFTER_TURN_MS = 250;
const RESULT_DELAY_MS = 900;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `soleHuman` is set when exactly one human plays: that character is called "(you)". */
function describe(event: GameEvent, soleHuman: Character | null): string | null {
  const who = (c: Character): string => (c === soleHuman ? `${c} (you)` : c);
  switch (event.type) {
    case 'roll':
      if (event.from) return `${who(event.character)} keeps the ${event.value} (rolled ${event.from.join(' and ')}).`;
      return `${who(event.character)} rolled a ${event.value}${event.sides === 6 ? '' : ` (D${event.sides})`}.`;
    case 'reroll':
      return `Reroll! ${who(event.character)} rolls again.`;
    case 'double_roll':
      return `${who(event.character)} rolls twice: ${event.values.join(' and ')}.`;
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
        case 'cannon':
          return `${who(event.character)} is blasted back ${event.from - event.to}: ${event.from} → ${event.to}.`;
      }
      return null;
    case 'cannon_fired': {
      const blocked =
        event.blocked.length > 0
          ? ` ${event.blocked.map(who).join(' and ')}: ${ITEM_INFO.energy_shield.name} blocks the shot!`
          : '';
      return `${who(event.character)} fires ${ITEM_INFO.timos_cannon.name} at square ${event.square}! Everybody there is blasted back ${event.steps}.${blocked}`;
    }
    case 'shield_down':
      return `${who(event.character)}'s ${ITEM_INFO.energy_shield.name} fades.`;
    case 'mouse_stole':
      return `A mouse steals ${ITEM_INFO[event.item].name} from ${who(event.character)}!`;
    case 'mouse_found_nothing':
      return `A mouse sniffs around ${who(event.character)}, but there is nothing to steal.`;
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
  /** Dev shortcut: shows the items of the map; resolves with the picked item, or null if the player closed it. */
  chooseDevItem(items: readonly ItemId[]): Promise<ItemId | null>;
}

/** Runs one game: turns, items, AI, animations, and the side panel. */
export class GameController {
  readonly board: Board;
  readonly hud: Hud;
  readonly itemBar = new ItemBar();
  private readonly squareTip = new SquareTip();
  /** While events are replayed, the players with the changes shown so far (null = the real state). */
  private shown: readonly PlayerState[] | null = null;
  private state: GameState;
  private stopped = false;
  private readonly soleHuman: Character | null;
  /** A dialog is open (full stash, item list) or a target is being picked: the roll is on hold. */
  private busy = false;
  /** Set while the player picks a square for an item; aborting cancels the pick. */
  private pickAbort: AbortController | null = null;
  private readonly targetBanner = document.createElement('div');

  constructor(
    private readonly boardContainer: HTMLElement,
    hudContainer: HTMLElement,
    map: MapDef,
    players: readonly PlayerSetup[],
    private readonly callbacks: GameCallbacks,
    private readonly rng: Rng = mathRng(),
    theme: Theme = getTheme(),
  ) {
    this.state = createGame(map, players);
    const humans = this.state.players.filter((p) => p.kind === 'human');
    this.soleHuman = humans.length === 1 ? (humans[0]?.character ?? null) : null;

    this.board = new Board(boardContainer, map, theme);
    this.board.setPlayers(this.state.players);
    boardContainer.append(this.itemBar.root, this.squareTip.root);
    this.board.onHover((square) =>
      this.squareTip.show(square ?? 0, square === null ? null : describeSquare(map, square)),
    );
    this.hud = new Hud();
    hudContainer.replaceChildren(this.hud.root);
    this.refresh();
    this.hud.log(this.welcome(), true);
    if (import.meta.env.DEV) this.hud.log('Dev shortcut: press I to add an item to the current player.');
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
          await this.useItemInSlot(action.slot);
          if (this.stopped) return;
        }
        // An item can end the turn: the game is over, or the player was blasted to the finish.
        if (this.state.over || currentPlayer(this.state).character !== player.character) {
          this.hud.clearHint();
          this.refresh();
          await sleep(AFTER_TURN_MS);
          continue;
        }
      } else {
        // The AI ignores items for now.
        this.hud.setWaiting(player.character);
        await sleep(AI_THINK_MS);
      }
      if (this.stopped) return;

      // A Double Roll: roll two dice and let a human choose (the computer never has one).
      let keep: number | undefined;
      if (player.kind === 'human' && this.state.turn.doubleRoll) {
        keep = await this.rollAndChoose();
        if (this.stopped) return;
      }
      const { state, events } = playTurn(this.state, this.rng, keep);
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

  /** A Double Roll: rolls two dice, shows both, and waits for the player to choose. Resolves with 0 or 1 (-1: abandoned). */
  private async rollAndChoose(): Promise<number | undefined> {
    const rolled = rollTwice(this.state, this.rng);
    this.state = rolled.state;
    for (const event of rolled.events) await this.play(event);
    const { rolls } = this.state.turn;
    if (!rolls) return undefined;
    const keep = await this.hud.chooseRoll(rolls, this.state.turn.diceSides);
    return keep < 0 ? undefined : keep;
  }

  /** Abandons the game (for example when the player starts a new one). */
  stop(): void {
    this.stopped = true;
    this.hud.abandonChoice();
    this.pickAbort?.abort();
    this.board.dispose();
    this.itemBar.root.remove();
    this.squareTip.root.remove();
    this.targetBanner.remove();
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

  /**
   * The current human uses the item in `slot`. An item that needs a target first lets them pick a
   * square; they can cancel (Esc or the Cancel button), and then nothing is used.
   */
  private async useItemInSlot(slot: number): Promise<void> {
    const item = currentPlayer(this.state).items[slot];
    if (!item) return;
    let square: number | undefined;
    if (ITEMS[item].targeting === 'occupied_square') {
      const picked = await this.pickSquare(cannonTargets(this.state));
      if (picked === null) return;
      square = picked;
    }
    const used = useItem(this.state, slot, this.rng, { square });
    this.state = used.state;
    for (const event of used.events) {
      if (this.stopped) return;
      await this.play(event);
    }
    this.refresh();
  }

  /** The player clicks one of `squares` on the board. Resolves with the square, or null when cancelled. */
  private async pickSquare(squares: readonly number[]): Promise<number | null> {
    const abort = new AbortController();
    this.pickAbort = abort;
    this.setBusy(true);
    this.hud.clearHint();

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => abort.abort());
    this.targetBanner.className = 'target-banner';
    this.targetBanner.replaceChildren('Pick a square with a player on it (Esc cancels)', cancel);
    this.boardContainer.append(this.targetBanner);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') abort.abort();
    };
    window.addEventListener('keydown', onKey);

    const square = await this.board.pickSquare(squares, abort.signal);

    window.removeEventListener('keydown', onKey);
    this.targetBanner.remove();
    this.pickAbort = null;
    this.setBusy(false);
    return square;
  }

  /** Dev shortcut: pick an item from the map's list and add it to the player's stash. */
  private async devAddItem(character: Character): Promise<void> {
    this.setBusy(true);
    const item = await this.callbacks.chooseDevItem(this.state.map.items);
    this.setBusy(false);
    if (item && !this.stopped) await this.giveItemTo(character, item);
  }

  private waitForHumanAction(player: PlayerState): Promise<HumanAction> {
    return new Promise((resolve) => {
      const canUse = [...Array(STASH_SIZE).keys()].some((slot) => canUseItem(this.state, slot));
      const { diceSides } = this.state.turn;
      const hotkeys = getHotkeys();
      const rollKey = keyLabel(hotkeys.roll);
      const itemKeys = [hotkeys.item1, hotkeys.item2, hotkeys.item3].map(keyLabel).join(', ');
      const hint =
        (player.character === this.soleHuman
          ? `Your turn! Click the dice or press ${rollKey}.`
          : `${player.character}, it's your turn! Click the dice or press ${rollKey}.`) +
        (diceSides !== 6 ? ` You roll a D${diceSides} this turn.` : canUse ? ` Or use an item first (keys ${itemKeys}).` : '');

      const onDevKey = (event: KeyboardEvent): void => {
        // The dev shortcut gives way to a hotkey that has been set to I.
        if (event.key.toLowerCase() === 'i' && !this.busy && !actionForKey(getHotkeys(), 'i')) {
          void this.devAddItem(player.character);
        }
      };
      // The item hotkeys (1, 2, 3 by default) do the same as clicking the item.
      const onItemKey = (event: KeyboardEvent): void => {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        const slot = itemSlotOf(actionForKey(getHotkeys(), event.key));
        if (slot === null || this.busy || !canUseItem(this.state, slot)) return;
        event.preventDefault();
        done({ kind: 'item', slot });
      };
      const done = (action: HumanAction): void => {
        stopRoll();
        stopUse();
        window.removeEventListener('keydown', onDevKey);
        window.removeEventListener('keydown', onItemKey);
        resolve(action);
      };
      const stopRoll = this.hud.enableRoll(hint, () => done({ kind: 'roll' }));
      const stopUse = this.itemBar.enableUse((slot) => {
        if (!this.busy && canUseItem(this.state, slot)) done({ kind: 'item', slot });
      });
      window.addEventListener('keydown', onItemKey);
      if (import.meta.env.DEV) window.addEventListener('keydown', onDevKey);
    });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.hud.blocked = busy;
  }

  /** Redraws the player list and the item bar from the current state. */
  private refresh(): void {
    this.shown = null;
    const state = this.state;
    const current = state.over ? null : currentPlayer(state);
    this.hud.update(state.players, current);
    const usable = new Set<number>();
    if (current?.kind === 'human') {
      for (let slot = 0; slot < STASH_SIZE; slot++) if (canUseItem(state, slot)) usable.add(slot);
    }
    this.itemBar.setKeyLabels(this.keyLabels());
    this.itemBar.show(current, usable);
  }

  /** The hotkeys of the three item slots, for the corner of each slot. */
  private keyLabels(): string[] {
    const { item1, item2, item3 } = getHotkeys();
    return [item1, item2, item3].map(keyLabel);
  }

  private welcome(): string {
    const humans = this.state.players.filter((p) => p.kind === 'human').map((p) => p.character);
    const ais = this.state.players.filter((p) => p.kind === 'ai').map((p) => p.character);
    const parts: string[] = [];
    parts.push(this.soleHuman ? `You are ${this.soleHuman}.` : `Humans: ${humans.join(', ')}.`);
    if (ais.length > 0) parts.push(`AI: ${ais.join(', ')}.`);
    return `${parts.join(' ')} Good luck!`;
  }

  /** The mouse took the item in `slot`: show the stash without it right away, before the turn is over. */
  private showStolen(character: Character, slot: number): void {
    const base = this.shown ?? this.state.players;
    const players = base.map((p) =>
      p.character === character ? { ...p, items: p.items.map((item, i) => (i === slot ? null : item)) } : p,
    );
    this.shown = players;
    const current = this.state.over ? null : (players[this.state.current] ?? null);
    this.hud.update(players, current);
    this.itemBar.show(current, new Set());
  }

  private async play(event: GameEvent): Promise<void> {
    const message = describe(event, this.soleHuman);
    if (event.type === 'roll' && !event.from) {
      await this.hud.showRoll(event.value, event.sides);
    }
    if (message) {
      const highlight = event.type === 'finish' || event.type === 'chain_limit' || event.type === 'reroll' || event.type.startsWith('item_') || event.type.startsWith('mouse_') || event.type.startsWith('shield_');
      this.hud.log(message, highlight);
    }
    if (event.type === 'mouse_stole') {
      await this.board.mouseVisit(event.character, event.item, () => this.showStolen(event.character, event.slot));
    }
    if (event.type === 'mouse_found_nothing') {
      await this.board.mouseVisit(event.character, null);
    }
    if (event.type === 'cannon_fired') {
      await this.board.fireCannon(event.character, event.square, event.blocked);
    }
    if (event.type === 'item_used' && event.item === 'energy_shield') {
      await this.board.shieldUp(event.character);
    }
    if (event.type === 'reroll') {
      this.board.rerollAt(event.square);
    }
    if (event.type === 'shield_down') {
      await this.board.shieldDown(event.character);
    }
    if (event.type === 'move') {
      await this.board.moveToken(event.character, event.from, event.to, event.reason);
    }
  }
}
