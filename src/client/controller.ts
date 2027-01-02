import { isTouchScreen } from './boardTouch.js';
import type { BonusRequest } from './itemScreens.js';
import {
  ITEMS,
  QUICKSAND_ESCAPE,
  STASH_SIZE,
  canUseItem,
  cannonTargets,
  currentPlayer,
  fromSnapshot,
  isStuck,
  itemTargets,
  nextFreeSlot,
  squareKind,
  type Action,
  type Character,
  type GameEvent,
  type GameState,
  type ItemId,
  type PlayerSetup,
  type PlayerState,
  type Stash,
} from '../rules/index.js';
import type { Batch } from '../protocol/index.js';
import type { GameLink } from './net/link.js';
import { Board } from './board.js';
import { Hud, type Status } from './hud.js';
import { ITEM_INFO } from './itemArt.js';
import { actionForKey, getHotkeys, itemSlotOf, keyLabel } from './hotkeys.js';
import { ItemBar } from './itemBar.js';
import { describeSquare } from './squareInfo.js';
import { SquareTip } from './squareTip.js';
import { getTheme, type Theme } from './theme/index.js';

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
      const blocked = event.blocked.length > 0 ? ` ${event.blocked.map(who).join(' and ')}: protected, the shot misses!` : '';
      return `${who(event.character)} fires ${ITEM_INFO.timos_cannon.name} at square ${event.square}! Everybody there is blasted back ${event.steps}.${blocked}`;
    }
    case 'bonus_offer':
      return `${who(event.character)} gets a bonus item to choose.`;
    case 'gift_offer':
      return `Gift Box! ${who(event.character)} opens it and may choose an item.`;
    case 'item_skipped':
      return `${who(event.character)} takes no item.`;
    case 'snake_charmed':
      return `${who(event.character)} is saved by the ${ITEM_INFO.snake_charm.name}: the snake on ${event.square} does nothing!`;
    case 'mud_thrown':
      return `${who(event.character)} throws a ${ITEM_INFO.mud_puddle.name} at ${who(event.target)}! Their next roll is a D3.`;
    case 'mud_roll':
      return `${who(event.character)} is stuck in the mud: a D3 this turn.`;
    case 'item_stolen':
      return `${who(event.character)} steals ${ITEM_INFO[event.item].name} from ${who(event.victim)}!`;
    case 'quicksand_sunk':
      return `Quicksand! ${who(event.character)} sinks and is stuck (roll ${QUICKSAND_ESCAPE} or more to get out).`;
    case 'quicksand_stuck':
      return `${who(event.character)} is stuck in the quicksand (needs ${event.needed} or more, rolled ${event.value}).`;
    case 'quicksand_free':
      return `${who(event.character)} pulls free of the quicksand!`;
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
  /**
   * A bonus item is offered to a human: shows the items of the map and resolves with what they chose (an item,
   * or null for "none"; `replace` when they chose an item to throw away because the stash is full). Resolves with
   * null when `signal` is aborted (the host went on without them, for example because the time was up).
   */
  chooseBonusItem(
    request: BonusRequest,
    stash: Stash,
    signal: AbortSignal,
  ): Promise<{ readonly item: ItemId | null; readonly replace?: number } | null>;
  /** Dev shortcut: shows the items of the map; resolves with the picked item, or null if the player closed it. */
  chooseDevItem(items: readonly ItemId[]): Promise<ItemId | null>;
}

/**
 * The game screen: the board, the side panel and the item bar. It does not play the rules. It shows what
 * the game host reports (`GameLink.onBatch`: events to replay as animations, then the new state), and when it
 * is the turn of a character this screen plays, it asks the player and sends what they chose (`GameLink.send`).
 * The host is the game server, or the same code running in the page for a game on this computer.
 */
export class GameController {
  readonly board: Board;
  readonly hud: Hud;
  readonly itemBar = new ItemBar();
  private readonly squareTip = new SquareTip();
  /** While events are replayed, the players with the changes shown so far (null = the real state). */
  private shown: readonly PlayerState[] | null = null;
  /** The game as of the last step that was fully shown. */
  private state: GameState;
  private lastSeq: number;
  /** Steps that arrived while an earlier one is still being shown. */
  private readonly queue: Batch[] = [];
  private pumping = false;
  /** An action was sent and its result has not arrived yet: the player cannot act again. */
  private awaitingResult = false;
  /** Switches off whatever the player can do right now (roll button, item keys, a pending choice). */
  private cancelInput: (() => void) | null = null;
  private readonly soleHuman: Character | null;
  /** A dialog is open (full stash, item list) or a target is being picked: the roll is on hold. */
  private busy = false;
  /** Set while the player picks a square for an item; aborting cancels the pick. */
  private pickAbort: AbortController | null = null;
  private stopped = false;
  /** Steps were shown without animation (the tab was hidden), so the figures on the board may be in the wrong place. */
  private boardStale = false;
  private overTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly unsubscribe: (() => void)[] = [];
  private readonly targetBanner = document.createElement('div');

  constructor(
    private readonly boardContainer: HTMLElement,
    hudContainer: HTMLElement,
    private readonly link: GameLink,
    private readonly callbacks: GameCallbacks,
    theme: Theme = getTheme(),
  ) {
    this.state = link.initial;
    this.lastSeq = link.initialSeq;
    this.soleHuman = link.controls.size === 1 ? ([...link.controls][0] ?? null) : null;
    const { map } = this.state;

    this.board = new Board(boardContainer, map, theme);
    this.board.setPlayers(this.state.players);
    // A game joined in the middle: the shields that are up are shown.
    for (const player of this.state.players) if (player.shielded) void this.board.shieldUp(player.character);
    boardContainer.append(this.itemBar.root, this.squareTip.root);
    this.board.onHover((square) =>
      this.squareTip.show(square ?? 0, square === null ? null : describeSquare(map, square)),
    );
    this.hud = new Hud();
    hudContainer.replaceChildren(this.hud.root);
    this.refresh();
    this.hud.log(this.welcome(), true);
    if (link.dev) this.hud.log('Dev shortcut: press I to add an item to the current player.');
  }

  /** Starts listening to the game and, when it is this screen's turn, lets the player act. */
  start(): void {
    this.unsubscribe.push(
      this.link.onBatch((batch) => this.enqueue(batch)),
      this.link.onError((message) => this.rejected(message)),
    );
    // Coming back to a tab that was hidden: put the figures where they are now.
    const onVisible = (): void => {
      if (!document.hidden && !this.pumping) this.syncBoard();
    };
    document.addEventListener('visibilitychange', onVisible);
    this.unsubscribe.push(() => document.removeEventListener('visibilitychange', onVisible));
    const { rolls, diceSides } = this.state.turn;
    if (rolls) void this.hud.showDoubleRoll(rolls, diceSides, false);
    // The board is shown: the game may go on (the computer plays when it is its turn).
    this.link.ack(this.lastSeq);
    this.idle();
  }

  /** Abandons the game (for example when the player starts a new one). */
  stop(): void {
    this.stopped = true;
    this.cancelInput?.();
    this.cancelInput = null;
    for (const off of this.unsubscribe.splice(0)) off();
    this.link.close();
    this.hud.abandonChoice();
    this.pickAbort?.abort();
    if (this.overTimer) clearTimeout(this.overTimer);
    this.board.dispose();
    this.itemBar.root.remove();
    this.squareTip.root.remove();
    this.targetBanner.remove();
  }

  // -- what the host reports ------------------------------------------------------------------------

  private enqueue(batch: Batch): void {
    if (this.stopped || batch.seq <= this.lastSeq) return;
    this.awaitingResult = false;
    this.queue.push(batch);
    // Whatever the player was about to do is out of date now.
    this.cancelInput?.();
    this.cancelInput = null;
    void this.pump();
  }

  /** Shows the queued steps one after the other. */
  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (let batch = this.queue.shift(); batch && !this.stopped; batch = this.queue.shift()) {
        await this.replay(batch);
      }
    } finally {
      this.pumping = false;
    }
    if (!this.stopped) this.idle();
  }

  /** Plays the events of one step as animations, then takes over the new state and tells the host it was shown. */
  private async replay(batch: Batch): Promise<void> {
    const before = this.state;
    // A hidden tab does not run animations (the browser pauses them), and the game would wait for it: skip them.
    const quick = document.hidden;
    if (!quick) this.syncBoard();
    for (const event of batch.events) {
      if (this.stopped) return;
      if (quick) this.playQuick(event);
      else await this.play(event);
    }
    if (this.stopped) return;
    if (quick) this.boardStale = true;
    this.state = fromSnapshot(before.map, batch.state);
    this.lastSeq = batch.seq;
    this.hud.clearHint();
    this.refresh();
    // A turn passed: a short pause before the next one.
    if (!quick && (this.state.over || this.state.current !== before.current)) await sleep(AFTER_TURN_MS);
    if (!this.stopped) this.link.ack(batch.seq);
  }

  /** Puts the figures and the shields where the game says they are (after steps were shown without animation). */
  private syncBoard(): void {
    if (!this.boardStale || this.stopped) return;
    this.boardStale = false;
    this.board.setPlayers(this.state.players);
    for (const player of this.state.players) if (player.shielded) void this.board.shieldUp(player.character);
  }

  /** The host refused what the player asked for (for example because it was not their turn any more). */
  private rejected(message: string): void {
    if (this.stopped) return;
    this.awaitingResult = false;
    this.hud.log(message, true);
    this.idle();
  }

  // -- what the player can do --------------------------------------------------------------------------

  /** Called when nothing is being shown: if it is the turn of a character this screen plays, lets the player act. */
  private idle(): void {
    if (this.stopped || this.pumping || this.awaitingResult || this.queue.length > 0) return;
    this.cancelInput?.();
    this.cancelInput = null;
    const { state } = this;
    if (state.over) {
      this.reportOver();
      return;
    }
    const player = currentPlayer(state);
    if (player.kind === 'human' && this.link.controls.has(player.character)) {
      if (state.pending) this.beginBonus(player);
      else if (state.turn.rolls) this.beginChoice();
      else this.beginTurn(player);
    } else if (state.pending) {
      this.hud.setChoosing(player.character);
    } else {
      this.hud.setWaiting(player.character, player.kind === 'human');
    }
  }

  private reportOver(): void {
    if (this.overTimer) return;
    this.overTimer = setTimeout(() => {
      if (this.stopped) return;
      const ranking = [...this.state.players]
        .sort((a, b) => (a.place ?? 0) - (b.place ?? 0))
        .map((p) => ({ character: p.character, kind: p.kind }));
      this.callbacks.onGameOver(ranking);
    }, RESULT_DELAY_MS);
  }

  /** Sends what the player chose and waits for the host's answer. */
  private send(action: Action): void {
    this.awaitingResult = true;
    this.hud.clearHint();
    this.link.send(action);
  }

  /** After a Double Roll: the player chooses which of the two rolls to keep. */
  private beginChoice(): void {
    const { rolls, diceSides } = this.state.turn;
    if (!rolls) return;
    this.cancelInput = () => this.hud.abandonChoice();
    void this.hud.pickRoll(rolls, diceSides).then((keep) => {
      if (keep < 0 || this.stopped) return;
      this.cancelInput = null;
      this.send({ type: 'choose_roll', keep });
    });
  }

  /** The turn starts with a bonus: the player chooses an item (or none) in a pop-up. The turn goes on after the last pick. */
  private beginBonus(player: PlayerState): void {
    const pending = this.state.pending;
    if (!pending) return;
    const abort = new AbortController();
    this.cancelInput = () => abort.abort();
    this.setBusy(true);
    const online = this.link.bonusSeconds !== null;
    const request: BonusRequest = {
      character: player.character,
      items: this.state.map.items,
      left: pending.left,
      source: pending.source,
      seconds: online ? this.link.bonusSeconds : null,
    };
    void this.callbacks.chooseBonusItem(request, player.items, abort.signal).then((choice) => {
      this.setBusy(false);
      if (!choice || this.stopped) return;
      this.cancelInput = null;
      this.send({ type: 'choose_item', item: choice.item, replace: choice.replace });
    });
  }

  /** The start of a turn: the player rolls, or uses an item first (one per turn). */
  private beginTurn(player: PlayerState): void {
    const state = this.state;
    const canUse = [...Array(STASH_SIZE).keys()].some((slot) => canUseItem(state, slot));
    const { diceSides } = state.turn;
    const hotkeys = getHotkeys();
    const rollKey = keyLabel(hotkeys.roll);
    const itemKeys = [hotkeys.item1, hotkeys.item2, hotkeys.item3].map(keyLabel).join(', ');
    // A finger has no keys: the text tells to tap.
    const touch = isTouchScreen();
    const how = touch ? 'Tap the roll button.' : `Click the dice or press ${rollKey}.`;
    const stuck = isStuck(state.map, player)
      ? ` ${player.character === this.soleHuman ? 'You are' : `${player.character} is`} stuck in the quicksand: roll ${QUICKSAND_ESCAPE} or more to get out.`
      : '';
    const hint =
      (player.character === this.soleHuman ? `Your turn! ${how}` : `${player.character}, it's your turn! ${how}`) +
      stuck +
      (diceSides !== 6
        ? ` You roll a D${diceSides} this turn.`
        : canUse
          ? touch
            ? ' Or tap an item first.'
            : ` Or use an item first (keys ${itemKeys}).`
          : '');

    const onDevKey = (event: KeyboardEvent): void => {
      // The dev shortcut gives way to a hotkey that has been set to I.
      if (event.key.toLowerCase() === 'i' && !this.busy && !actionForKey(getHotkeys(), 'i')) {
        chosen();
        void this.devAddItem(player.character);
      }
    };
    // The item hotkeys (1, 2, 3 by default) do the same as clicking the item.
    const onItemKey = (event: KeyboardEvent): void => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const slot = itemSlotOf(actionForKey(getHotkeys(), event.key));
      if (slot === null || this.busy || !canUseItem(state, slot)) return;
      event.preventDefault();
      done({ kind: 'item', slot });
    };
    const chosen = (): void => {
      stopRoll();
      stopUse();
      window.removeEventListener('keydown', onDevKey);
      window.removeEventListener('keydown', onItemKey);
      if (this.cancelInput === chosen) this.cancelInput = null;
    };
    const done = (action: HumanAction): void => {
      chosen();
      if (action.kind === 'roll') this.send({ type: 'roll' });
      else void this.useItemInSlot(action.slot);
    };
    const stopRoll = this.hud.enableRoll(hint, () => done({ kind: 'roll' }));
    const stopUse = this.itemBar.enableUse((slot) => {
      if (!this.busy && canUseItem(state, slot)) done({ kind: 'item', slot });
    });
    window.addEventListener('keydown', onItemKey);
    if (this.link.dev) window.addEventListener('keydown', onDevKey);
    this.cancelInput = chosen;
  }

  /**
   * The current human uses the item in `slot`. An item that needs a target first lets them pick a
   * square; they can cancel (Esc or the Cancel button), and then nothing is used.
   */
  private async useItemInSlot(slot: number): Promise<void> {
    const item = currentPlayer(this.state).items[slot];
    if (!item) {
      this.idle();
      return;
    }
    let square: number | undefined;
    if (ITEMS[item].targeting === 'occupied_square') {
      const picked = await this.pickSquare(cannonTargets(this.state));
      if (picked === null) {
        this.idle(); // cancelled: back to the start of the turn
        return;
      }
      square = picked;
    }
    let target: Character | undefined;
    if (ITEMS[item].targeting === 'player') {
      const picked = await this.pickPlayer(itemTargets(this.state, item));
      if (picked === null) {
        this.idle(); // cancelled: back to the start of the turn
        return;
      }
      target = picked;
    }
    if (this.stopped) return;
    this.send({ type: 'use_item', slot, square, target });
  }

  /**
   * The player picks one of `eligible`: by clicking their row in the player list, or (when they are alone on their
   * square) their figure on the board. On a touch screen a second tap confirms. Resolves with the player, or null
   * when cancelled (Esc or the Cancel button).
   */
  private async pickPlayer(eligible: readonly Character[]): Promise<Character | null> {
    const abort = new AbortController();
    this.pickAbort = abort;
    this.cancelInput = () => abort.abort();
    this.setBusy(true);
    this.hud.clearHint();

    const touch = isTouchScreen();
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => abort.abort());
    this.targetBanner.className = 'target-banner';
    this.targetBanner.replaceChildren(
      touch ? 'Tap a player in the list (or their figure), then tap again to confirm' : 'Pick a player in the list, or click their figure (Esc cancels)',
      cancel,
    );
    this.boardContainer.append(this.targetBanner);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') abort.abort();
    };
    window.addEventListener('keydown', onKey);

    // A figure can be clicked when it is the only eligible player on its square.
    const bySquare = new Map<number, Character[]>();
    for (const player of this.state.players) {
      if (!eligible.includes(player.character)) continue;
      bySquare.set(player.position, [...(bySquare.get(player.position) ?? []), player.character]);
    }
    const clickable = [...bySquare].filter(([, list]) => list.length === 1).map(([square]) => square);

    const picked = await new Promise<Character | null>((resolve) => {
      let done = false;
      const finish = (character: Character | null): void => {
        if (done) return;
        done = true;
        abort.abort();
        resolve(character);
      };
      this.hud.startPlayerPick(eligible, touch, finish, abort.signal);
      void this.board.pickSquare(clickable, abort.signal).then((square) => finish(square === null ? null : (bySquare.get(square)?.[0] ?? null)));
    });

    window.removeEventListener('keydown', onKey);
    this.targetBanner.remove();
    this.pickAbort = null;
    this.cancelInput = null;
    this.setBusy(false);
    return picked;
  }

  /** The player clicks one of `squares` on the board. Resolves with the square, or null when cancelled. */
  private async pickSquare(squares: readonly number[]): Promise<number | null> {
    const abort = new AbortController();
    this.pickAbort = abort;
    this.cancelInput = () => abort.abort();
    this.setBusy(true);
    this.hud.clearHint();

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => abort.abort());
    this.targetBanner.className = 'target-banner';
    this.targetBanner.replaceChildren(
      isTouchScreen() ? 'Tap a square with a player on it, then tap it again' : 'Pick a square with a player on it (Esc cancels)',
      cancel,
    );
    this.boardContainer.append(this.targetBanner);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') abort.abort();
    };
    window.addEventListener('keydown', onKey);

    const square = await this.board.pickSquare(squares, abort.signal);

    window.removeEventListener('keydown', onKey);
    this.targetBanner.remove();
    this.pickAbort = null;
    this.cancelInput = null;
    this.setBusy(false);
    return square;
  }

  /** Dev shortcut: pick an item from the map's list and add it to the current player's stash. */
  private async devAddItem(character: Character): Promise<void> {
    this.setBusy(true);
    const item = await this.callbacks.chooseDevItem(this.state.map.items);
    this.setBusy(false);
    if (!item || this.stopped) {
      this.idle();
      return;
    }
    // A full stash: a human chooses what to drop (the new item, or one they hold).
    const player = this.state.players.find((p) => p.character === character);
    let whenFull: 'drop' | { readonly replace: number } = 'drop';
    if (player && nextFreeSlot(player.items) === null) {
      this.setBusy(true);
      whenFull = await this.callbacks.chooseForFullStash(character, item, player.items);
      this.setBusy(false);
      if (this.stopped) return;
    }
    this.send({ type: 'dev_give_item', item, replace: whenFull === 'drop' ? undefined : whenFull.replace });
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
    this.updateHud(state.players, current);
    const usable = new Set<number>();
    if (current && current.kind === 'human' && this.link.controls.has(current.character)) {
      for (let slot = 0; slot < STASH_SIZE; slot++) if (canUseItem(state, slot)) usable.add(slot);
    }
    this.itemBar.setKeyLabels(this.keyLabels());
    this.itemBar.show(current, usable);
  }

  /** Redraws the player list: who is stuck in Quicksand, or rests at a Campfire, is marked. */
  private updateHud(players: readonly PlayerState[], current: PlayerState | null): void {
    const { map } = this.state;
    this.hud.update(players, current, (player): Status[] => {
      const statuses: Status[] = [];
      if (isStuck(map, player)) statuses.push('stuck');
      if (squareKind(map, player.position) === 'campfire') statuses.push('campfire');
      if (player.charmed) statuses.push('charmed');
      if (player.muddy) statuses.push('muddy');
      return statuses;
    });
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
    if (this.link.controls.size === 0) parts.push('You are watching this game.');
    else parts.push(this.soleHuman ? `You are ${this.soleHuman}.` : `Humans: ${humans.join(', ')}.`);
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
    this.updateHud(players, current);
    this.itemBar.show(current, new Set());
  }

  /** Sticky Fingers: show the stashes after the steal right away (the item leaves one player and arrives at the other). */
  private showStolenItem(event: Extract<GameEvent, { type: 'item_stolen' }>): void {
    const base = this.shown ?? this.state.players;
    const players = base.map((p) => {
      if (p.character === event.victim) return { ...p, items: p.items.map((item, i) => (i === event.fromSlot ? null : item)) };
      if (p.character === event.character) return { ...p, items: p.items.map((item, i) => (i === event.slot ? event.item : item)) };
      return p;
    });
    this.shown = players;
    const current = this.state.over ? null : (players[this.state.current] ?? null);
    this.updateHud(players, current);
    this.itemBar.show(current, new Set());
  }

  private logEvent(event: GameEvent): void {
    const message = describe(event, this.soleHuman);
    if (!message) return;
    const highlight = event.type === 'finish' || event.type === 'chain_limit' || event.type === 'reroll' || event.type.startsWith('item_') || event.type.startsWith('mouse_') || event.type.startsWith('shield_') || event.type.startsWith('quicksand_') || event.type.startsWith('mud_') || event.type === 'snake_charmed' || event.type === 'gift_offer';
    this.hud.log(message, highlight);
  }

  /** The same as `play`, without animations: for a hidden tab. Only the log and the dice are updated. */
  private playQuick(event: GameEvent): void {
    this.logEvent(event);
    if (event.type === 'double_roll') void this.hud.showDoubleRoll(event.values, event.sides, false);
    if (event.type === 'roll') {
      if (event.from) void this.hud.finishDoubleRoll(event.value, event.from, event.sides, true);
      else this.hud.setDie(event.value, event.sides);
    }
    if (event.type === 'mouse_stole') this.showStolen(event.character, event.slot);
    if (event.type === 'item_stolen') this.showStolenItem(event);
  }

  private async play(event: GameEvent): Promise<void> {
    if (event.type === 'roll' && !event.from) {
      await this.hud.showRoll(event.value, event.sides);
    }
    if (event.type === 'double_roll') {
      await this.hud.showDoubleRoll(event.values, event.sides);
    }
    if (event.type === 'roll' && event.from) {
      await this.hud.finishDoubleRoll(event.value, event.from, event.sides);
    }
    this.logEvent(event);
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
    if (event.type === 'item_used' && event.item === 'snake_charm') this.board.charmPlayed(event.character);
    if (event.type === 'mud_thrown') await this.board.mudThrow(event.character, event.target);
    if (event.type === 'snake_charmed') await this.board.snakeCharmed(event.character, event.square);
    if (event.type === 'item_stolen') {
      await this.board.stealItem(event.character, event.victim, event.item, () => this.showStolenItem(event));
    }
    if (event.type === 'reroll') {
      this.board.rerollAt(event.square);
    }
    if (event.type === 'gift_offer') await this.board.giftOpen(event.square);
    if (event.type === 'quicksand_sunk') await this.board.sink(event.character);
    if (event.type === 'quicksand_stuck') await this.board.struggle(event.character);
    if (event.type === 'quicksand_free') await this.board.pullFree(event.character);
    if (event.type === 'shield_down') {
      await this.board.shieldDown(event.character);
    }
    if (event.type === 'move') {
      await this.board.moveToken(event.character, event.from, event.to, event.reason);
    }
  }
}
