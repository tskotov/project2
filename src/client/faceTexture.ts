import * as THREE from 'three';
import type { SquareFace, Theme } from './theme/index.js';

/** The size, in pixels, of the picture painted on the top of a square. */
export const FACE_SIZE = 448;

/** Emblem pictures (SVG drawings), loaded once. `null` while loading. */
const images = new Map<string, HTMLImageElement | null>();
const loading = new Map<string, Promise<void>>();

function loadEmblem(svg: string): Promise<void> {
  const existing = loading.get(svg);
  if (existing) return existing;
  images.set(svg, null);
  const promise = new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = () => {
      images.set(svg, image);
      resolve();
    };
    image.onerror = () => resolve(); // a broken drawing leaves the square without its picture
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  loading.set(svg, promise);
  return promise;
}

/** Starts loading all the emblems of a theme, so squares have their pictures from the start. */
export function preloadEmblems(theme: Theme): Promise<void> {
  const svgs = new Set(Object.values(theme.emblems).filter((svg): svg is string => svg !== null));
  return Promise.all([...svgs].map(loadEmblem)).then(() => undefined);
}

/**
 * The picture on top of a square, painted by the theme. If the emblem is still loading, the square is
 * painted without it first and repainted when it arrives.
 */
export function createFaceTexture(theme: Theme, face: SquareFace): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_SIZE;
  canvas.height = FACE_SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const svg = theme.emblems[face.kind];
  const paint = (): void => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    theme.paintFace(ctx, FACE_SIZE, face, svg ? (images.get(svg) ?? null) : null);
    texture.needsUpdate = true;
  };
  paint();
  if (svg && images.get(svg) == null) void loadEmblem(svg).then(paint);
  return texture;
}
