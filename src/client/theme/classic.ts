import * as THREE from 'three';
import type { SquareKind } from '../../rules/index.js';
import { FACE_UNITS, type SquareFace, type Theme, type TileMaterial } from './types.js';

/**
 * The first look of the game, kept as a theme: flat, plain-colored tiles with the number written on them,
 * no shadows and no base. It is also the simplest example of a theme.
 */

const TILE_COLOR: Readonly<Partial<Record<SquareKind, number>>> = {
  start: 0xb8c4d6,
  finish: 0xffe066,
  ladder: 0xbfe3b4,
  snake: 0xf2b8b5,
  min: 0xf8c471,
  womp_womp: 0xc7a6e8,
  mice: 0xcfd6df,
  reroll: 0xbfe9e2,
  gift_box: 0xf4b6cf,
  quicksand: 0xe6c98a,
  campfire: 0xd9d4cb,
};

/** The short word written on a special square. */
const WORD: Readonly<Partial<Record<SquareKind, string>>> = {
  finish: 'FINISH',
  min: 'MIN',
  womp_womp: 'WOMP',
  mice: 'MICE',
  reroll: 'REROLL',
  gift_box: 'GIFT',
  quicksand: 'SAND',
  campfire: 'FIRE',
};

function tileMaterial(kind: SquareKind, context: { readonly square: number; readonly even: boolean }): TileMaterial {
  const color = TILE_COLOR[kind] ?? (context.even ? 0xf3e9d2 : 0xe6d8b8);
  return new THREE.MeshLambertMaterial({ color });
}

function paintFace(ctx: CanvasRenderingContext2D, size: number, face: SquareFace): void {
  ctx.clearRect(0, 0, size, size);
  const word = face.tag || WORD[face.kind] || '';
  // The sizes were made for a picture of 0.9 tile units drawn on 128 pixels.
  const k = (size / 128) * (0.9 / FACE_UNITS);
  const middle = size / 2;
  ctx.fillStyle = '#3a3a3a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The finish has no number, just the word.
  const text = face.kind === 'finish' ? '' : face.number === 0 ? 'START' : String(face.number);
  if (text) {
    ctx.font = `bold ${(word ? 46 : 40) * k}px system-ui, sans-serif`;
    ctx.fillText(text, middle, middle + ((word ? 48 : 64) - 64) * k);
  }
  if (word) {
    ctx.font = `bold ${24 * k}px system-ui, sans-serif`;
    ctx.fillText(word, middle, middle + ((text ? 94 : 64) - 64) * k);
  }
}

export const classicTheme: Theme = {
  id: 'classic',
  name: 'Classic',
  scene: {
    background: 0xdfe8f2,
    ambient: { color: 0xffffff, intensity: 1.6 },
    sun: { color: 0xffffff, intensity: 1.6, position: [4, 10, 6] },
    shadows: false,
  },
  tile: { size: 0.94, thickness: 0.2, radius: 0, material: tileMaterial },
  // No pictures: everything is written on the tile.
  emblems: {
    start: null,
    finish: null,
    plain: null,
    ladder: null,
    snake: null,
    min: null,
    womp_womp: null,
    mice: null,
    gift_box: null,
    quicksand: null,
    campfire: null,
    little_story: null,
    helper: null,
    good_or_bad: null,
    the_x: null,
    reroll: null,
    tell_a_joke: null,
    miss_a_turn: null,
    swap_with_loser: null,
  },
  paintFace,
  base: { margin: 0, create: () => null },
  walls: { body: 0x2d3340, cap: 0x6b7388 },
  links: { ladder: 0x8b5a2b, snake: 0x2e9e5b },
  props: { cheese: 0xffcf3f, cheeseHole: 0xe2a516, pole: 0x8b5a2b, flagA: 0xd93b2b, flagB: 0xffffff },
  fx: {
    hoverGlow: 0xffffff,
    dust: [0xf3e9d2, 0xe6d8b8, 0xcfc3a6],
    womp: [0xc7a6e8, 0x9a7acb, 0xe3d3f5],
    crumbs: [0xffcf3f, 0xe2a516, 0xffe27a],
    sparkle: 0xfff1a8,
    wompGlow: 0xb08ae0,
    shield: 0x7fdcff,
  },
};
