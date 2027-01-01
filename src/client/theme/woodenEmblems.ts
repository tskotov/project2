import type { SquareKind } from '../../rules/index.js';

/**
 * The pictures painted on the squares of the wooden theme: flat, hand-painted shapes with a dark brown
 * outline, 100 x 100 units. They are loaded as images, so each one must be strict XML (a test checks).
 */

const INK = '#3a2412';

const svg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${body}</svg>`;

const shape = (d: string, fill: string, width = 4): string =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;

/** A left arrow: the Min Square pushes you back. */
const BACK = svg(
  shape('M84 36 L54 36 L54 18 L16 50 L54 82 L54 64 L84 64 Z', '#e8742a') +
    `<path d="M60 40 L82 40" stroke="#ffb066" stroke-width="4" stroke-linecap="round"/>`,
);

/** A sad face: "womp womp", the sad trombone. */
const SAD_FACE = svg(
  `<circle cx="50" cy="50" r="38" fill="#a98bd8" stroke="${INK}" stroke-width="4"/>` +
    `<path d="M26 36 L42 44 M74 36 L58 44" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>` +
    `<circle cx="36" cy="52" r="4.5" fill="${INK}"/><circle cx="64" cy="52" r="4.5" fill="${INK}"/>` +
    `<path d="M33 74 Q50 56 67 74" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>` +
    shape('M72 56 Q78 66 72 72 Q66 66 72 56Z', '#9fdcff', 3),
);

/** A mouse hole. */
const MOUSE_HOLE = svg(
  `<ellipse cx="50" cy="82" rx="38" ry="8" fill="#000000" opacity="0.18"/>` +
    shape('M16 80 L16 54 Q16 20 50 20 Q84 20 84 54 L84 80 Z', '#2e1a0e', 4.5) +
    `<path d="M22 78 L22 54 Q22 28 50 28" fill="none" stroke="#7a4a26" stroke-width="5" stroke-linecap="round"/>` +
    `<ellipse cx="50" cy="78" rx="30" ry="5" fill="#140a04"/>`,
);

/** A gold medal with a star: the finish. */
const MEDAL = svg(
  `<circle cx="50" cy="50" r="38" fill="#f6c945" stroke="${INK}" stroke-width="4"/>` +
    `<circle cx="50" cy="50" r="29" fill="none" stroke="#c9961e" stroke-width="3"/>` +
    shape('M50 22 L58 41 L79 43 L63 57 L68 78 L50 67 L32 78 L37 57 L21 43 L42 41 Z', '#fff3b0', 3.5),
);

/** A green arrow: go! */
const GO = svg(shape('M14 36 L48 36 L48 18 L86 50 L48 82 L48 64 L14 64 Z', '#5fae4b') + `<path d="M20 42 L44 42" stroke="#a6dc8e" stroke-width="4" stroke-linecap="round"/>`);

/** A wooden ladder. */
const LADDER = svg(
  `<rect x="24" y="8" width="12" height="84" rx="3" fill="#b6733a" stroke="${INK}" stroke-width="3.5"/>` +
    `<rect x="64" y="8" width="12" height="84" rx="3" fill="#b6733a" stroke="${INK}" stroke-width="3.5"/>` +
    [20, 40, 60, 80].map((y) => `<rect x="36" y="${y - 4}" width="28" height="8" rx="2" fill="#d8924d" stroke="${INK}" stroke-width="3"/>`).join(''),
);

/** A snake. */
const SNAKE = svg(
  `<path d="M26 84 C26 60 76 68 74 46 C72 28 46 28 44 40" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/>` +
    `<path d="M26 84 C26 60 76 68 74 46 C72 28 46 28 44 40" fill="none" stroke="#3ca35a" stroke-width="13" stroke-linecap="round"/>` +
    `<path d="M30 78 C32 66 60 66 66 56" fill="none" stroke="#8fe0a4" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>` +
    `<ellipse cx="44" cy="34" rx="14" ry="11" fill="#3ca35a" stroke="${INK}" stroke-width="3.5"/>` +
    `<circle cx="39" cy="31" r="3.4" fill="#fff"/><circle cx="49" cy="31" r="3.4" fill="#fff"/>` +
    `<circle cx="39.6" cy="31.4" r="1.6" fill="${INK}"/><circle cx="49.6" cy="31.4" r="1.6" fill="${INK}"/>` +
    `<path d="M44 44 L44 52 M44 52 L40 57 M44 52 L48 57" fill="none" stroke="#d6362b" stroke-width="2.6" stroke-linecap="round"/>`,
);

/** A die with a circle of arrows around it: roll again. */
const REROLL = svg(
  `<circle cx="50" cy="50" r="38" fill="#cfeacb" stroke="${INK}" stroke-width="4"/>` +
    `<path d="M24 50 A26 26 0 0 1 70 32" fill="none" stroke="#2f9e57" stroke-width="7" stroke-linecap="round"/>` +
    shape('M60 20 L78 31 L62 43Z', '#2f9e57', 3) +
    `<path d="M76 50 A26 26 0 0 1 30 68" fill="none" stroke="#2f9e57" stroke-width="7" stroke-linecap="round"/>` +
    shape('M40 80 L22 69 L38 57Z', '#2f9e57', 3) +
    `<rect x="36" y="36" width="28" height="28" rx="6" fill="#ffffff" stroke="${INK}" stroke-width="3.2" transform="rotate(12 50 50)"/>` +
    `<g transform="rotate(12 50 50)" fill="${INK}"><circle cx="43" cy="43" r="2.8"/><circle cx="57" cy="43" r="2.8"/><circle cx="50" cy="50" r="2.8"/><circle cx="43" cy="57" r="2.8"/><circle cx="57" cy="57" r="2.8"/></g>`,
);

/** A wrapped present with a ribbon and a bow: the Gift Box. */
const GIFT = svg(
  `<ellipse cx="50" cy="88" rx="38" ry="6" fill="#000000" opacity="0.18"/>` +
    `<rect x="18" y="46" width="64" height="40" rx="4" fill="#e0566b" stroke="${INK}" stroke-width="4"/>` +
    `<rect x="12" y="34" width="76" height="16" rx="4" fill="#f27b8e" stroke="${INK}" stroke-width="4"/>` +
    `<rect x="44" y="34" width="12" height="52" fill="#ffd85a" stroke="${INK}" stroke-width="3.5"/>` +
    shape('M50 34 C30 8 10 22 34 34 Z', '#ffd85a', 3.5) +
    shape('M50 34 C70 8 90 22 66 34 Z', '#ffd85a', 3.5) +
    `<circle cx="50" cy="33" r="5.5" fill="#f5b800" stroke="${INK}" stroke-width="3"/>` +
    `<path d="M24 56 L24 78" stroke="#ff9aa8" stroke-width="4" stroke-linecap="round"/>`,
);

/** A whirlpool of sand with a few bubbles: the Quicksand. */
const QUICKSAND = svg(
  `<circle cx="50" cy="50" r="38" fill="#d9b56a" stroke="${INK}" stroke-width="4"/>` +
    `<circle cx="50" cy="50" r="28" fill="#c79a4a" stroke="#a9792f" stroke-width="2.5"/>` +
    `<path d="M50 50 C50 44 58 44 58 50 C58 60 42 60 42 48 C42 34 62 32 66 46 C70 62 52 72 38 64 C26 56 28 36 42 28" fill="none" stroke="#7a4f1c" stroke-width="5" stroke-linecap="round"/>` +
    `<circle cx="70" cy="30" r="5" fill="#f3e2b0" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="28" cy="66" r="4" fill="#f3e2b0" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="76" cy="60" r="3" fill="#f3e2b0" stroke="${INK}" stroke-width="2"/>`,
);

/** A small fire on crossed logs, in a ring of stones: the Campfire. */
const CAMPFIRE = svg(
  `<ellipse cx="50" cy="84" rx="38" ry="7" fill="#000000" opacity="0.18"/>` +
    [18, 32, 68, 82].map((x, i) => `<ellipse cx="${x}" cy="${i % 3 === 0 ? 82 : 86}" rx="8" ry="6" fill="#9a958a" stroke="${INK}" stroke-width="3"/>`).join('') +
    `<rect x="16" y="68" width="68" height="11" rx="5" fill="#8a5a2b" stroke="${INK}" stroke-width="3.5" transform="rotate(-12 50 74)"/>` +
    `<rect x="16" y="68" width="68" height="11" rx="5" fill="#a36a33" stroke="${INK}" stroke-width="3.5" transform="rotate(12 50 74)"/>` +
    shape('M50 14 C62 30 76 42 70 58 C66 70 34 70 30 58 C26 44 42 38 50 14 Z', '#f58a2a', 4) +
    shape('M50 38 C58 48 62 54 58 62 C55 68 45 68 42 62 C39 54 46 48 50 38 Z', '#ffd45a', 3),
);

/** A badge with a question mark: a square that is not working yet. */
const MYSTERY = svg(
  `<circle cx="50" cy="50" r="38" fill="#e6c27a" stroke="${INK}" stroke-width="4"/>` +
    `<path d="M36 40 Q36 24 50 24 Q64 24 64 38 Q64 46 52 52 L52 60" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="52" cy="75" r="5" fill="${INK}"/>`,
);

/**
 * The emblem of every kind of square. `Record<SquareKind, ...>` means a new kind of square does not
 * compile until it has an entry here (use MYSTERY while its picture is not made).
 */
export const WOODEN_EMBLEMS: Readonly<Record<SquareKind, string | null>> = {
  start: GO,
  finish: MEDAL,
  plain: null,
  ladder: LADDER,
  snake: SNAKE,
  min: BACK,
  womp_womp: SAD_FACE,
  mice: MOUSE_HOLE,
  gift_box: GIFT,
  quicksand: QUICKSAND,
  campfire: CAMPFIRE,
  little_story: MYSTERY,
  helper: MYSTERY,
  good_or_bad: MYSTERY,
  the_x: MYSTERY,
  reroll: REROLL,
  tell_a_joke: MYSTERY,
  miss_a_turn: MYSTERY,
  swap_with_loser: MYSTERY,
};
