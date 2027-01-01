import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SquareKind } from '../../rules/index.js';
import { woodTexture } from './woodTexture.js';
import { WOODEN_EMBLEMS } from './woodenEmblems.js';
import { FACE_UNITS, type BoardExtents, type SquareFace, type Theme, type TileMaterial } from './types.js';

/**
 * The wooden board-game look: wooden tiles with visible grain (stained in a color for the special
 * squares) in a wooden tray on a wooden table, with hand-painted pictures on the squares and warm light
 * with soft shadows.
 */

/** The wood stain of each kind of square (it is multiplied with the grain). Plain squares alternate. */
const STAIN: Readonly<Partial<Record<SquareKind, number>>> = {
  start: 0xcdbb98,
  finish: 0xf6cf55,
  ladder: 0xb6d49a,
  snake: 0xe3a08f,
  min: 0xf0a95a,
  womp_womp: 0xb39ae0,
  mice: 0xbcc6d2,
  reroll: 0x9ed9d0,
  gift_box: 0xe58fb0,
  quicksand: 0xd1a656,
  campfire: 0xb4aea2,
};
const STAIN_MYSTERY = 0xe8c37a;
const PLAIN_LIGHT = 0xf3dfb4;
const PLAIN_DARK = 0xe0c48e;

/** How many different pieces of grain the tiles take turns using. */
const GRAIN_VARIANTS = 6;

const MARGIN = 0.5;
const FRAME_INNER_GAP = 0.07;
const FRAME_TOP = 0.16;
const BASE_TOP = -0.08;
/** The deck the start pad lies on is a little lower than the tiles. */
const DECK_TOP = 0.03;

const INK = '#4a2a12';

/** Text that looks burned into the wood: dark, with a faint light edge below. */
function burn(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, align: CanvasTextAlign, baseline: CanvasTextBaseline): void {
  ctx.font = `800 ${px}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(255, 243, 214, 0.6)';
  ctx.fillText(text, x + px * 0.03, y + px * 0.04);
  ctx.fillStyle = INK;
  ctx.fillText(text, x, y);
}

/**
 * Paints the top of a square, in plain burned text. A plain square has its number big in the middle. Every
 * other square has a picture in the middle, and its number is in the same place on all of them, near the
 * corner of the diamond nearest the camera (a figure standing in the middle does not hide it). Where a
 * ladder or snake leads is written at the left corner. The finish has no number (it is the end), and the
 * start has the word START under its arrow.
 */
function paintFace(ctx: CanvasRenderingContext2D, size: number, face: SquareFace, emblem: CanvasImageSource | null): void {
  ctx.clearRect(0, 0, size, size);
  const unit = size / FACE_UNITS; // pixels per tile unit
  /** The canvas position of a point `right` and `up` from the middle of the tile. */
  const at = (right: number, up: number): [number, number] => [size / 2 + right * unit, size / 2 - up * unit];
  const isStart = face.number === 0;
  const isFinish = face.kind === 'finish';

  if (emblem) {
    const picture = unit * (isFinish ? 0.56 : 0.46);
    const [x, y] = at(0, isStart ? 0.1 : 0.02);
    ctx.save();
    ctx.shadowColor = 'rgba(40, 20, 5, 0.38)';
    ctx.shadowBlur = size * 0.02;
    ctx.shadowOffsetY = size * 0.012;
    ctx.drawImage(emblem, x - picture / 2, y - picture / 2, picture, picture);
    ctx.restore();
  }
  if (isStart) {
    const [x, y] = at(0, -0.3);
    burn(ctx, 'START', x, y, unit * 0.14, 'center', 'middle');
  } else if (face.kind === 'plain') {
    // A plain square has nothing else on it: its number is big, right in the middle.
    const [x, y] = at(0, 0);
    burn(ctx, String(face.number), x, y, unit * 0.27, 'center', 'middle');
  } else if (!isFinish) {
    // Other squares have a picture in the middle, so the number goes a little way in from the front corner
    // (not in the corner itself, so the low walls of a spiral map do not cut into the digits).
    const [x, y] = at(0, -0.32);
    burn(ctx, String(face.number), x, y, unit * 0.22, 'center', 'middle');
  }
  if (face.tag !== '') {
    const [x, y] = at(-0.4, 0);
    burn(ctx, face.tag, x, y, unit * 0.13, 'center', 'middle');
  }
}

function tileMaterial(kind: SquareKind, context: { readonly square: number; readonly even: boolean }): TileMaterial {
  const stain = STAIN[kind] ?? (kind === 'plain' ? (context.even ? PLAIN_LIGHT : PLAIN_DARK) : STAIN_MYSTERY);
  return new THREE.MeshStandardMaterial({
    map: woodTexture(1 + (context.square % GRAIN_VARIANTS)),
    color: stain,
    roughness: 0.6,
    metalness: 0,
  });
}

/** The tray the squares sit in (a wooden slab with a raised rim) and the table under it. */
function createBase(extents: BoardExtents): THREE.Object3D {
  const group = new THREE.Group();
  const cx = (extents.minX + extents.maxX) / 2;
  const cz = (extents.minZ + extents.maxZ) / 2;
  const width = extents.maxX - extents.minX + 2 * MARGIN;
  const depth = extents.maxZ - extents.minZ + 2 * MARGIN;
  const bar = MARGIN - FRAME_INNER_GAP;

  const walnut = new THREE.MeshStandardMaterial({ map: woodTexture(31, 2), color: 0x8c5b31, roughness: 0.5 });
  const walnutLight = new THREE.MeshStandardMaterial({ map: woodTexture(32, 2), color: 0xa5703e, roughness: 0.45 });
  const add = (mesh: THREE.Mesh): void => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const slab = new THREE.Mesh(new RoundedBoxGeometry(width, 0.6, depth, 4, 0.14), walnut);
  slab.position.set(cx, BASE_TOP - 0.3, cz);
  add(slab);

  // The dark floor of the tray: it shows in the thin grooves between the tiles.
  const floorLeft = extents.gridMinX;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 2 * bar - (floorLeft - (extents.minX - MARGIN + bar)), depth - 2 * bar),
    new THREE.MeshStandardMaterial({ color: 0x35210f, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((floorLeft + extents.maxX + MARGIN - bar) / 2, BASE_TOP + 0.005, cz);
  floor.receiveShadow = true;
  group.add(floor);

  // To the left of the squares there is a wooden deck, and the start pad lies on it a little raised.
  const deckWidth = floorLeft - (extents.minX - MARGIN + bar);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, DECK_TOP - BASE_TOP, depth - 2 * bar), walnutLight);
  deck.position.set(floorLeft - deckWidth / 2, (DECK_TOP + BASE_TOP) / 2, cz);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // The raised rim around the tray: two long bars and two short bars between them.
  const height = FRAME_TOP - BASE_TOP;
  const y = BASE_TOP + height / 2;
  for (const side of [-1, 1]) {
    const long = new THREE.Mesh(new RoundedBoxGeometry(width, height, bar, 3, 0.06), walnutLight);
    long.position.set(cx, y, cz + side * (depth / 2 - bar / 2));
    add(long);
    const short = new THREE.Mesh(new RoundedBoxGeometry(bar, height, depth - 2 * bar, 3, 0.06), walnutLight);
    short.position.set(cx + side * (width / 2 - bar / 2), y, cz);
    add(short);
  }

  // The table.
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({ map: woodTexture(47, 16, 512), color: 0x8a6742, roughness: 0.75 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.set(cx, BASE_TOP - 0.6, cz);
  table.receiveShadow = true;
  group.add(table);
  return group;
}

export const woodenTheme: Theme = {
  id: 'wooden',
  name: 'Wooden board game',
  scene: {
    background: 0x8a6742,
    ambient: { color: 0xfff2de, intensity: 0.5 },
    hemisphere: { sky: 0xfff4e4, ground: 0x8a6a48, intensity: 1.0 },
    sun: { color: 0xfff0d8, intensity: 2.6, position: [5, 11, 6] },
    shadows: true,
  },
  tile: { size: 0.94, thickness: 0.2, radius: 0.05, material: tileMaterial },
  emblems: WOODEN_EMBLEMS,
  paintFace,
  base: { margin: MARGIN, create: createBase },
  walls: { body: 0x5b3a21, cap: 0xc99a62 },
  links: { ladder: 0xa8693a, snake: 0x3ca35a },
  props: { cheese: 0xffcf3f, cheeseHole: 0xd99a18, pole: 0x6b4423, flagA: 0xd93b2b, flagB: 0xfff2d0 },
  fx: {
    hoverGlow: 0xffd88a,
    dust: [0xe8d3a8, 0xcdb68a, 0xf6ecd2],
    womp: [0xb39ae0, 0x7d5fb8, 0xd9c8f5],
    crumbs: [0xffcf3f, 0xe0a81a, 0xffe27a],
    sparkle: 0xfff1a8,
    wompGlow: 0x9a6fe0,
    shield: 0x7fdcff,
  },
};
