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
};

export type ItemArtSize = 'large' | 'small';

export function itemSvg(item: ItemId, size: ItemArtSize): string {
  return ART[item][size];
}

/** The picture as an image address, for <img src>. */
export function itemImageUrl(item: ItemId, size: ItemArtSize): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemSvg(item, size))}`;
}
