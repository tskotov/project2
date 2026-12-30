import * as THREE from 'three';

/** A small deterministic random generator (the same seed gives the same wood). */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The grain of a piece of wood, drawn with code: a light grey picture of wavy grain lines and a knot or
 * two. It is meant to be multiplied by a color (the material's `color`), so the same grain makes pale
 * maple, red cherry or dark walnut. Different seeds give different pieces.
 */
export function drawWood(ctx: CanvasRenderingContext2D, size: number, seed: number): void {
  const random = generator(seed);
  ctx.fillStyle = '#f4f4f4';
  ctx.fillRect(0, 0, size, size);

  // Soft broad bands, like the light and dark growth rings.
  for (let y = -20; y < size + 20; y += 9 + random() * 10) {
    const shade = random() < 0.5 ? '#000000' : '#ffffff';
    ctx.globalAlpha = 0.025 + random() * 0.05;
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const phase = random() * Math.PI * 2;
    const amplitude = 2 + random() * 5;
    for (let x = 0; x <= size; x += 8) ctx.lineTo(x, y + Math.sin(x / 38 + phase) * amplitude);
    const thickness = 3 + random() * 8;
    for (let x = size; x >= 0; x -= 8) ctx.lineTo(x, y + thickness + Math.sin(x / 38 + phase) * amplitude);
    ctx.closePath();
    ctx.fill();
  }

  // Thin grain lines.
  ctx.lineCap = 'round';
  for (let i = 0; i < size / 3; i++) {
    const y = random() * size;
    const phase = random() * Math.PI * 2;
    const amplitude = 1 + random() * 4;
    const x0 = random() * size * 0.5 - 20;
    const length = size * (0.4 + random() * 0.8);
    ctx.globalAlpha = 0.05 + random() * 0.14;
    ctx.strokeStyle = random() < 0.8 ? '#5a3a1c' : '#ffffff';
    ctx.lineWidth = 0.6 + random() * 1.1;
    ctx.beginPath();
    for (let x = 0; x <= length; x += 6) {
      const px = x0 + x;
      const py = y + Math.sin(px / 30 + phase) * amplitude;
      if (x === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // A knot now and then: dark rings with the grain bending around them.
  if (random() < 0.55) {
    const kx = size * (0.15 + random() * 0.7);
    const ky = size * (0.15 + random() * 0.7);
    for (let r = 14; r > 2; r -= 3) {
      ctx.globalAlpha = 0.06 + (14 - r) * 0.012;
      ctx.strokeStyle = '#4a2c12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 1.9, r * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const knot = ctx.createRadialGradient(kx, ky, 1, kx, ky, 12);
    knot.addColorStop(0, 'rgba(60,34,14,0.55)');
    knot.addColorStop(1, 'rgba(60,34,14,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = knot;
    ctx.beginPath();
    ctx.ellipse(kx, ky, 26, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const cache = new Map<string, THREE.CanvasTexture>();

/**
 * A wood texture (cached: the same seed and size give the same texture object, so many tiles share it).
 * `repeat` makes the grain smaller by repeating it over a large surface.
 */
export function woodTexture(seed: number, repeat = 1, size = 256): THREE.CanvasTexture {
  const key = `${seed}:${repeat}:${size}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) drawWood(ctx, size, seed);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 4;
  cache.set(key, texture);
  return texture;
}
