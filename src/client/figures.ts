import * as THREE from 'three';
import { CHARACTERS, type Character } from '../rules/index.js';
import { HEAD_VIEW, figureSvg, figureViewBox } from './figureArt.js';

/** Size of a figure in the 3D world (a board square is 1 x 1). */
export const FIGURE_HEIGHT = 1.4;

/** The width of a figure's paper in the 3D world (a figure with wings is wider). */
export function figureWidth(character: Character): number {
  const view = figureViewBox(character);
  return (FIGURE_HEIGHT * view.width) / view.height;
}

const TEXTURE_SCALE = 3; // drawing pixels per SVG unit, so figures stay sharp on large screens

interface Entry {
  readonly canvas: HTMLCanvasElement;
  loaded: boolean;
  /** Textures created before the drawing was ready: they need an update when it is. */
  readonly waiting: THREE.Texture[];
}

const entries = new Map<Character, Entry>();

/** The drawing of a character, rasterized once and reused by every game. */
function entryOf(character: Character): Entry {
  const existing = entries.get(character);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  const view = figureViewBox(character);
  canvas.width = view.width * TEXTURE_SCALE;
  canvas.height = view.height * TEXTURE_SCALE;
  const entry: Entry = { canvas, loaded: false, waiting: [] };
  entries.set(character, entry);

  const image = new Image();
  image.onload = () => {
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    entry.loaded = true;
    for (const texture of entry.waiting.splice(0)) texture.needsUpdate = true;
  };
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(figureSvg(character))}`;
  return entry;
}

/** Starts drawing all figures, so they are ready when the first game starts. */
export function preloadFigures(): void {
  for (const character of CHARACTERS) entryOf(character);
}

/**
 * The picture of a character as a texture. If the drawing is not ready yet, the texture is
 * transparent until it is.
 */
export function figureTexture(character: Character): THREE.CanvasTexture {
  const entry = entryOf(character);
  const texture = new THREE.CanvasTexture(entry.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (!entry.loaded) entry.waiting.push(texture);
  return texture;
}

const heads = new Map<Character, string>();

/** The head of a character as an image address (for <img src>), for portraits. */
export function headImageUrl(character: Character): string {
  let url = heads.get(character);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(figureSvg(character, HEAD_VIEW))}`;
    heads.set(character, url);
  }
  return url;
}
