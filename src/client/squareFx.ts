import * as THREE from 'three';
import type { SquareKind } from '../rules/index.js';
import { TILE_TOP } from './boardConstants.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildMouse } from './mouseFx.js';
import { ball, rand } from './particles.js';
import type { Theme } from './theme/index.js';
import { easeOut } from './threeUtils.js';

/**
 * The idle animations of the squares, the same in every theme (a theme only chooses the colors):
 * - Mice Square: a cheese, and now and then a mouse peeks out of its hole and looks around.
 * - Womp Womp: the sad face sways and the square glows purple.
 * - Min Square: the arrow nudges backwards now and then.
 * - Start: the arrow bobs forward ("go!").
 * - Finish: a flag waves, the square glows gold and sparkles float up.
 * - Reroll: a small die hops and tumbles every few seconds.
 * - Gift Box: the box hops and wiggles now and then, and sparkles fly out.
 * - Quicksand: ripples spread over the sand and bubbles rise and pop.
 * - Campfire: the square glows warm, sparks rise and a wisp of smoke drifts up.
 * - Squares that are not working yet: a slow golden glow.
 * Plain squares, ladders and snakes are still.
 */

/** What an animation can change about its square. */
export interface IdleView {
  /** Glow added to the tile (0 to 1), in `idleColor`. */
  idleGlow: number;
  readonly idleColor: THREE.Color;
}

export interface IdleHost {
  readonly theme: Theme;
  /** The square's group: its origin is the middle of the square on the ground, y = 0. */
  readonly group: THREE.Group;
  /** The picture on top of the tile. */
  readonly decal: THREE.Mesh;
  readonly view: IdleView;
  /** Whether a figure stands on the square right now. */
  readonly occupied: () => boolean;
}

export interface Idle {
  update(time: number, dt: number): void;
  dispose?(): void;
}

/** A position on the ground as the player sees it: `right` along the screen, `up` away from the camera. */
export function screenOffset(right: number, up: number): THREE.Vector3 {
  const k = Math.SQRT1_2;
  return new THREE.Vector3((right - up) * k, 0, (-right - up) * k);
}

/** Lets every part of an object cast and receive shadows. */
function shadowed<T extends THREE.Object3D>(object: T): T {
  object.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return object;
}

// ---- Mice Square: cheese and a peeking mouse ----

/** A wedge of cheese, its triangular side turned to the camera, with holes in that side. */
function buildCheese(theme: Theme): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.36, 0);
  shape.lineTo(0, 0.19);
  shape.closePath();
  const depth = 0.26;
  const wedge = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }),
    new THREE.MeshLambertMaterial({ color: theme.props.cheese }),
  );
  const holes = new THREE.MeshLambertMaterial({ color: theme.props.cheeseHole });
  for (const [x, y, r] of [
    [0.07, 0.05, 0.028],
    [0.17, 0.035, 0.02],
    [0.06, 0.12, 0.018],
  ] as const) {
    const hole = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), holes);
    hole.scale.z = 0.4;
    hole.position.set(x, y, depth);
    wedge.add(hole);
  }
  // The triangle faces the camera: its long side runs along the screen, the depth points at the camera.
  wedge.rotation.y = Math.PI / 4;
  return shadowed(wedge);
}

function miceIdle(host: IdleHost): Idle {
  const cheese = buildCheese(host.theme);
  // Back and to the left of the middle: put the middle of the wedge there.
  const middle = new THREE.Vector3(0.18, 0, 0.13).applyEuler(cheese.rotation);
  cheese.position.copy(screenOffset(-0.16, 0.3)).sub(middle).setY(TILE_TOP);
  host.group.add(cheese);

  // The mouse lives under the tile and comes up through the hole in the middle.
  const mouse = buildMouse();
  const body = mouse.group;
  body.scale.setScalar(0.8);
  body.rotation.y = -Math.PI / 4; // looks towards the camera
  const hiddenY = TILE_TOP - 0.55;
  const peekY = TILE_TOP - 0.1;
  body.position.set(0, hiddenY, 0);
  body.visible = false;
  shadowed(body);
  host.group.add(body);

  type Phase = 'hidden' | 'up' | 'look' | 'down';
  let phase: Phase = 'hidden';
  let wait = rand(2, 6);
  let height = 0;
  let looking = 0;
  return {
    update(time, dt) {
      if (host.occupied() && phase !== 'hidden' && phase !== 'down') phase = 'down';
      switch (phase) {
        case 'hidden':
          wait -= dt;
          if (wait <= 0 && !host.occupied()) phase = 'up';
          break;
        case 'up':
          height = Math.min(1, height + dt / 0.35);
          if (height >= 1) {
            phase = 'look';
            looking = rand(1.2, 2.4);
          }
          break;
        case 'look':
          looking -= dt;
          if (looking <= 0) phase = 'down';
          break;
        case 'down':
          height = Math.max(0, height - dt / 0.3);
          if (height <= 0) {
            phase = 'hidden';
            wait = rand(4, 9);
          }
          break;
      }
      body.visible = height > 0.001;
      body.position.y = hiddenY + (peekY - hiddenY) * easeOut(height);
      // Look around: turn left and right, sniff up and down, twitch the tail.
      const look = phase === 'look' ? 1 : 0;
      body.rotation.y = -Math.PI / 4 + Math.sin(time * 2.2) * 0.55 * look;
      mouse.pivot.rotation.z = 0.85 * easeOut(height) + Math.sin(time * 7) * 0.05 * look;
      mouse.tail.rotation.y = Math.sin(time * 9) * 0.5;
    },
    dispose() {
      host.group.remove(cheese, body);
      cheese.geometry.dispose();
    },
  };
}

// ---- Womp Womp ----

function wompIdle(host: IdleHost): Idle {
  host.view.idleColor.set(host.theme.fx.wompGlow);
  return {
    update(time) {
      host.decal.rotation.z = Math.sin(time * 1.7) * 0.12;
      host.view.idleGlow = 0.14 + 0.1 * Math.sin(time * 2.2);
    },
  };
}

// ---- Min Square: the arrow nudges back ----

function minIdle(host: IdleHost): Idle {
  const rest = host.decal.position.clone();
  const offset = rand(0, 2);
  return {
    update(time) {
      const phase = (time + offset) % 2.4;
      const nudge = phase < 0.5 ? Math.sin((phase / 0.5) * Math.PI) : 0;
      host.decal.position.copy(rest).add(screenOffset(-0.07 * nudge, 0));
    },
  };
}

// ---- Start: the arrow bobs forward ----

function startIdle(host: IdleHost): Idle {
  const rest = host.decal.position.clone();
  return {
    update(time) {
      host.decal.position.copy(rest).add(screenOffset(0.03 * Math.sin(time * 3.2), 0));
    },
  };
}

// ---- Finish: a waving flag and sparkles ----

function starTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 === 0 ? 30 : 7;
      const angle = (i * Math.PI) / 4 - Math.PI / 2;
      ctx.lineTo(32 + Math.cos(angle) * radius, 32 + Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

function checkerTexture(a: number, b: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 80;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 5; x++) {
        ctx.fillStyle = `#${((x + y) % 2 === 0 ? a : b).toString(16).padStart(6, '0')}`;
        ctx.fillRect(x * 16, y * 16, 16, 16);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function finishIdle(host: IdleHost): Idle {
  const { theme, group } = host;
  host.view.idleColor.set(theme.fx.sparkle);

  // The pole stands in the back corner, the flag waves from its top towards the right of the screen.
  const base = screenOffset(0.3, 0.3);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.8, 8),
    new THREE.MeshLambertMaterial({ color: theme.props.pole }),
  );
  pole.position.set(base.x, TILE_TOP + 0.4, base.z);
  const flagGroup = new THREE.Group();
  flagGroup.position.set(base.x, TILE_TOP + 0.66, base.z);
  flagGroup.rotation.y = Math.PI / 4;
  const flagTexture = checkerTexture(theme.props.flagA, theme.props.flagB);
  const geometry = new THREE.PlaneGeometry(0.34, 0.22, 10, 4);
  const flag = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: flagTexture, side: THREE.DoubleSide }));
  flag.position.x = 0.17;
  flagGroup.add(flag);
  group.add(shadowed(pole), shadowed(flagGroup));
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const flat = Float32Array.from(positions.array);

  // Sparkles drifting up from the square.
  const texture = starTexture();
  const sparkles = Array.from({ length: 5 }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, color: theme.fx.sparkle, transparent: true, depthWrite: false }),
    );
    sprite.renderOrder = 5;
    group.add(sprite);
    return { sprite, phase: i / 5, x: rand(-0.3, 0.3), z: rand(-0.3, 0.3), speed: rand(0.8, 1.2) };
  });

  return {
    update(time) {
      for (let i = 0; i < positions.count; i++) {
        const x = flat[i * 3] ?? 0;
        const u = (x + 0.17) / 0.34; // 0 at the pole, 1 at the free end
        positions.setZ(i, Math.sin(u * 6 - time * 5) * 0.035 * u);
      }
      positions.needsUpdate = true;
      for (const s of sparkles) {
        const p = (time * 0.4 * s.speed + s.phase) % 1;
        const fade = Math.sin(p * Math.PI);
        s.sprite.position.set(s.x + Math.sin(time + s.phase * 9) * 0.05, TILE_TOP + 0.15 + p * 0.9, s.z);
        const size = 0.06 + 0.11 * fade;
        s.sprite.scale.set(size, size, 1);
        s.sprite.material.opacity = fade;
      }
      host.view.idleGlow = 0.16 + 0.1 * Math.sin(time * 2.4);
    },
    dispose() {
      for (const s of sparkles) s.sprite.material.dispose();
      texture.dispose();
      flagTexture.dispose();
      geometry.dispose();
    },
  };
}

// ---- Reroll: a small die hops and tumbles ----

/** One face of a die: a wooden square with pips (1 to 6). */
function dieFace(pips: number): THREE.CanvasTexture {
  const layouts: Record<number, readonly (readonly [number, number])[]> = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
  };
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fbf6ea';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#d9cdb0';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 60, 60);
    ctx.fillStyle = '#2a2233';
    for (const [col, row] of layouts[pips] ?? []) {
      ctx.beginPath();
      ctx.arc(16 + col * 16, 16 + row * 16, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function rerollIdle(host: IdleHost): Idle {
  const faces = [1, 2, 3, 4, 5, 6].map(dieFace);
  const cube = new THREE.Mesh(
    new RoundedBoxGeometry(0.17, 0.17, 0.17, 3, 0.025),
    faces.map((map) => new THREE.MeshLambertMaterial({ map })),
  );
  const rest = TILE_TOP + 0.085;
  const home = screenOffset(0, 0.36);
  cube.position.set(home.x, rest, home.z);
  cube.rotation.set(0.5, 0.6, 0.1);
  shadowed(cube);
  host.group.add(cube);

  const HOP = 0.7;
  const spin = new THREE.Vector3(rand(3, 5), rand(2, 4), rand(1, 3));
  let wait = rand(0.5, 2.5);
  let hop = -1; // seconds into the hop, or -1 while resting
  return {
    update(_time, dt) {
      if (hop < 0) {
        wait -= dt;
        if (wait <= 0) {
          hop = 0;
          spin.set(rand(5, 9), rand(3, 7), rand(2, 5));
        }
        return;
      }
      hop += dt;
      const t = Math.min(1, hop / HOP);
      cube.position.y = rest + Math.sin(t * Math.PI) * 0.34;
      cube.rotation.x += spin.x * dt * (1 - t * 0.5);
      cube.rotation.y += spin.y * dt * (1 - t * 0.5);
      cube.rotation.z += spin.z * dt * (1 - t * 0.5);
      host.view.idleColor.set(0x6fe0a0);
      host.view.idleGlow = 0.12 * Math.sin(t * Math.PI);
      if (t >= 1) {
        hop = -1;
        wait = rand(2.5, 5);
        cube.position.y = rest;
        host.view.idleGlow = 0;
      }
    },
    dispose() {
      host.group.remove(cube);
      cube.geometry.dispose();
      for (const map of faces) map.dispose();
    },
  };
}

// ---- Gift Box: the box hops and wiggles, sparkles fly out ----

function giftIdle(host: IdleHost): Idle {
  const { theme, group } = host;
  const rest = host.decal.position.clone();
  const texture = starTexture();
  const sparkles = Array.from({ length: 5 }, () => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, color: theme.fx.sparkle, transparent: true, depthWrite: false }),
    );
    sprite.renderOrder = 5;
    sprite.visible = false;
    group.add(sprite);
    return { sprite, dx: rand(-0.3, 0.3), dz: rand(-0.3, 0.3) };
  });

  const WIGGLE = 0.9;
  let wait = rand(1, 4);
  let wiggle = -1; // seconds into the wiggle, or -1 while resting
  return {
    update(_time, dt) {
      if (wiggle < 0) {
        wait -= dt;
        if (wait <= 0 && !host.occupied()) wiggle = 0;
        return;
      }
      wiggle += dt;
      const t = Math.min(1, wiggle / WIGGLE);
      host.decal.position.y = rest.y + Math.max(0, Math.sin(t * Math.PI * 2)) * 0.05;
      host.decal.rotation.z = Math.sin(t * Math.PI * 6) * 0.14 * (1 - t);
      // The sparkles fly out in the second half and fade.
      const fly = Math.max(0, (t - 0.3) / 0.7);
      for (const s of sparkles) {
        s.sprite.visible = fly > 0 && fly < 1;
        s.sprite.position.set(s.dx * fly * 1.2, TILE_TOP + 0.2 + fly * 0.5, s.dz * fly * 1.2);
        const size = 0.05 + 0.1 * Math.sin(fly * Math.PI);
        s.sprite.scale.set(size, size, 1);
        s.sprite.material.opacity = 1 - fly;
      }
      if (t >= 1) {
        wiggle = -1;
        wait = rand(3.5, 7);
        host.decal.position.y = rest.y;
        host.decal.rotation.z = 0;
        for (const s of sparkles) s.sprite.visible = false;
      }
    },
    dispose() {
      for (const s of sparkles) {
        group.remove(s.sprite);
        s.sprite.material.dispose();
      }
      texture.dispose();
    },
  };
}

// ---- Quicksand: ripples over the sand and rising bubbles ----

function quicksandIdle(host: IdleHost): Idle {
  const { group } = host;
  host.view.idleColor.set(0xc99a4a);
  const SAND = 0x8a5a22;
  const rings = Array.from({ length: 2 }, (_, i) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.2, 32),
      new THREE.MeshBasicMaterial({ color: SAND, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = TILE_TOP + 0.012;
    ring.renderOrder = 4;
    group.add(ring);
    return { ring, offset: i * 1.4 };
  });
  const bubbles = Array.from({ length: 3 }, (_, i) => {
    const bubble = ball(0.05, 0xf3e2b0, 0.9);
    bubble.visible = false;
    group.add(bubble);
    return { bubble, period: rand(2.2, 3.4), offset: i * 0.9, x: 0, z: 0, last: -1 };
  });

  return {
    update(time) {
      const away = host.occupied();
      for (const { ring, offset } of rings) {
        const p = ((time + offset) % 2.8) / 2.8;
        ring.visible = !away;
        ring.scale.setScalar(0.4 + 2.2 * p);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - p);
      }
      for (const b of bubbles) {
        const cycle = Math.floor((time + b.offset) / b.period);
        if (cycle !== b.last) {
          b.last = cycle;
          b.x = rand(-0.28, 0.28);
          b.z = rand(-0.28, 0.28);
        }
        const p = (((time + b.offset) % b.period) / b.period) * 1.25;
        // Rises, then pops (it swells and is gone).
        b.bubble.visible = !away && p < 1;
        const pop = Math.max(0, (p - 0.8) / 0.2);
        b.bubble.position.set(b.x, TILE_TOP + 0.02 + Math.min(p, 0.8) * 0.18, b.z);
        b.bubble.scale.setScalar(0.5 + 0.6 * Math.min(p, 0.8) + pop * 0.8);
        (b.bubble.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - pop);
      }
      host.view.idleGlow = 0.05 + 0.04 * Math.sin(time * 1.6);
    },
    dispose() {
      for (const { ring } of rings) {
        group.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
      }
      for (const { bubble } of bubbles) {
        group.remove(bubble);
        bubble.geometry.dispose();
        (bubble.material as THREE.Material).dispose();
      }
    },
  };
}

// ---- Campfire: a warm glow, rising sparks and a wisp of smoke ----

function campfireIdle(host: IdleHost): Idle {
  const { group } = host;
  host.view.idleColor.set(0xff8a2a);
  const texture = starTexture();
  const sparks = Array.from({ length: 4 }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, color: i % 2 === 0 ? 0xffb347 : 0xffe08a, transparent: true, depthWrite: false }),
    );
    sprite.renderOrder = 5;
    group.add(sprite);
    return { sprite, phase: i / 4, x: rand(-0.15, 0.15), z: rand(-0.15, 0.15), speed: rand(0.7, 1.1) };
  });
  const smoke = ball(0.09, 0xb9b4ac, 0.5);
  smoke.visible = false;
  group.add(smoke);

  return {
    update(time) {
      const away = host.occupied();
      for (const s of sparks) {
        const p = (time * 0.5 * s.speed + s.phase) % 1;
        const fade = Math.sin(p * Math.PI);
        s.sprite.visible = !away;
        s.sprite.position.set(s.x + Math.sin(time * 2 + s.phase * 7) * 0.05, TILE_TOP + 0.28 + p * 0.7, s.z);
        const size = 0.03 + 0.06 * fade;
        s.sprite.scale.set(size, size, 1);
        s.sprite.material.opacity = fade;
      }
      const p = (time * 0.22) % 1;
      smoke.visible = !away;
      smoke.position.set(0.05 * Math.sin(time), TILE_TOP + 0.4 + p * 0.8, 0);
      smoke.scale.setScalar(0.7 + p * 1.6);
      (smoke.material as THREE.MeshBasicMaterial).opacity = 0.4 * Math.sin(p * Math.PI);
      // A flickering glow; it stays warm (and stronger) while a figure rests there.
      const flicker = 0.5 * Math.sin(time * 9) * Math.sin(time * 5.3) + 0.5;
      host.view.idleGlow = (away ? 0.22 : 0.12) + 0.08 * flicker;
    },
    dispose() {
      for (const s of sparks) {
        group.remove(s.sprite);
        s.sprite.material.dispose();
      }
      group.remove(smoke);
      smoke.geometry.dispose();
      (smoke.material as THREE.Material).dispose();
      texture.dispose();
    },
  };
}

// ---- Squares that are not working yet ----

function mysteryIdle(host: IdleHost): Idle {
  host.view.idleColor.set(0xffd27a);
  return {
    update(time) {
      host.view.idleGlow = 0.05 + 0.05 * Math.sin(time * 1.5);
    },
  };
}

/** The idle animation of a kind of square, or null when it stands still. */
export function createIdle(kind: SquareKind, host: IdleHost): Idle | null {
  switch (kind) {
    case 'mice':
      return miceIdle(host);
    case 'womp_womp':
      return wompIdle(host);
    case 'min':
      return minIdle(host);
    case 'start':
      return startIdle(host);
    case 'finish':
      return finishIdle(host);
    case 'reroll':
      return rerollIdle(host);
    case 'gift_box':
      return giftIdle(host);
    case 'quicksand':
      return quicksandIdle(host);
    case 'campfire':
      return campfireIdle(host);
    case 'plain':
    case 'ladder':
    case 'snake':
      return null;
    default:
      return mysteryIdle(host);
  }
}
