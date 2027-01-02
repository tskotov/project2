import {
  MAX_CHAIN_EFFECTS,
  type Character,
  type GameEvent,
  type GameSettings,
  type MapDef,
  type MoveReason,
  type PendingPick,
  type PlayerState,
  type SpecialType,
  type TurnState,
  MUD_DICE_SIDES,
} from './types.js';
import type { Rng } from './rng.js';
import { beginTurn } from './settings.js';

/** The normal die. */
export const DEFAULT_DICE_SIDES = 6;

/** The start of a turn: no item used yet, a die of `diceSides` sides (6, or 3 for a muddy player). */
export function freshTurn(diceSides = DEFAULT_DICE_SIDES): TurnState {
  return { itemUsed: false, diceSides, doubleRoll: false, rolls: null };
}

export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** A game being changed step by step: the players are copies that can be edited, events are appended. */
export interface Scene {
  readonly map: MapDef;
  readonly players: Mutable<PlayerState>[];
  readonly events: GameEvent[];
  /** The number of sides of the die rolled this turn (a Reroll rolls the same die). */
  readonly diceSides: number;
  /**
   * Whether the players who arrive are taking their own turn. A Reroll only works then: a player pushed
   * onto it by somebody else's item does not get a free roll in somebody else's turn.
   */
  readonly ownTurn: boolean;
  /** Set when the player taking their own turn stopped on a Gift Box: they choose an item before the turn passes. */
  gift: Character | null;
}

type Effect =
  | { readonly kind: 'ladder'; readonly to: number }
  | { readonly kind: 'snake'; readonly to: number }
  | { readonly kind: 'special'; readonly type: SpecialType };

function effectAt(map: MapDef, position: number): Effect | null {
  const ladder = map.ladders.find((l) => l.from === position);
  if (ladder) return { kind: 'ladder', to: ladder.to };
  const snake = map.snakes.find((s) => s.from === position);
  if (snake) return { kind: 'snake', to: snake.to };
  const special = map.special.find((s) => s.square === position);
  if (special) return { kind: 'special', type: special.type };
  return null;
}

/** A mouse steals one of the player's items at random (the item is gone), or finds nothing to steal. */
function stealItem(scene: Scene, player: Mutable<PlayerState>, rng: Rng): void {
  const held = player.items.flatMap((item, slot) => (item === null ? [] : [{ item, slot }]));
  if (held.length === 0) {
    scene.events.push({ type: 'mouse_found_nothing', character: player.character });
    return;
  }
  const stolen = held[rng.int(0, held.length - 1)];
  if (!stolen) return;
  player.items = player.items.map((item, slot) => (slot === stolen.slot ? null : item));
  scene.events.push({ type: 'mouse_stole', character: player.character, item: stolen.item, slot: stolen.slot });
}

/**
 * Applies one effect and says where it moves the player, or null if the effect does not move them
 * (a mouse stealing an item does not). Special squares that are not part of the MVP have no effect yet.
 */
function resolveEffect(
  effect: Effect,
  scene: Scene,
  player: Mutable<PlayerState>,
  rng: Rng,
): { to: number; reason: MoveReason } | null {
  if (effect.kind === 'ladder') return { to: effect.to, reason: 'ladder' };
  if (effect.kind === 'snake') {
    if (player.charmed) {
      // A Snake Charm: the snake does nothing (the player stays on its head) and the charm is used up.
      player.charmed = false;
      scene.events.push({ type: 'snake_charmed', character: player.character, square: player.position });
      return null;
    }
    return { to: effect.to, reason: 'snake' };
  }
  switch (effect.type) {
    case 'min':
      return { to: Math.max(0, player.position - rng.int(1, 3)), reason: 'min' };
    case 'womp_womp':
      return { to: 0, reason: 'womp_womp' };
    case 'mice':
      stealItem(scene, player, rng);
      return null;
    case 'gift_box':
      // Like the Reroll square it gives something, so it only works on the player's own turn.
      if (!scene.ownTurn) return null;
      scene.gift = player.character;
      scene.events.push({ type: 'gift_offer', character: player.character, square: player.position });
      return null;
    case 'quicksand':
      // A penalty: it works however the player got here. Getting out is decided at the start of their next turn.
      scene.events.push({ type: 'quicksand_sunk', character: player.character, square: player.position });
      return null;
    case 'campfire':
      // Passive: the protection it gives (`isProtected`) is there while the player stands on it.
      return null;
    case 'reroll': {
      if (!scene.ownTurn) return null;
      scene.events.push({ type: 'reroll', character: player.character, square: player.position });
      const value = rng.int(1, scene.diceSides);
      scene.events.push({ type: 'roll', character: player.character, value, sides: scene.diceSides });
      // Like any roll: reaching or passing the last square finishes.
      return { to: Math.min(player.position + value, scene.map.squares), reason: 'dice' };
    }
    default:
      return null;
  }
}

function moveTo(scene: Scene, player: Mutable<PlayerState>, to: number, reason: MoveReason): void {
  scene.events.push({ type: 'move', character: player.character, from: player.position, to, reason });
  player.position = to;
}

function finish(scene: Scene, player: Mutable<PlayerState>): void {
  const place = scene.players.filter((p) => p.place !== null).length + 1;
  player.place = place;
  scene.events.push({ type: 'finish', character: player.character, place });
}

/**
 * Moves a player to `to` (a dice roll or a push), then resolves the square they land on.
 * Reaching or passing the last square finishes. Snakes, ladders and special squares can chain,
 * up to MAX_CHAIN_EFFECTS for this one arrival.
 */
export function arrive(scene: Scene, player: Mutable<PlayerState>, to: number, reason: MoveReason, rng: Rng): void {
  const { map } = scene;
  if (to >= map.squares) {
    moveTo(scene, player, map.squares, reason);
    finish(scene, player);
    return;
  }
  moveTo(scene, player, to, reason);

  let triggered = 0;
  for (;;) {
    const effect = effectAt(map, player.position);
    if (!effect) return;
    if (triggered >= MAX_CHAIN_EFFECTS) {
      scene.events.push({ type: 'chain_limit', character: player.character, position: player.position });
      return;
    }
    triggered += 1;
    const result = resolveEffect(effect, scene, player, rng);
    if (!result || result.to === player.position) return;
    moveTo(scene, player, result.to, result.reason);
    if (player.position >= map.squares) {
      finish(scene, player);
      return;
    }
  }
}

/**
 * The game ends when at most one player has not finished (a cannon shot can finish several at
 * once). The player left takes the last place. Adds the `game_over` event and returns true if the
 * game is over.
 */
export function endIfOver(scene: Scene): boolean {
  const unfinished = scene.players.filter((p) => p.place === null);
  if (unfinished.length > 1) return false;
  const last = unfinished[0];
  if (last) last.place = scene.players.length;
  const ranked = [...scene.players].sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
  scene.events.push({ type: 'game_over', ranking: ranked.map((p) => p.character) });
  return true;
}

/** The turn comes to the player at `index`: an Energy Shield they had is gone. */
export function expireShield(scene: Scene, index: number): void {
  const player = scene.players[index];
  if (!player?.shielded) return;
  player.shielded = false;
  scene.events.push({ type: 'shield_down', character: player.character });
}

/**
 * The turn passes from the player at `from`: the next player who has not finished gets it, their Energy Shield
 * (if any) is gone, a Mud Puddle makes their die a D3, and their turn may start with a bonus. Changes the players of `scene` (and adds events to it).
 */
export function startNextTurn(
  settings: GameSettings,
  scene: Scene,
  from: number,
): { current: number; pending: PendingPick | null; turn: TurnState } {
  const current = nextUnfinished(scene.players, from);
  expireShield(scene, current);
  const next = scene.players[current];
  // A muddy player rolls a D3 this turn, and the mud is gone.
  let turn = freshTurn();
  if (next?.muddy) {
    next.muddy = false;
    scene.events.push({ type: 'mud_roll', character: next.character });
    turn = freshTurn(MUD_DICE_SIDES);
  }
  return { current, pending: next ? beginTurn(settings, next, scene.events) : null, turn };
}

/** Index of the next player (after `from`, in turn order) who has not finished. */
export function nextUnfinished(players: readonly PlayerState[], from: number): number {
  let next = from;
  do {
    next = (next + 1) % players.length;
  } while (players[next]?.place !== null);
  return next;
}
