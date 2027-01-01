import { QUICKSAND_ESCAPE, SPECIAL_TYPES, rowCount, squareKind, type MapDef, type SquareKind } from '../rules/index.js';

/** What the player reads about a square. (Texts are English for now; languages come later.) */
export interface SquareDescription {
  /** The kind of square, for example "Min Square". */
  readonly name: string;
  /** What happens, and where it leads (for ladders and snakes). */
  readonly text: string;
}

/** Where a ladder or snake on this square leads, or null. */
interface Context {
  readonly to: number | null;
}

/**
 * Every kind of square has a description. This is a `Record` over all the kinds, so adding a new
 * kind (a new special square type, for example) without writing its description does not compile.
 */
export const SQUARE_INFO: Readonly<Record<SquareKind, (context: Context) => SquareDescription>> = {
  start: () => ({ name: 'Start', text: 'Everybody starts here. Roll the dice to set off!' }),
  finish: () => ({
    name: 'Finish',
    text: 'Reach or pass this square to finish the game. You do not need an exact roll.',
  }),
  plain: () => ({ name: 'Plain square', text: 'Nothing special happens here.' }),
  ladder: ({ to }) => ({ name: 'Ladder', text: `Stop here and climb up${to === null ? '' : ` to square ${to}`}.` }),
  snake: ({ to }) => ({
    name: 'Snake',
    text: `Stop here and the snake carries you down${to === null ? '' : ` to square ${to}`}.`,
  }),
  min: () => ({ name: 'Min Square', text: 'Stop here and you are moved back 1 to 3 squares, picked at random.' }),
  womp_womp: () => ({ name: 'Womp Womp', text: 'Stop here and you are sent all the way back to the start.' }),
  reroll: () => ({
    name: 'Reroll',
    text: 'Stop here during your own turn and you roll the dice again right away, and move on from here. (A cannon shot that pushes you here does not count.)',
  }),
  mice: () => ({
    name: 'Mice Square',
    text: 'A cheeky mouse lives here. Stop on it and the mouse steals one of your items, picked at random. No items? The mouse leaves disappointed.',
  }),
  gift_box: () => ({
    name: 'Gift Box',
    text: 'Stop here during your own turn and open the box: you choose one item of this map, or take nothing. (A cannon shot that pushes you here does not count.)',
  }),
  quicksand: () => ({
    name: 'Quicksand',
    text: `Stop here and you sink: you are stuck until you roll ${QUICKSAND_ESCAPE} or more on one of your own turns. Then you move by the whole roll. A cannon shot that pushes you away pulls you out too.`,
  }),
  campfire: () => ({
    name: 'Campfire',
    text: "A cosy, safe spot. While you stand here, other players' items cannot target you (a cannon shot misses you) and nobody can swap places with you. Nothing else happens.",
  }),
  // Not in the game yet: a map can already have them, but nothing happens when you stop on them.
  little_story: () => ({
    name: 'Little Story',
    text: 'Coming soon: you get a story to read and keep in your story collection. Nothing happens yet.',
  }),
  helper: () => ({
    name: 'The Helper',
    text: 'Coming soon: the player closest to the start gets a power-up. Nothing happens yet.',
  }),
  good_or_bad: () => ({
    name: 'Good or Bad',
    text: 'Coming soon: something good or something bad happens (50/50), and special items are found here. Nothing happens yet.',
  }),
  the_x: () => ({
    name: 'The X',
    text: 'Coming soon: a random outcome, from a big step back to staying where you are. Nothing happens yet.',
  }),
  tell_a_joke: () => ({
    name: 'Tell Me a Joke',
    text: 'Coming soon: you tell a joke and the others vote on it. Nothing happens yet.',
  }),
  miss_a_turn: () => ({ name: 'Miss a Turn', text: 'Coming soon: you miss your next turn. Nothing happens yet.' }),
  swap_with_loser: () => ({
    name: 'Swap with Loser',
    text: 'Coming soon: you swap places with the player closest to the start. Nothing happens yet.',
  }),
};

/** The description of a square of this map (0 = the start). */
export function describeSquare(map: MapDef, square: number): SquareDescription {
  const kind = squareKind(map, square);
  const to =
    kind === 'ladder'
      ? (map.ladders.find((l) => l.from === square)?.to ?? null)
      : kind === 'snake'
        ? (map.snakes.find((s) => s.from === square)?.to ?? null)
        : null;
  return SQUARE_INFO[kind]({ to });
}

/** One kind of square that a map has, and how many of them. */
export interface MapFeature {
  readonly kind: SquareKind;
  readonly name: string;
  /** What it does (the same text as the hover description, without a target square). */
  readonly text: string;
  readonly count: number;
}

export interface MapSummary {
  readonly squares: number;
  /** For example "7 × 7 spiral". */
  readonly size: string;
  /** Every kind of square the map has apart from plain squares, the start and the finish. */
  readonly features: readonly MapFeature[];
}

/** The order the kinds are listed in: ladders, snakes, then the special squares. */
const FEATURE_ORDER: readonly SquareKind[] = ['ladder', 'snake', ...SPECIAL_TYPES];

/**
 * What is on a map, worked out from the map itself (every square is asked what it is), so a new map
 * or a new kind of square shows up without anyone updating a list.
 */
export function summarizeMap(map: MapDef): MapSummary {
  const counts = new Map<SquareKind, number>();
  for (let square = 1; square < map.squares; square++) {
    const kind = squareKind(map, square);
    if (kind !== 'plain') counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const features = FEATURE_ORDER.flatMap((kind): MapFeature[] => {
    const count = counts.get(kind);
    if (!count) return [];
    const { name, text } = SQUARE_INFO[kind]({ to: null });
    return [{ kind, name, text, count }];
  });
  return {
    squares: map.squares,
    size: `${map.layout.columns} × ${rowCount(map)} ${map.layout.type}`,
    features,
  };
}
