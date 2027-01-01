import { cannonTargets, canUseItem, giveItem, ITEMS, useItem } from './items.js';
import { playTurn, rollTwice, type TurnResult } from './game.js';
import type { Rng } from './rng.js';
import { STASH_SIZE, type GameState, type ItemId, type MapDef } from './types.js';

/**
 * What the player whose turn it is can ask for. This is the whole conversation between a player and the
 * game: the client (or a computer player) sends one of these, and `applyAction` plays it.
 *
 * A turn goes: (use one item,) `roll`, and after a Double Roll `choose_roll`. A turn is over when a roll
 * has been played (`roll`, or `choose_roll` after a Double Roll).
 */
export type Action =
  /** Use the item in `slot` (0..2) before rolling. Timo's Cannon also needs the `square` it fires at. */
  | { readonly type: 'use_item'; readonly slot: number; readonly square?: number }
  /** Roll the dice. After a Double Roll was used this rolls both dice and waits for `choose_roll`. */
  | { readonly type: 'roll' }
  /** After a Double Roll: keep roll number `keep` (0 or 1) and play the turn with it. */
  | { readonly type: 'choose_roll'; readonly keep: number }
  /** Dev shortcut: the current player picks up `item` (`replace`: the slot to swap if the stash is full). */
  | { readonly type: 'dev_give_item'; readonly item: ItemId; readonly replace?: number };

/** The player asked for something the rules do not allow right now (wrong moment, bad slot, no such square). */
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActionError';
  }
}

function isIndex(value: unknown, length: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length;
}

/**
 * Plays `action` for the current player. Returns the new state and what happened (the UI replays the
 * events). Throws `ActionError` when the action is not allowed right now; the state is never changed.
 * Who is allowed to act is decided by the caller (the host), not here.
 */
export function applyAction(state: GameState, action: Action, rng: Rng): TurnResult {
  if (state.over) throw new ActionError('The game is over.');
  const waitingForChoice = state.turn.rolls !== null;

  switch (action.type) {
    case 'use_item': {
      if (waitingForChoice) throw new ActionError('The dice are already rolled: keep one of the two rolls.');
      if (state.turn.itemUsed) throw new ActionError('Only one item can be used per turn.');
      if (!isIndex(action.slot, STASH_SIZE)) throw new ActionError('There is no such item slot.');
      const item = state.players[state.current]?.items[action.slot];
      if (!item) throw new ActionError(`There is no item in slot ${action.slot + 1}.`);
      if (!canUseItem(state, action.slot)) throw new ActionError('That item cannot be used right now.');
      if (ITEMS[item].targeting === 'occupied_square') {
        if (action.square === undefined || !cannonTargets(state).includes(action.square)) {
          throw new ActionError('Pick a square with at least one player on it.');
        }
        return useItem(state, action.slot, rng, { square: action.square });
      }
      return useItem(state, action.slot, rng);
    }
    case 'roll':
      if (waitingForChoice) throw new ActionError('The dice are already rolled: keep one of the two rolls.');
      // After a Double Roll the player rolls both dice and then chooses.
      return state.turn.doubleRoll ? rollTwice(state, rng) : playTurn(state, rng);
    case 'choose_roll': {
      const rolls = state.turn.rolls;
      if (!rolls) throw new ActionError('There is no Double Roll to choose from.');
      if (!isIndex(action.keep, rolls.length)) throw new ActionError('Choose the first or the second roll.');
      return playTurn(state, rng, action.keep);
    }
    case 'dev_give_item': {
      if (!state.map.items.includes(action.item)) throw new ActionError('That item is not on this map.');
      const player = state.players[state.current];
      if (!player) throw new ActionError('There is no current player.');
      if (action.replace !== undefined && !isIndex(action.replace, STASH_SIZE)) {
        throw new ActionError('There is no such item slot.');
      }
      const whenFull = action.replace === undefined ? 'drop' : { replace: action.replace };
      try {
        return giveItem(state, player.character, action.item, whenFull);
      } catch (error) {
        throw new ActionError(error instanceof Error ? error.message : String(error));
      }
    }
  }
}

/**
 * What a computer player (or a player who is away) does now: roll, and after a Double Roll keep the higher
 * roll. It does not use items for now.
 */
export function autoAction(state: GameState): Action {
  const rolls = state.turn.rolls;
  if (!rolls) return { type: 'roll' };
  return { type: 'choose_roll', keep: rolls.indexOf(Math.max(...rolls)) };
}

/** The game without its map: the map never changes, so it is sent once and not with every message. */
export type GameSnapshot = Omit<GameState, 'map'>;

export function toSnapshot(state: GameState): GameSnapshot {
  const { map: _map, ...snapshot } = state;
  return snapshot;
}

export function fromSnapshot(map: MapDef, snapshot: GameSnapshot): GameState {
  return { ...snapshot, map };
}
