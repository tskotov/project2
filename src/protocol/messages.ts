import { z } from 'zod';
import {
  CHARACTERS,
  ITEM_IDS,
  STASH_SIZE,
  type Action,
  type Character,
  type GameEvent,
  type GameSnapshot,
  type MapDef,
} from '../rules/index.js';

/**
 * The messages between a browser and the game server (JSON over a WebSocket). Both sides import this file,
 * so they cannot disagree about the shape of a message. Bump `PROTOCOL_VERSION` when a message changes in
 * a way an older page cannot understand: the server then tells the page to reload.
 */
export const PROTOCOL_VERSION = 1;

// ---------------------------------------------------------------------------------------------------
// Browser → server. Everything here comes from the network, so it is checked (zod) before it is used.
// ---------------------------------------------------------------------------------------------------

const characterSchema = z.enum(CHARACTERS);
const slot = z.number().int().min(0).max(STASH_SIZE - 1);

/** What a player asks for during a game (see `Action` in the rules). */
export const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('use_item'), slot, square: z.number().int().optional() }),
  z.strictObject({ type: z.literal('roll') }),
  z.strictObject({ type: z.literal('choose_roll'), keep: z.number().int().min(0).max(1) }),
  z.strictObject({ type: z.literal('dev_give_item'), item: z.enum(ITEM_IDS), replace: slot.optional() }),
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

export type RoomPhase = 'lobby' | 'playing' | 'finished';

export interface MemberInfo {
  readonly playerId: string;
  readonly name: string;
  readonly connected: boolean;
}

/** Everything the lobby shows. Sent whenever something in the room changes. */
export interface RoomInfo {
  readonly code: string;
  readonly phase: RoomPhase;
  readonly hostId: string;
  readonly mapId: string;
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
