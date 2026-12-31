import type { ItemId } from '../rules/index.js';

/** What the player reads about an item. (Texts are English for now; languages come later.) */
export interface ItemInfo {
  readonly name: string;
  readonly description: string;
}

export const ITEM_INFO: Readonly<Record<ItemId, ItemInfo>> = {
  lucky_eight: {
    name: 'Lucky Eight',
    description: 'Roll an eight-sided die (1 to 8) instead of the usual six-sided one this turn. Use it before you roll.',
  },
  timos_cannon: {
    name: "Timo's Cannon",
    description:
      "Pick a square with a player on it, and BOOM! Everybody standing there (you too, if you are there) is blasted back 1 to 3 squares. Timo promises it was an accident. Every time. Use it before you roll.",
  },
  energy_shield: {
    name: 'Energy Shield',
    description:
      "Wraps you in a bubble of energy. Until your next turn, items used by other players cannot target you: a cannon shot hits everybody else on your square, but not you. Your own moves and squares still work as usual. Use it before you roll.",
  },
  double_roll: {
    name: 'Double Roll',
    description:
      'Roll the dice twice, look at both rolls, and keep the one you like better. Use it before you roll. (Click the die you want, or press 1 or 2.)',
  },
};

const INK = '#2a2233';

/** The number 8, drawn with two circles (no font needed). */
const eight = (cx: number, top: number, small: number, big: number, stroke: number): string =>
  `<circle cx="${cx}" cy="${top}" r="${small}" fill="none" stroke="${INK}" stroke-width="${stroke}"/>` +
  `<circle cx="${cx}" cy="${top + small + big - stroke / 2}" r="${big}" fill="none" stroke="${INK}" stroke-width="${stroke}"/>`;

/** A die seen face-on: the front triangle and the three faces around it. `r` is the radius of the hexagon outline. */
function eightSidedDie(cx: number, cy: number, r: number, stroke: number): string {
  const w = r * 0.866; // half the width of a hexagon with a pointy top
  const pts = {
    top: [cx, cy - r],
    upRight: [cx + w, cy - r / 2],
    lowRight: [cx + w, cy + r / 2],
    bottom: [cx, cy + r],
    lowLeft: [cx - w, cy + r / 2],
    upLeft: [cx - w, cy - r / 2],
  } as const;
  const tri = (a: readonly number[], b: readonly number[], c: readonly number[], fill: string): string =>
    `<path d="M${a[0]} ${a[1]} L${b[0]} ${b[1]} L${c[0]} ${c[1]}Z" fill="${fill}" stroke="${INK}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
  return (
    tri(pts.top, pts.upRight, pts.lowRight, '#f2b03a') +
    tri(pts.lowRight, pts.bottom, pts.lowLeft, '#d98c1f') +
    tri(pts.lowLeft, pts.upLeft, pts.top, '#f7c551') +
    tri(pts.top, pts.lowRight, pts.lowLeft, '#ffdf7e')
  );
}

const sparkle = (x: number, y: number, s: number): string =>
  `<path d="M${x} ${y - s} L${x + s * 0.28} ${y - s * 0.28} L${x + s} ${y} L${x + s * 0.28} ${y + s * 0.28} L${x} ${y + s} L${x - s * 0.28} ${y + s * 0.28} L${x - s} ${y} L${x - s * 0.28} ${y - s * 0.28}Z" fill="#ffffff" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;

/** A puff of smoke: three overlapping circles. */
const puff = (x: number, y: number, r: number): string =>
  `<g fill="#f4f1ee" stroke="${INK}" stroke-width="1.6">` +
  `<circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x + r * 0.9}" cy="${y + r * 0.3}" r="${r * 0.7}"/><circle cx="${x - r * 0.8}" cy="${y + r * 0.5}" r="${r * 0.6}"/></g>`;

/** A six-sided die seen from above, turned by `rotation` degrees. `pips` are cells of the 3 x 3 grid (column, row). */
function die(cx: number, cy: number, size: number, rotation: number, fill: string, pipColor: string, pips: readonly (readonly [number, number])[]): string {
  const dots = pips
    .map(([col, row]) => `<circle cx="${cx + (col - 1) * size * 0.27}" cy="${cy + (row - 1) * size * 0.27}" r="${size * 0.075}" fill="${pipColor}"/>`)
    .join('');
  return (
    `<g transform="rotate(${rotation} ${cx} ${cy})">` +
    `<rect x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" rx="${size * 0.2}" fill="${fill}" stroke="${INK}" stroke-width="${size * 0.06}" stroke-linejoin="round"/>` +
    `<rect x="${cx - size / 2 + size * 0.08}" y="${cy - size / 2 + size * 0.08}" width="${size * 0.84}" height="${size * 0.3}" rx="${size * 0.12}" fill="#ffffff" opacity="0.22"/>` +
    dots +
    `</g>`
  );
}

const ART: Readonly<Record<ItemId, { large: string; small: string }>> = {
  lucky_eight: {
    // Big picture: a card with a golden eight-sided die and sparkles.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6f0ff"/><stop offset="1" stop-color="#bcd3f5"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#8fa9d6" stroke-width="2"/>` +
      `<ellipse cx="50" cy="90" rx="26" ry="4" fill="#25303f" opacity="0.18"/>` +
      eightSidedDie(50, 50, 38, 2.6) +
      `<path d="M30 30 L47 21 L45 28 L33 36Z" fill="#ffffff" opacity="0.55"/>` +
      eight(50, 46, 5.4, 6.8, 3.6) +
      sparkle(84, 17, 9) +
      sparkle(15, 82, 6) +
      `</svg>`,
    // Small icon: no card, bolder lines, so it stays readable at 24 px.
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      eightSidedDie(12, 12, 10.5, 1.7) +
      eight(12, 9.2, 1.9, 2.4, 1.5) +
      `</svg>`,
  },
  timos_cannon: {
    // Big picture: a toy cannon on a warm card, with the ball already flying and a puff of smoke.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0dd"/><stop offset="1" stop-color="#f7c9a0"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#d99a6c" stroke-width="2"/>` +
      `<ellipse cx="46" cy="90" rx="30" ry="4" fill="#3f2a1a" opacity="0.18"/>` +
      // wooden carriage, then the barrel (tilted up to the right), then the wheel in front
      `<path d="M24 64 L66 64 L62 78 L28 78Z" fill="#a8693a" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
      `<g transform="rotate(-28 46 56)">` +
      `<rect x="26" y="45" width="50" height="22" rx="7" fill="#56657a" stroke="${INK}" stroke-width="2.6"/>` +
      `<rect x="70" y="42" width="9" height="28" rx="4" fill="#2f3a4a" stroke="${INK}" stroke-width="2.6"/>` +
      `<rect x="32" y="49" width="30" height="4" rx="2" fill="#ffffff" opacity="0.45"/>` +
      `<circle cx="24" cy="56" r="7" fill="#2f3a4a" stroke="${INK}" stroke-width="2.6"/>` +
      // a little white T on the barrel, for Timo
      `<rect x="54" y="55" width="13" height="3.4" rx="1.2" fill="#ffffff"/><rect x="58.8" y="55" width="3.4" height="8" rx="1.2" fill="#ffffff"/>` +
      `</g>` +
      `<circle cx="42" cy="72" r="15" fill="#c78443" stroke="${INK}" stroke-width="2.6"/>` +
      `<g stroke="${INK}" stroke-width="2.2" stroke-linecap="round"><path d="M42 59 L42 85"/><path d="M29 72 L55 72"/><path d="M33 63 L51 81"/><path d="M51 63 L33 81"/></g>` +
      `<circle cx="42" cy="72" r="4.2" fill="#f2cf8d" stroke="${INK}" stroke-width="2"/>` +
      puff(79, 33, 6) +
      puff(88, 24, 4.6) +
      `<circle cx="90" cy="13" r="5.6" fill="#2f3a4a" stroke="${INK}" stroke-width="2.2"/>` +
      `<circle cx="88.4" cy="11.2" r="1.6" fill="#ffffff" opacity="0.7"/>` +
      sparkle(11, 14, 6) +
      `</svg>`,
    // Small icon: bold shapes only, readable at 24 px.
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<path d="M5 15 L15 15 L14 20 L6 20Z" fill="#a8693a" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<g transform="rotate(-30 11 13)"><rect x="3" y="9.5" width="16" height="7" rx="2.5" fill="#56657a" stroke="${INK}" stroke-width="1.6"/>` +
      `<rect x="17" y="8.5" width="3.4" height="9" rx="1.5" fill="#2f3a4a" stroke="${INK}" stroke-width="1.4"/></g>` +
      `<circle cx="10" cy="18" r="4.6" fill="#c78443" stroke="${INK}" stroke-width="1.6"/>` +
      `<circle cx="10" cy="18" r="1.3" fill="#f2cf8d"/>` +
      `<circle cx="20" cy="4.6" r="2.8" fill="#2f3a4a" stroke="${INK}" stroke-width="1.4"/>` +
      `</svg>`,
  },
  energy_shield: {
    // Big picture: a glowing blue shield with a lightning bolt, on a pale teal card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs>` +
      `<linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4fbff"/><stop offset="1" stop-color="#a9e3f2"/></linearGradient>` +
      `<linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6f4ff"/><stop offset="1" stop-color="#2fa8e0"/></linearGradient>` +
      `<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#7fe3ff" stop-opacity="0.75"/><stop offset="1" stop-color="#7fe3ff" stop-opacity="0"/></radialGradient>` +
      `</defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#6fbcd0" stroke-width="2"/>` +
      `<circle cx="50" cy="52" r="44" fill="url(#glow)"/>` +
      `<path d="M50 9 L83 21 L83 50 Q83 77 50 92 Q17 77 17 50 L17 21 Z" fill="url(#plate)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M50 18 L75 27 L75 49 Q75 70 50 82 Q25 70 25 49 L25 27 Z" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" opacity="0.8"/>` +
      `<path d="M29 30 L46 24 L46 70 Q32 60 29 46 Z" fill="#ffffff" opacity="0.3"/>` +
      `<path d="M56 26 L37 54 L48 54 L43 76 L65 46 L52 46 Z" fill="#ffe14a" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>` +
      sparkle(86, 14, 8) +
      sparkle(13, 84, 6) +
      `</svg>`,
    // Small icon: the shield and the bolt, bold, readable at 24 px.
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<path d="M12 2.2 L20 5 L20 12 Q20 18.5 12 22 Q4 18.5 4 12 L4 5 Z" fill="#4cc2f0" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<path d="M7 6.6 L11 5.2 L11 17 Q8 15 7 11 Z" fill="#ffffff" opacity="0.35"/>` +
      `<path d="M13.4 6.2 L8.6 13 L11.4 13 L10.2 18.4 L15.6 11 L12.6 11 Z" fill="#ffe14a" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>` +
      `</svg>`,
  },
  double_roll: {
    // Big picture: two dice, a red one behind a white one, on a lavender card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3ecff"/><stop offset="1" stop-color="#cdbaf5"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#a68fd6" stroke-width="2"/>` +
      `<ellipse cx="50" cy="90" rx="32" ry="4" fill="#3a2a5a" opacity="0.16"/>` +
      die(36, 60, 44, -14, '#e8534a', '#ffffff', [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) +
      die(64, 44, 44, 12, '#ffffff', '#2a2233', [[0, 0], [1, 1], [2, 2]]) +
      sparkle(86, 14, 8) +
      sparkle(14, 16, 6) +
      `</svg>`,
    // Small icon: two dice, bold, readable at 24 px.
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      die(9, 15, 13, -10, '#e8534a', '#ffffff', [[0, 0], [1, 1], [2, 2]]) +
      die(15.5, 9, 13, 10, '#ffffff', '#2a2233', [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) +
      `</svg>`,
  },
};

export type ItemArtSize = 'large' | 'small';

export function itemSvg(item: ItemId, size: ItemArtSize): string {
  return ART[item][size];
}

/** The picture as an image address, for <img src>. */
export function itemImageUrl(item: ItemId, size: ItemArtSize): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemSvg(item, size))}`;
}
