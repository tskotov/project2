import { z } from 'zod';
import {
  CHARACTERS,
  ITEM_IDS,
  SETTING_LIMITS,
  STASH_SIZE,
  type Action,
  type Character,
  type GameEvent,
  type GameSettings,
  type GameSnapshot,
  type MapDef,
} from '../rules/index.js';

/**
 * The messages between a browser and the game server (JSON over a WebSocket). Both sides import this file,
 * so they cannot disagree about the shape of a message. Bump `PROTOCOL_VERSION` when a message changes in
 * a way an older page cannot understand: the server then tells the page to reload.
 */
export const PROTOCOL_VERSION = 4;

// ---------------------------------------------------------------------------------------------------
// Browser → server. Everything here comes from the network, so it is checked (zod) before it is used.
// ---------------------------------------------------------------------------------------------------

const characterSchema = z.enum(CHARACTERS);
const slot = z.number().int().min(0).max(STASH_SIZE - 1);
const itemSchema = z.enum(ITEM_IDS);

const setting = (key: keyof GameSettings) => z.number().int().min(SETTING_LIMITS[key].min).max(SETTING_LIMITS[key].max);
/** The settings of a game (see `GameSettings`): every value within its limits. */
export const settingsSchema = z.strictObject({
  startingItems: setting('startingItems'),
  bonusItems: setting('bonusItems'),
  bonusEvery: setting('bonusEvery'),
  firstBonusTurn: setting('firstBonusTurn'),
});

/** What a player asks for during a game (see `Action` in the rules). */
export const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('use_item'), slot, square: z.number().int().optional(), target: characterSchema.optional() }),
  z.strictObject({ type: z.literal('roll') }),
  z.strictObject({ type: z.literal('choose_roll'), keep: z.number().int().min(0).max(1) }),
  /** A bonus item: the item, or `null` for "none"; `replace` = the slot to empty when the stash is full. */
  z.strictObject({ type: z.literal('choose_item'), item: itemSchema.nullable(), replace: slot.optional() }),
  z.strictObject({ type: z.literal('dev_give_item'), item: itemSchema, replace: slot.optional() }),
]);
// The checked shape is exactly the rules' `Action` (this fails to compile if they drift apart).
const _actionMatches: (action: z.infer<typeof actionSchema>) => Action = (action) => action;
void _actionMatches;

export const clientMessageSchema = z.discriminatedUnion('type', [
  /** The first message on a connection. `token` is the player's secret identity (it brings them back after a reconnect). */
  z.strictObject({
    type: z.literal('hello'),
    protocol: z.number().int(),
    token: z.string().min(16).max(100),
    name: z.string().max(60),
  }),
  z.strictObject({ type: z.literal('set_name'), name: z.string().max(60) }),
  z.strictObject({ type: z.literal('create_room') }),
  z.strictObject({ type: z.literal('join_room'), code: z.string().min(1).max(12) }),
  z.strictObject({ type: z.literal('leave_room') }),
  /** The host sets the item settings of the game (in the lobby). */
  z.strictObject({ type: z.literal('set_settings'), settings: settingsSchema }),
  /**
   * Your starting items while the room is choosing them (`RoomInfo.picking`). Send it again whenever the choice
   * changes. `done: true` says the choice is final (it needs exactly `picking.count` items); whatever is missing when
   * the time runs out is chosen at random. Nobody else sees the choice before the game starts.
   */
  z.strictObject({ type: z.literal('start_items'), items: z.array(itemSchema).max(STASH_SIZE), done: z.boolean() }),
  /** The host picks the map (in the lobby). */
  z.strictObject({ type: z.literal('set_map'), mapId: z.string().min(1).max(100) }),
  /** The host sets a seat to a computer player or to empty (in the lobby). */
  z.strictObject({ type: z.literal('set_seat'), character: characterSchema, seat: z.enum(['ai', 'empty']) }),
  /** A player takes an empty seat (and leaves the one they had). */
  z.strictObject({ type: z.literal('sit'), character: characterSchema }),
  /** A player leaves their seat and only watches. */
  z.strictObject({ type: z.literal('stand') }),
  z.strictObject({ type: z.literal('start_game') }),
  z.strictObject({ type: z.literal('action'), action: actionSchema }),
  /** "I have shown everything up to batch `seq`": the server waits for this before the computer plays on. */
  z.strictObject({ type: z.literal('ack'), seq: z.number().int().min(0) }),
  /** The host takes everybody back to the lobby after a game. */
  z.strictObject({ type: z.literal('back_to_lobby') }),
  /** "Are you there?" The page asks when it comes back (a phone that slept): no `pong` means the connection is dead. */
  z.strictObject({ type: z.literal('ping') }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

// ---------------------------------------------------------------------------------------------------
// Server → browser.
// ---------------------------------------------------------------------------------------------------

export type SeatInfo =
  | { readonly kind: 'empty' }
  | { readonly kind: 'ai' }
  | { readonly kind: 'human'; readonly playerId: string };

export type RoomPhase = 'lobby' | 'picking' | 'playing' | 'finished';

export interface MemberInfo {
  readonly playerId: string;
  readonly name: string;
  readonly connected: boolean;
}

/** While the players choose their starting items (before the game): how many, how long is left, and who is done. */
export interface PickingInfo {
  /** How many items each player chooses. */
  readonly count: number;
  /** Seconds left when this was sent; the page counts down from there. */
  readonly secondsLeft: number;
  /** The players (ids) whose choice is final. What they chose stays secret. */
  readonly ready: readonly string[];
}

/** Everything the lobby shows. Sent whenever something in the room changes. */
export interface RoomInfo {
  readonly code: string;
  readonly phase: RoomPhase;
  readonly hostId: string;
  readonly mapId: string;
  readonly settings: GameSettings;
  /** Set while `phase` is `picking`. */
  readonly picking: PickingInfo | null;
  readonly seats: Readonly<Record<Character, SeatInfo>>;
  readonly members: readonly MemberInfo[];
}

/** What happened in one step of a game, in order, and the game after it. The pages replay `events` as animations. */
export interface Batch {
  /** 1, 2, 3 … in the order the server played the steps. */
  readonly seq: number;
  readonly events: readonly GameEvent[];
  readonly state: GameSnapshot;
}

export type ErrorCode =
  | 'bad_message'
  | 'protocol_mismatch'
  | 'not_in_room'
  | 'no_such_room'
  | 'room_full'
  | 'not_host'
  | 'not_allowed'
  | 'illegal_action'
  | 'rate_limited'
  | 'server_error';

export type ServerMessage =
  /** The answer to `hello`: who you are, and the maps this server plays. */
  | {
      readonly type: 'welcome';
      readonly protocol: number;
      readonly playerId: string;
      readonly name: string;
      readonly maps: readonly MapDef[];
      /** The server allows the developer shortcuts (`dev_give_item`). */
      readonly dev: boolean;
    }
  | { readonly type: 'room'; readonly room: RoomInfo }
  | { readonly type: 'left_room' }
  /** The answer to `ping`. */
  | { readonly type: 'pong' }
  /**
   * A game starts, or you join one that is running: the whole game as it is now. Reply with `ack` for `seq`
   * once the board is shown. `controls` are the characters you play.
   */
  | {
      readonly type: 'game_start';
      readonly mapId: string;
      readonly seq: number;
      readonly state: GameSnapshot;
      readonly controls: readonly Character[];
    }
  | ({ readonly type: 'batch' } & Batch)
  | { readonly type: 'error'; readonly code: ErrorCode; readonly message: string };
