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
};

export type ItemArtSize = 'large' | 'small';

export function itemSvg(item: ItemId, size: ItemArtSize): string {
  return ART[item][size];
}

/** The picture as an image address, for <img src>. */
export function itemImageUrl(item: ItemId, size: ItemArtSize): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemSvg(item, size))}`;
}
