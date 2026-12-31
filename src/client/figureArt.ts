import type { Character } from '../rules/index.js';

/**
 * Placeholder-free character art, drawn in code as SVG: seven anime-style characters.
 * Each figure is a 200 x 400 drawing that is printed on a cut-out "paper" standee
 * (the paper outline is added around the drawing by an SVG filter, see `figureSvg`).
 *
 * Coordinates: the face is centered on x = 100, the feet end at y = 382.
 */

export const FIGURE_VIEWBOX = { width: 200, height: 400 } as const;

const INK = '#2a2233';

// ---- tiny SVG helpers -------------------------------------------------------------------------

const path = (d: string, fill: string, strokeWidth = 2.4): string =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round"/>`;

const line = (d: string, color: string, width: number, opacity = 1): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`;

const soft = (d: string, fill: string, opacity: number): string =>
  `<path d="${d}" fill="${fill}" opacity="${opacity}"/>`;

const circle = (cx: number, cy: number, r: number, fill: string, stroke = true): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${stroke ? ` stroke="${INK}" stroke-width="2.2"` : ''}/>`;

const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, opacity = 1): string =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"/>`;

/** A thick line with round ends and an ink outline: arms, legs and other tube shapes. */
const limb = (d: string, color: string, width: number): string => line(d, INK, width + 5) + line(d, color, width);

/** The same drawing flipped around the center line (x = 100). */
const mirror = (inner: string): string => `<g transform="translate(200 0) scale(-1 1)">${inner}</g>`;

/** Points joined by straight lines, as an open path (for spiky hair; the caller continues and closes it). */
const polyline = (points: readonly (readonly [number, number])[]): string =>
  `M${points.map(([x, y]) => `${x} ${y}`).join(' L')}`;

// ---- shared body parts ------------------------------------------------------------------------

const TORSO = 'M72 166 Q100 158 128 166 L126 214 Q124 232 128 252 L72 252 Q76 232 74 214Z';

const shoes = (color: string, sole: string): string => {
  const one = (x: number): string =>
    path(`M${x} 372 Q${x} 361 ${x + 12} 361 L${x + 24} 361 Q${x + 31} 364 ${x + 31} 372 L${x + 31} 382 L${x} 382Z`, color) +
    line(`M${x + 1} 378 L${x + 30} 378`, sole, 4);
  return one(68) + one(101);
};

interface ArmOptions {
  sleeve: string;
  skin: string;
  /** Sleeve reaches the wrist (true) or stops at the elbow (false). */
  long: boolean;
  cuff?: string;
  /** Optional stripe along the sleeve. */
  stripe?: string;
}

/** Both arms hanging down. They are drawn before the torso so the torso covers the shoulders. */
function arms({ sleeve, skin, long, cuff, stripe }: ArmOptions): string {
  const left = (): string => {
    let out = '';
    if (long) {
      out += limb('M70 174 Q58 206 57 240', sleeve, 16);
      if (stripe) out += line('M66 180 Q58 206 58 238', stripe, 3);
      if (cuff) out += line('M57 232 L57 241', cuff, 17);
    } else {
      out += limb('M60 210 Q57 226 57 240', skin, 12);
      out += limb('M70 174 Q61 190 60 212', sleeve, 17);
      if (cuff) out += line('M60 205 L60 211', cuff, 18);
    }
    out += circle(57, 248, 7.6, skin);
    return out;
  };
  return left() + mirror(left());
}

interface FaceOptions {
  skin: string;
  skinDark: string;
  iris: string;
  irisDark: string;
  brow: string;
  mouth: 'smile' | 'grin' | 'calm' | 'smirk';
  /** Brow style: soft arches or stern, slanted brows. */
  stern?: boolean;
  /** Vertical scale of the eyes (below 1 = narrower, sharper eyes). */
  eyeHeight?: number;
  ears?: boolean;
}

function eye(cx: number, outer: 1 | -1, o: FaceOptions): string {
  const cy = 106;
  const h = o.eyeHeight ?? 1;
  const inner =
    ellipse(cx, cy, 11, 12, '#ffffff') +
    ellipse(cx, cy + 1, 9.6, 11.4, o.iris) +
    ellipse(cx, cy - 3, 9.6, 7.5, o.irisDark, 0.6) +
    ellipse(cx, cy + 2, 4.6, 7, INK) +
    ellipse(cx, cy + 8, 6, 2.6, '#ffffff', 0.35) +
    circle(cx - 3.2, cy - 4, 3.7, '#ffffff', false) +
    circle(cx + 3.4, cy + 5.6, 1.8, '#ffffff', false) +
    line(`M${cx - 12.5} ${cy - 4} Q${cx} ${cy - 19} ${cx + 12.5} ${cy - 4}`, INK, 3.8) +
    line(`M${cx + outer * 12.5} ${cy - 4} l${outer * 4.5} -3.5`, INK, 3);
  return `<g transform="translate(0 ${cy}) scale(1 ${h}) translate(0 ${-cy})">${inner}</g>`;
}

function mouthShape(kind: FaceOptions['mouth']): string {
  switch (kind) {
    case 'smile':
      return line('M91 131 Q100 140 109 131', '#a8453f', 2.4);
    case 'calm':
      return line('M94 133 Q100 136 106 133', '#a8453f', 2.4);
    case 'smirk':
      return line('M92 134 Q101 138 110 129', '#a8453f', 2.4);
    case 'grin':
      return (
        path('M89 128 Q100 131 111 128 Q109 143 100 143 Q91 143 89 128Z', '#8f2f3a', 2) +
        `<path d="M91.5 129.6 Q100 132.2 108.5 129.6 L107.6 134 Q100 136 92.4 134Z" fill="#ffffff"/>` +
        ellipse(100, 140, 5, 2.6, '#ee7f8f')
      );
  }
}

/** Neck, face, eyes, brows and mouth. Hair is drawn on top of this. */
function head(o: FaceOptions): string {
  const faceD = 'M59 88 C57 54 143 54 141 88 C141 118 124 146 100 150 C76 146 59 118 59 88Z';
  const ears = o.ears ? path('M60 100 Q48 98 49 110 Q50 120 61 118Z', o.skin) + mirror(path('M60 100 Q48 98 49 110 Q50 120 61 118Z', o.skin)) : '';
  const brows = o.stern
    ? line('M66 87 L92 93', o.brow, 4.2) + line('M134 87 L108 93', o.brow, 4.2)
    : line('M68 88 Q80 82 92 87', o.brow, 2.8) + line('M132 88 Q120 82 108 87', o.brow, 2.8);
  return (
    path('M90 138 L90 168 Q100 174 110 168 L110 138Z', o.skinDark) +
    ears +
    path(faceD, o.skin) +
    soft('M62 104 Q72 128 100 140 Q76 140 62 112Z', o.skinDark, 0.35) +
    ellipse(72, 122, 8, 4, '#ff6f86', 0.33) +
    ellipse(128, 122, 8, 4, '#ff6f86', 0.33) +
    eye(80, -1, o) +
    eye(120, 1, o) +
    brows +
    line('M98.5 121 Q96.8 124.4 99.8 125', '#c98b72', 1.7) +
    mouthShape(o.mouth)
  );
}

/** A soft highlight across the top of the hair (the classic anime "ring"). */
const hairShine = (color: string): string => line('M72 58 Q100 44 128 58', color, 5, 0.65);

/** Two hair colors and their light/dark variants. */
interface Hair {
  base: string;
  dark: string;
  light: string;
}

// ---- the characters -----------------------------------------------------------------------

interface Look {
  /** Behind everything (long hair, ponytails, a sword on the back). */
  back: string;
  /** Legs, shoes, skirt or shorts. */
  bottom: string;
  /** Arms and torso. */
  top: string;
  face: FaceOptions;
  /** Hair in front of the face. */
  hair: string;
  /** Accessories on top of everything. */
  extra: string;
}

function lila(): Look {
  const hair: Hair = { base: '#f26aa8', dark: '#c8408a', light: '#ffa6cf' };
  const skin = '#ffe3d1';
  const skinDark = '#f1bfa6';
  const pink = '#e8508f';
  const tail =
    path('M68 64 C28 66 8 140 22 232 C28 262 52 260 54 236 C52 196 60 152 80 108Z', hair.base) +
    soft('M24 150 C20 190 26 226 34 248 C44 244 50 230 50 214 C40 200 34 170 36 140Z', hair.dark, 0.4) +
    line('M28 100 C20 150 24 200 32 232', hair.light, 4, 0.7);
  const back = tail + mirror(tail);
  const sock = (x: number): string => limb(`M${x} 322 L${x} 356`, '#fffaf5', 17) + line(`M${x - 8} 326 L${x + 8} 326`, pink, 3.2);
  const bottom =
    limb('M88 270 L88 340', skin, 17) +
    limb('M112 270 L112 340', skin, 17) +
    sock(88) +
    sock(112) +
    shoes('#6b4a3a', '#3b2a22') +
    path('M74 236 L126 236 Q138 270 143 298 Q100 308 57 298 Q62 270 74 236Z', pink) +
    line('M86 240 L80 300 M100 240 L100 304 M114 240 L120 300', '#b92f6c', 2, 0.7);
  const top =
    arms({ sleeve: '#fffaf5', skin, long: false, cuff: pink }) +
    path(TORSO, '#fffaf5') +
    path('M72 166 L100 204 L128 166 L119 158 L100 180 L81 158Z', pink) +
    line('M86 172 L100 190 L114 172', '#fffaf5', 2, 0.9) +
    path('M100 204 L84 196 L86 214Z M100 204 L116 196 L114 214Z', '#e0314d') +
    circle(100, 204, 4.2, '#e0314d');
  const hairFront =
    path('M55 102 C42 22 158 22 145 102 L141 132 L134 100 Q122 90 116 72 Q110 92 100 74 Q90 92 84 72 Q78 90 66 100 L59 132Z', hair.base) +
    hairShine(hair.light) +
    line('M100 46 Q90 26 108 14', hair.base, 5) +
    line('M100 46 Q90 26 108 14', INK, 1.2, 0.5);
  const bow = (x: number): string =>
    path(`M${x} 74 L${x - 22} 60 L${x - 20} 88Z M${x} 74 L${x + 20} 60 L${x + 18} 88Z`, '#ffffff') + circle(x, 74, 4.6, pink);
  return {
    back,
    bottom,
    top,
    face: { skin, skinDark, iris: '#ff4f94', irisDark: '#b5206a', brow: hair.dark, mouth: 'grin' },
    hair: hairFront,
    extra: bow(60) + mirror(bow(60)),
  };
}

function luna(): Look {
  const hair: Hair = { base: '#4a3a9a', dark: '#31266f', light: '#9b8be6' };
  const skin = '#fde5d6';
  const skinDark = '#efc2ad';
  const back =
    path('M54 88 C32 150 34 250 44 298 Q100 312 156 298 C166 250 168 150 146 88Z', hair.base) +
    soft('M44 200 C40 240 42 280 48 300 L70 304 C58 270 54 230 60 190Z', hair.dark, 0.5) +
    line('M44 130 C40 190 42 250 48 288', hair.light, 4, 0.6);
  const legs = (x: number): string =>
    limb(`M${x} 292 L${x} 312`, skin, 15) + limb(`M${x} 306 L${x} 356`, '#3a3350', 17);
  const bottom =
    legs(88) +
    legs(112) +
    shoes('#241f30', '#14111a') +
    line('M72 368 L96 368 M105 368 L129 368', '#8d7be0', 2.4) +
    path('M72 236 L128 236 Q140 266 144 296 Q100 306 56 296 Q60 266 72 236Z', '#3d3b73') +
    line('M64 262 L136 262 M60 280 L140 280 M84 240 L78 298 M116 240 L122 298', '#8d7be0', 1.6, 0.6);
  const top =
    arms({ sleeve: '#7c5cff', skin, long: true, cuff: '#e9e3ff' }) +
    path(TORSO, '#7c5cff') +
    path('M88 160 L100 196 L112 160Z', '#ffffff') +
    path('M100 192 L86 184 L88 202Z M100 192 L114 184 L112 202Z', '#2f2a5a') +
    circle(100, 192, 3.6, '#2f2a5a') +
    line('M82 200 L80 250 M118 200 L120 250', '#5b3fe0', 2, 0.7) +
    circle(100, 226, 2, '#e9e3ff') +
    circle(100, 240, 2, '#e9e3ff');
  const hairFront =
    path('M55 102 C42 22 158 22 145 102 L141 152 L131 152 L131 86 Q100 94 69 86 L69 152 L59 152Z', hair.base) +
    hairShine(hair.light) +
    line('M64 100 L62 146 M136 100 L138 146', hair.dark, 2, 0.6);
  const moon =
    path('M124 56 A14 14 0 1 0 140 78 A10.5 10.5 0 1 1 124 56Z', '#ffd95a', 1.8) +
    circle(142, 60, 2.8, '#ffd95a', false);
  return {
    back,
    bottom,
    top,
    face: { skin, skinDark, iris: '#a58cff', irisDark: '#5a3fc0', brow: hair.dark, mouth: 'calm' },
    hair: hairFront,
    extra: moon,
  };
}

function may(): Look {
  const hair: Hair = { base: '#9a5b34', dark: '#6e3b1f', light: '#e0a572' };
  const skin = '#f3cfa6';
  const skinDark = '#dfab7e';
  const green = '#2bb673';
  const back =
    path('M118 52 C176 30 192 94 176 150 C170 184 148 172 154 142 C158 114 142 92 124 84Z', hair.base) +
    line('M164 70 C176 100 172 140 164 164', hair.light, 4, 0.6) +
    soft('M154 142 C150 170 164 182 172 160 C160 168 156 156 160 140Z', hair.dark, 0.45);
  const bottom =
    limb('M88 286 L88 336', skin, 17) +
    limb('M112 286 L112 336', skin, 17) +
    limb('M88 326 L88 358', '#7a4a2a', 19) +
    limb('M112 326 L112 358', '#7a4a2a', 19) +
    line('M79 334 L97 334 M79 342 L97 342 M103 334 L121 334 M103 342 L121 342', '#e7cfae', 1.6) +
    shoes('#7a4a2a', '#3b2410') +
    path('M72 238 L128 238 L132 292 L102 292 L100 270 L98 292 L68 292Z', '#d5b878') +
    line('M100 242 L100 268', '#a98c52', 2, 0.7);
  const top =
    arms({ sleeve: green, skin, long: false, cuff: '#1d8c57' }) +
    path(TORSO, green) +
    path('M88 162 L100 182 L112 162 L110 252 L90 252Z', '#fffaf0') +
    line('M76 214 L90 214 M110 214 L124 214', '#1d8c57', 2.2) +
    line('M80 166 L82 218 M120 166 L118 218', '#7a4a2a', 6) +
    circle(100, 198, 2, '#cdbfa3') +
    circle(100, 216, 2, '#cdbfa3');
  const hairFront =
    path('M55 102 C42 22 158 22 145 102 L142 124 Q138 104 128 94 Q112 90 100 64 Q86 88 72 96 Q62 104 58 124Z', hair.base) +
    hairShine(hair.light) +
    path('M124 58 L142 50 L140 70Z M124 58 L116 42 L134 44Z', green, 2) +
    circle(126, 56, 4, '#1d8c57');
  const glasses =
    circle(80, 106, 15.5, '#ffffff22', false) +
    circle(120, 106, 15.5, '#ffffff22', false) +
    `<circle cx="80" cy="106" r="15.5" fill="none" stroke="#1d7a50" stroke-width="3"/>` +
    `<circle cx="120" cy="106" r="15.5" fill="none" stroke="#1d7a50" stroke-width="3"/>` +
    line('M95.5 104 Q100 100 104.5 104', '#1d7a50', 3) +
    line('M70 96 L74 92', '#ffffff', 2.2, 0.7);
  return {
    back,
    bottom,
    top,
    face: { skin, skinDark, iris: '#d59a3a', irisDark: '#8a5516', brow: hair.dark, mouth: 'grin' },
    hair: hairFront,
    extra: glasses,
  };
}

function jake(): Look {
  const hair: Hair = { base: '#2b2f4a', dark: '#171a2e', light: '#6f8de8' };
  const skin = '#ffe0c8';
  const skinDark = '#efbfa3';
  const blue = '#2f80ed';
  const bottom =
    limb('M88 244 L88 358', '#3b4f78', 22) +
    limb('M112 244 L112 358', '#3b4f78', 22) +
    line('M88 300 L88 344', '#2c3c5e', 3, 0.5) +
    line('M112 300 L112 344', '#2c3c5e', 3, 0.5) +
    shoes('#f6f7fb', '#2f80ed');
  const top =
    arms({ sleeve: blue, skin, long: true, cuff: '#2566bd' }) +
    path(TORSO, blue) +
    path('M76 160 Q100 180 124 160 L127 172 Q100 194 73 172Z', '#2566bd') +
    line('M94 182 L93 206 M106 182 L107 204', '#f6f7fb', 2.6) +
    path('M82 226 L118 226 L124 250 L76 250Z', '#2566bd');
  const hairFront = path(
    `${polyline([[55, 102], [48, 72], [58, 66], [60, 44], [76, 52], [84, 30], [98, 46], [114, 26], [122, 48], [140, 44], [140, 64], [152, 72], [145, 102]])} L141 126 L136 96 L128 104 L120 80 L110 100 L100 76 L90 100 L80 82 L72 104 L66 94 L59 126Z`,
    hair.base,
  );
  const shine = line('M76 60 Q98 48 122 60', hair.light, 5, 0.6);
  const phones =
    limb('M54 100 C50 36 150 36 146 100', '#f1f4ff', 6) +
    path('M44 96 L56 94 L58 122 L46 124Z', '#1f4fa8') +
    path('M156 96 L144 94 L142 122 L154 124Z', '#1f4fa8') +
    line('M51 100 L52 118 M149 100 L148 118', '#f1f4ff', 3);
  return {
    back: '',
    bottom,
    top,
    face: { skin, skinDark, iris: '#4a7bf0', irisDark: '#1f3fa0', brow: hair.dark, mouth: 'smirk', ears: true },
    hair: hairFront + shine,
    extra: phones,
  };
}

function alex(): Look {
  const hair: Hair = { base: '#f28c2e', dark: '#c9651b', light: '#ffc885' };
  const skin = '#f4cfa6';
  const skinDark = '#e0ad7e';
  const orange = '#f2994a';
  const bottom =
    limb('M88 286 L88 344', skin, 17) +
    limb('M112 286 L112 344', skin, 17) +
    limb('M88 334 L88 358', '#ffffff', 18) +
    limb('M112 334 L112 358', '#ffffff', 18) +
    shoes('#fffaf0', '#f2994a') +
    path('M72 240 L128 240 L134 300 L102 300 L100 278 L98 300 L66 300Z', '#3d4452') +
    line('M70 296 L97 296 M103 296 L130 296', '#8a93a6', 2, 0.6);
  const top =
    arms({ sleeve: orange, skin, long: true, cuff: '#ffffff', stripe: '#ffffff' }) +
    path(TORSO, orange) +
    path('M82 162 L100 180 L118 162 L123 172 L100 190 L77 172Z', '#2a2233') +
    line('M100 190 L100 250', '#c9651b', 2.4) +
    line('M74 176 L76 246', '#ffffff', 3, 0.9) +
    line('M126 176 L124 246', '#ffffff', 3, 0.9);
  const hairFront = path(
    `${polyline([[55, 102], [46, 68], [58, 62], [54, 36], [74, 46], [80, 20], [96, 42], [110, 16], [118, 44], [138, 32], [138, 54], [154, 60], [145, 102]])} L142 114 L134 92 L126 106 L118 84 L108 102 L98 82 L88 104 L78 86 L70 106 L64 92 L58 116Z`,
    hair.base,
  );
  const shine = line('M74 56 Q98 44 124 54', hair.light, 5, 0.6);
  const band =
    path('M55 80 Q100 66 145 80 L145 90 Q100 76 55 90Z', '#ffffff') +
    line('M80 74 L79 86 M100 71 L100 83 M120 74 L121 86', '#e0314d', 3);
  const bandAid =
    `<g transform="rotate(-24 74 128)"><rect x="64" y="124" width="20" height="8" rx="3" fill="#f7dfc4" stroke="${INK}" stroke-width="1.6"/><rect x="71" y="124" width="6" height="8" fill="#e7b88f"/></g>`;
  return {
    back: '',
    bottom,
    top,
    face: { skin, skinDark, iris: '#d9791e', irisDark: '#7a3a08', brow: hair.dark, mouth: 'grin' },
    hair: hairFront + shine + band,
    extra: bandAid,
  };
}

function zoro(): Look {
  const hair: Hair = { base: '#1f7a62', dark: '#124a3b', light: '#5fd0a8' };
  const skin = '#efc59a';
  const skinDark = '#d9a276';
  const coat = '#26323f';
  const teal = '#1fa89a';
  const back =
    limb('M146 126 L62 330', '#c08a52', 9) +
    line('M146 126 L62 330', '#e3b684', 2.4, 0.8) +
    limb('M148 120 L140 140', '#2a2233', 9) +
    line('M150 118 L156 104', INK, 6);
  const bottom =
    limb('M88 244 L88 358', coat, 22) +
    limb('M112 244 L112 358', coat, 22) +
    line('M88 300 L88 346 M112 300 L112 346', '#3b4c5e', 2.2, 0.8) +
    shoes('#15191f', '#3a4756');
  const top =
    arms({ sleeve: coat, skin, long: true, cuff: teal }) +
    path(TORSO, coat) +
    line('M100 176 L100 250', '#0f141a', 2.4) +
    circle(100, 196, 2.6, '#e8c75a') +
    circle(100, 214, 2.6, '#e8c75a') +
    circle(100, 232, 2.6, '#e8c75a') +
    line('M74 240 L126 240', teal, 3);
  const hairFront = path(
    `${polyline([[55, 102], [47, 74], [58, 62], [70, 46], [90, 42], [108, 36], [128, 44], [142, 58], [153, 76], [145, 102]])} L141 114 L136 96 L126 102 L120 82 L110 98 L100 84 L90 100 L82 84 L72 98 L66 92 L59 112Z`,
    hair.base,
  );
  const shine = line('M76 58 Q100 48 126 58', hair.light, 4.5, 0.55);
  const scarf =
    path('M78 158 Q100 180 122 158 L127 174 Q100 196 73 174Z', teal) +
    path('M112 182 Q140 192 134 238 L120 246 Q126 208 104 192Z', teal) +
    line('M124 200 Q128 214 124 232', '#0e7f74', 2.2, 0.8);
  return {
    back,
    bottom,
    top: top + scarf,
    face: {
      skin,
      skinDark,
      iris: '#2d9b88',
      irisDark: '#0c4f45',
      brow: hair.dark,
      mouth: 'calm',
      stern: true,
      eyeHeight: 0.82,
    },
    hair: hairFront + shine,
    extra: '',
  };
}

// ---- Taras: a winged arbiter -------------------------------------------------------------------

const round = (v: number): number => Math.round(v * 10) / 10;

/**
 * One feather: a pointed blade from a base point to a tip. `bulge` bends the two edges outwards
 * and `half` is half the width at the base.
 */
function feather(bx: number, by: number, tx: number, ty: number, bulge: number, half: number, fill: string, stroke = true): string {
  const dx = tx - bx;
  const dy = ty - by;
  const length = Math.hypot(dx, dy);
  const nx = -dy / length;
  const ny = dx / length;
  const mx = (bx + tx) / 2;
  const my = (by + ty) / 2;
  const d =
    `M${round(bx + nx * half)} ${round(by + ny * half)} ` +
    `Q${round(mx + nx * bulge)} ${round(my + ny * bulge)} ${round(tx)} ${round(ty)} ` +
    `Q${round(mx - nx * bulge)} ${round(my - ny * bulge)} ${round(bx - nx * half)} ${round(by - ny * half)}Z`;
  return stroke ? path(d, fill, 1.7) : `<path d="${d}" fill="${fill}"/>`;
}

/** Where the tips of the feathers of the left wing are, from the top down. The wing is raised, like an angel about to take off. */
const WING_TIPS: readonly (readonly [number, number])[] = [
  [58, 14],
  [34, 32],
  [14, 62],
  [2, 98],
  [4, 136],
  [16, 170],
  [36, 200],
];

/** The left wing, in three rows of feathers: long blue-grey ones at the back, pale ones, and short white ones in front. Gold tips. */
function leftWing(): string {
  const bx = 82;
  const by = 172;
  const row = (scale: number, drop: number, bulge: number, half: number, fill: string): string =>
    WING_TIPS.map(([tx, ty]) =>
      feather(bx, by, bx + (tx - bx) * scale, by + (ty - by) * scale + drop, bulge, half, fill),
    ).join('');
  const tips = WING_TIPS.map(([tx, ty]) => {
    const px = bx + (tx - bx) * 0.8;
    const py = by + (ty - by) * 0.8;
    return feather(px, py, tx, ty, 4.4, 6, '#e8b93d', false);
  }).join('');
  const shafts = WING_TIPS.map(([tx, ty]) =>
    line(`M${bx} ${by} L${round(bx + (tx - bx) * 0.7)} ${round(by + (ty - by) * 0.7 + 4)}`, '#c9c3b6', 1.8, 0.9),
  ).join('');
  return (
    row(1, 0, 19, 14, '#b9c6e4') +
    tips +
    row(0.8, 4, 17, 13, '#e6ecf9') +
    row(0.58, 8, 13, 12, '#fbf9f4') +
    shafts
  );
}

function taras(): Look {
  const hair: Hair = { base: '#eef2fb', dark: '#aebad6', light: '#ffffff' };
  const skin = '#ffe6d3';
  const skinDark = '#f2c7ad';
  const white = '#f6f3ec';
  const gold = '#e5b53a';
  const goldDark = '#b98a1e';
  const goldLight = '#ffe58f';
  const navy = '#2b3a6b';

  // Wings go behind everything.
  const back = leftWing() + mirror(leftWing());

  const bottom =
    limb('M88 244 L88 358', navy, 22) +
    limb('M112 244 L112 358', navy, 22) +
    // Armored shins and golden knees.
    limb('M88 300 L88 350', white, 22) +
    limb('M112 300 L112 350', white, 22) +
    circle(88, 298, 9.5, gold) +
    circle(112, 298, 9.5, gold) +
    line('M78 340 L98 340 M102 340 L122 340', gold, 4) +
    line('M82 296 Q88 290 94 296 M106 296 Q112 290 118 296', goldLight, 2.2, 0.9) +
    shoes('#f6f3ec', goldDark);

  // The golden sun on the chest: a disc with eight rays.
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return line(
      `M${round(100 + Math.cos(a) * 11)} ${round(204 + Math.sin(a) * 11)} L${round(100 + Math.cos(a) * 17)} ${round(204 + Math.sin(a) * 17)}`,
      gold,
      3,
    );
  }).join('');
  const tabard =
    path('M85 242 L115 242 L120 306 L100 296 L80 306Z', navy) +
    line('M85 246 L81 300 M115 246 L119 300', gold, 2.6) +
    line('M100 248 L100 288', goldDark, 2, 0.7);
  const pauldron = (): string =>
    path('M50 170 Q62 148 84 160 L80 184 Q60 190 50 170Z', gold) +
    line('M54 168 Q64 154 80 163', goldLight, 3, 0.9) +
    line('M56 176 Q66 182 78 178', goldDark, 2.4, 0.8);
  const top =
    arms({ sleeve: white, skin, long: true, cuff: gold, stripe: goldLight }) +
    path(TORSO, white) +
    // Gold trim: collar, sides and belt.
    line('M82 166 Q100 180 118 166', gold, 4.5) +
    line('M74 176 L76 238 M126 176 L124 238', goldLight, 2.4, 0.8) +
    line('M74 240 L126 240', gold, 6) +
    circle(100, 240, 5.4, goldLight) +
    circle(100, 204, 9, gold) +
    circle(100, 204, 5, goldLight, false) +
    rays +
    tabard +
    pauldron() +
    mirror(pauldron());

  // Short silver hair, swept up, with two long locks that frame the face.
  const fringe = path(
    `${polyline([[55, 104], [50, 72], [62, 54], [80, 42], [100, 36], [120, 42], [138, 54], [150, 72], [145, 104]])} L141 118 L137 96 L128 104 L122 84 L112 98 L100 80 L88 98 L78 84 L72 104 L63 96 L59 118Z`,
    hair.base,
  );
  const shade = soft('M56 100 C52 78 62 58 80 46 C66 62 62 80 64 104Z', hair.dark, 0.45);
  const shine = line('M74 52 Q100 40 128 54', hair.light, 4.5, 0.8);
  const lock = (): string =>
    path('M57 88 C48 112 47 142 56 172 C64 152 64 124 62 100Z', hair.base) +
    line('M56 110 C52 130 53 150 57 166', hair.dark, 2.2, 0.7);
  const ahoge = path('M104 38 C102 24 112 18 118 24 C110 24 108 32 112 40Z', hair.base);

  // A golden halo floating above the head, and a glowing sword held upright.
  const halo =
    `<ellipse cx="100" cy="24" rx="34" ry="8" fill="none" stroke="${INK}" stroke-width="9"/>` +
    `<ellipse cx="100" cy="24" rx="34" ry="8" fill="none" stroke="${gold}" stroke-width="5"/>` +
    `<ellipse cx="100" cy="22.4" rx="34" ry="8" fill="none" stroke="${goldLight}" stroke-width="1.6" opacity="0.9"/>`;
  const sword =
    ellipse(144, 150, 22, 108, '#bfe8ff', 0.28) +
    ellipse(144, 150, 12, 100, '#ffffff', 0.25) +
    path('M137 238 L144 70 L151 238Z', '#eaf8ff', 2.4) +
    line('M144 232 L144 92', '#8fd0f2', 3, 0.9) +
    line('M140 232 L143 100', '#ffffff', 1.6, 0.9) +
    path('M130 236 L158 236 L156 244 L132 244Z', gold, 2.2) +
    circle(130, 240, 3.2, goldLight) +
    circle(158, 240, 3.2, goldLight) +
    limb('M144 244 L144 262', '#7a4a1a', 6) +
    circle(144, 268, 4.4, gold) +
    // The hand closes around the grip.
    circle(143, 252, 8, skin);

  return {
    back,
    bottom,
    top,
    face: { skin, skinDark, iris: '#f2b01f', irisDark: '#8a5a08', brow: hair.dark, mouth: 'calm', eyeHeight: 0.92 },
    hair: fringe + shade + shine + lock() + mirror(lock()) + ahoge,
    extra: halo + sword,
  };
}

const LOOKS: Record<Character, () => Look> = {
  Lila: lila,
  Luna: luna,
  May: may,
  Jake: jake,
  Alex: alex,
  Zoro: zoro,
};

/**
 * Characters that are drawn but switched off for now (not in `CHARACTERS`, so they cannot be picked or
 * play). Taras is the winged arbiter: the first version was thought to look too feminine, so it waits
 * to be redesigned. To turn a character on, see the note at `CHARACTERS` in `rules/types.ts`.
 */
export const DISABLED_LOOKS = { Taras: taras } as const;
export type DisabledCharacter = keyof typeof DISABLED_LOOKS;

/** The paper the figure is printed on, and its edge. */
const PAPER = '#fbf3df';
const PAPER_EDGE = '#cbb98f';

/**
 * The complete picture of a character: the drawing, cut out of a sheet of paper that follows
 * the outline of the figure (like the cardboard figures of a board game). Transparent outside.
 */
/** The part of the drawing to show (in drawing units). */
export interface FigureView {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Characters whose drawing is wider than the usual 200 units (wings, for example). The drawing stays
 * centered on x = 100, so the extra room is added on both sides.
 */
const WIDE_FIGURES: Readonly<Record<string, number>> = { Taras: 280 };

/** The whole drawing of a character: 200 x 400 units, or wider for a character with wings. */
export function figureViewBox(character: Character | DisabledCharacter): FigureView {
  const width = WIDE_FIGURES[character] ?? FIGURE_VIEWBOX.width;
  return { x: (FIGURE_VIEWBOX.width - width) / 2, y: 0, width, height: FIGURE_VIEWBOX.height };
}

/** Just the head and hair, for the round portraits next to a character's name. */
export const HEAD_VIEW: FigureView = { x: 30, y: 22, width: 140, height: 140 };

export function figureSvg(character: Character, view: FigureView = figureViewBox(character)): string {
  return render(LOOKS[character](), view);
}

/** The picture of a character that is switched off (for previews and tests). */
export function disabledFigureSvg(character: DisabledCharacter, view: FigureView = figureViewBox(character)): string {
  return render(DISABLED_LOOKS[character](), view);
}

function render(look: Look, view: FigureView): string {
  const drawing = look.back + look.bottom + look.top + head(look.face) + look.hair + look.extra;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.x} ${view.y} ${view.width} ${view.height}" width="${view.width}" height="${view.height}">` +
    `<defs>` +
    `<filter id="paper" x="-25%" y="-10%" width="150%" height="125%" color-interpolation-filters="sRGB">` +
    `<feMorphology in="SourceAlpha" operator="dilate" radius="10" result="grow"/>` +
    `<feGaussianBlur in="grow" stdDeviation="5" result="soft"/>` +
    `<feComponentTransfer in="soft" result="shape"><feFuncA type="linear" slope="30" intercept="-14"/></feComponentTransfer>` +
    `<feMorphology in="shape" operator="dilate" radius="2.4" result="rim"/>` +
    `<feFlood flood-color="${PAPER_EDGE}" result="edgeColor"/>` +
    `<feComposite in="edgeColor" in2="rim" operator="in" result="edge"/>` +
    `<feFlood flood-color="${PAPER}" result="paperColor"/>` +
    `<feComposite in="paperColor" in2="shape" operator="in" result="sheet"/>` +
    `<feMerge><feMergeNode in="edge"/><feMergeNode in="sheet"/><feMergeNode in="SourceGraphic"/></feMerge>` +
    `</filter>` +
    `<clipPath id="cut"><rect x="-500" y="0" width="1200" height="392"/></clipPath>` +
    `</defs>` +
    `<g clip-path="url(#cut)"><g filter="url(#paper)">${drawing}</g></g>` +
    `</svg>`
  );
}
