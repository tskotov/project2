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
  tiny_three: {
    name: 'Tiny Three',
    description:
      'Roll a three-sided die (1 to 3) instead of the usual six-sided one this turn. Slow, but safe when a snake is close. Use it before you roll. (It cannot get you out of quicksand, so you cannot use it there.)',
  },
  snake_charm: {
    name: 'Snake Charm',
    description:
      'Play a tune: the next snake you land on does nothing, and you stay where you are. The charm stays until a snake tries to bite you. Use it before you roll.',
  },
  mud_puddle: {
    name: 'Mud Puddle',
    description:
      'Pick another player and splat! Their next roll is a three-sided die (1 to 3). They can shrug it off by using a Lucky Eight, and an Energy Shield or a campfire keeps you from hitting them. Use it before you roll.',
  },
  sticky_fingers: {
    name: 'Sticky Fingers',
    description:
      'Pick another player who holds an item and snatch one of them, picked at random. It goes into your stash and you can use it from your next turn. An Energy Shield or a campfire keeps you from picking a player. Use it before you roll.',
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
  tiny_three: {
    // Big picture: a small white die with a big 3, on a pale green card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecfae8"/><stop offset="1" stop-color="#b7e0a8"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#86b978" stroke-width="2"/>` +
      `<ellipse cx="50" cy="88" rx="26" ry="4" fill="#27402a" opacity="0.16"/>` +
      `<g transform="rotate(-8 50 50)">` +
      `<rect x="24" y="24" width="52" height="52" rx="11" fill="#ffffff" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>` +
      `<rect x="28" y="28" width="44" height="14" rx="6" fill="#dff3d8" opacity="0.7"/>` +
      `<path d="M37 37 Q50 28 60 37 Q67 46 50 51 Q68 55 60 65 Q50 74 37 65" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
      `</g>` +
      `<rect x="61" y="66" width="28" height="15" rx="6" fill="#4fa95a" stroke="${INK}" stroke-width="2.4"/>` +
      `<path d="M66 73.5 L70 73.5 M75 73.5 L85 73.5" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>` +
      sparkle(85, 16, 8) +
      sparkle(14, 84, 6) +
      `</svg>`,
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<g transform="rotate(-8 12 12)"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="#ffffff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
      `<path d="M8 8 Q12 5.2 15.5 8 Q17.5 11 12 12 Q17.5 13 15.5 16 Q12 18.8 8 16" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g>` +
      `</svg>`,
  },
  snake_charm: {
    // Big picture: a snake rising out of a basket to a flute's tune, on a warm yellow card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8d8"/><stop offset="1" stop-color="#f1d88a"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#d2b85e" stroke-width="2"/>` +
      `<ellipse cx="50" cy="90" rx="30" ry="4" fill="#4a3a14" opacity="0.18"/>` +
      `<path d="M30 66 L70 66 L66 90 L34 90 Z" fill="#c78443" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M33 74 L68 74 M34.5 82 L65.5 82" stroke="#8a5a26" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M50 68 C34 60 66 52 50 42 C42 36 52 28 56 24" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>` +
      `<path d="M50 68 C34 60 66 52 50 42 C42 36 52 28 56 24" fill="none" stroke="#3ca35a" stroke-width="8.4" stroke-linecap="round"/>` +
      `<ellipse cx="58" cy="20" rx="9" ry="7.5" transform="rotate(-20 58 20)" fill="#3ca35a" stroke="${INK}" stroke-width="2.6"/>` +
      `<circle cx="55" cy="17.5" r="2.2" fill="#ffffff"/><circle cx="61" cy="17" r="2.2" fill="#ffffff"/>` +
      `<circle cx="55.4" cy="17.8" r="1" fill="${INK}"/><circle cx="61.4" cy="17.3" r="1" fill="${INK}"/>` +
      `<g transform="rotate(-24 20 40)"><rect x="6" y="36" width="28" height="7" rx="3.5" fill="#8a5a26" stroke="${INK}" stroke-width="2.4"/>` +
      `<circle cx="14" cy="39.5" r="1.5" fill="${INK}"/><circle cx="20" cy="39.5" r="1.5" fill="${INK}"/><circle cx="26" cy="39.5" r="1.5" fill="${INK}"/></g>` +
      `<path d="M78 40 L78 28 L86 26 L86 38" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="75.5" cy="40.5" r="3.4" fill="${INK}"/><circle cx="83.5" cy="38.5" r="3.4" fill="${INK}"/>` +
      `</svg>`,
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<path d="M5 15 L19 15 L17.5 22 L6.5 22 Z" fill="#c78443" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<path d="M12 16 C6 14 17 11.5 12 8.5 C9.5 7 12 4.4 13.4 3.6" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M12 16 C6 14 17 11.5 12 8.5 C9.5 7 12 4.4 13.4 3.6" fill="none" stroke="#3ca35a" stroke-width="2.8" stroke-linecap="round"/>` +
      `<circle cx="14.2" cy="3.6" r="2.4" fill="#3ca35a" stroke="${INK}" stroke-width="1.4"/>` +
      `</svg>`,
  },
  mud_puddle: {
    // Big picture: a puddle of brown mud with bubbles and a splash, on a sandy card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6ebdc"/><stop offset="1" stop-color="#dcbf9d"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#bd9a72" stroke-width="2"/>` +
      `<path d="M14 66 C10 52 28 44 40 48 C48 40 66 42 72 52 C88 50 92 66 82 74 C74 84 50 86 36 82 C22 82 16 76 14 66 Z" fill="#7a4f2b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M24 62 C26 56 34 54 40 56" fill="none" stroke="#a8763f" stroke-width="3.4" stroke-linecap="round"/>` +
      `<circle cx="58" cy="64" r="6" fill="#9a6a3a" stroke="${INK}" stroke-width="2.2"/>` +
      `<circle cx="72" cy="70" r="3.6" fill="#9a6a3a" stroke="${INK}" stroke-width="2"/>` +
      `<circle cx="38" cy="72" r="4.2" fill="#9a6a3a" stroke="${INK}" stroke-width="2"/>` +
      `<path d="M50 40 C46 28 52 20 50 12 C58 18 62 30 56 40 Z" fill="#7a4f2b" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
      `<circle cx="30" cy="30" r="3.6" fill="#7a4f2b" stroke="${INK}" stroke-width="2"/>` +
      `<circle cx="74" cy="26" r="3" fill="#7a4f2b" stroke="${INK}" stroke-width="2"/>` +
      `<circle cx="84" cy="38" r="2.2" fill="#7a4f2b" stroke="${INK}" stroke-width="1.6"/>` +
      `</svg>`,
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<path d="M2.6 16 C1.6 12 6 10.4 9 11.6 C11 9.6 16 10 17.4 12.6 C21.4 12.4 22.4 16.6 20 18.6 C17.6 21 11.6 21 8 20.2 C4.6 20 3 18 2.6 16 Z" fill="#7a4f2b" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<circle cx="14" cy="16" r="1.7" fill="#b98449" stroke="${INK}" stroke-width="1"/>` +
      `<path d="M12 9.6 C11 6.4 12.4 4.6 12 2.6 C14 4 15 7 13.6 9.6 Z" fill="#7a4f2b" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
      `</svg>`,
  },
  sticky_fingers: {
    // Big picture: a white cartoon glove with a red cuff, on a pink card.
    large:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
      `<defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9f3"/><stop offset="1" stop-color="#f3a9cd"/></linearGradient></defs>` +
      `<rect x="2" y="2" width="96" height="96" rx="14" fill="url(#card)" stroke="#d987ae" stroke-width="2"/>` +
      `<ellipse cx="50" cy="91" rx="26" ry="4" fill="#4a1a33" opacity="0.16"/>` +
      `<rect x="30" y="70" width="40" height="16" rx="5" fill="#e0454f" stroke="${INK}" stroke-width="3"/>` +
      `<path d="M30 72 L30 52 C22 46 20 38 26 35 C32 32 36 42 38 46 L38 24 C38 19 46 19 46 24 L46 20 C46 15 54 15 54 20 L54 22 C54 17 62 17 62 22 L62 30 C62 25 70 25 70 30 L70 52 L70 72 Z" fill="#ffffff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M46 24 L46 46 M54 22 L54 46 M62 30 L62 46" fill="none" stroke="#b9bfd0" stroke-width="2.2" stroke-linecap="round"/>` +
      `<path d="M34 56 L34 66" stroke="#dfe3ee" stroke-width="3.4" stroke-linecap="round"/>` +
      `<path d="M50 60 C44 60 44 70 50 72 C56 70 56 60 50 60 Z" fill="#7be08a" stroke="${INK}" stroke-width="2"/>` +
      sparkle(84, 16, 8) +
      sparkle(14, 20, 6) +
      `</svg>`,
    small:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
      `<rect x="7" y="17" width="10" height="5" rx="1.6" fill="#e0454f" stroke="${INK}" stroke-width="1.5"/>` +
      `<path d="M7 17.4 L7 12.6 C4.6 11 4.4 8.6 6 8 C7.6 7.6 8.6 10 9.2 11 L9.2 5.4 C9.2 4 11.4 4 11.4 5.4 L11.4 4.6 C11.4 3.2 13.6 3.2 13.6 4.6 L13.6 5.2 C13.6 3.8 15.8 3.8 15.8 5.2 L15.8 12 L15.8 17.4 Z" fill="#ffffff" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` +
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
