import * as THREE from 'three';
import { disposeTree, easeOut, tween } from './threeUtils.js';

/**
 * The Mice Square. A mouse runs in to the figure that stopped on the square.
 * - It steals: the item pops out of the figure (a bang over the figure's head), the mouse leaps up,
 *   grabs it, and sprints away with it.
 * - It finds nothing: the mouse sniffs around, stands up and looks (a question mark), shakes its head,
 *   and trudges away with its head down.
 */

const SCALE = 1.25;
const INK = 0x2a2233;

export interface MouseModel {
  readonly group: THREE.Group;
  /** Tilts the mouse up (stands on its hind legs) and down (sniffing). */
  readonly pivot: THREE.Group;
  readonly tail: THREE.Group;
}

export function buildMouse(): MouseModel {
  const fur = new THREE.MeshLambertMaterial({ color: 0x9aa3b2 });
  const light = new THREE.MeshLambertMaterial({ color: 0xc9d0da });
  const pink = new THREE.MeshLambertMaterial({ color: 0xf2a0b4 });
  const ink = new THREE.MeshBasicMaterial({ color: INK });

  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = 0.14;
  group.add(pivot);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), fur);
  body.scale.set(1.5, 0.95, 1);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), light);
  belly.scale.set(1.4, 0.6, 0.85);
  belly.position.set(0.02, -0.06, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), fur);
  head.position.set(0.2, 0.04, 0);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 12), light);
  snout.rotation.z = -Math.PI / 2;
  snout.position.set(0.31, 0.02, 0);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), pink);
  nose.position.set(0.38, 0.02, 0);
  pivot.add(body, belly, head, snout, nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 16), fur);
    ear.rotation.x = Math.PI / 2;
    ear.position.set(0.15, 0.14, side * 0.075);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 14), pink);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(0.15, 0.14, side * 0.077);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), ink);
    eye.position.set(0.27, 0.08, side * 0.05);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), pink);
    foot.scale.set(1.3, 0.7, 1);
    foot.position.set(0.1, -0.12, side * 0.09);
    const backFoot = foot.clone();
    backFoot.position.set(-0.1, -0.12, side * 0.09);
    pivot.add(ear, inner, eye, foot, backFoot);
  }

  // The tail hangs from the back of the body and wiggles around that point.
  const tail = new THREE.Group();
  tail.position.set(-0.2, -0.04, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.12, 0.0, 0.05),
    new THREE.Vector3(-0.24, 0.05, -0.03),
    new THREE.Vector3(-0.34, 0.1, 0.04),
  ]);
  tail.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.014, 6), pink));
  pivot.add(tail);

  group.scale.setScalar(0.001);
  return { group, pivot, tail };
}

/** A round speech bubble with one symbol in it, always facing the camera. */
function bubble(symbol: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 64, 70);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return makeSprite(texture, 0.5);
}

function makeSprite(map: THREE.Texture, size: number): THREE.Sprite {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }));
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 10;
  sprite.userData.size = size;
  return sprite;
}

/** Loads the picture of an item as a texture (the picture is an SVG image). */
export async function loadTexture(url: string): Promise<THREE.Texture> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function disposeSprite(sprite: THREE.Sprite): void {
  sprite.material.map?.dispose();
  sprite.material.dispose();
}

/** Pops a sprite up to its size with a little overshoot. */
function pop(sprite: THREE.Sprite, ms: number): Promise<void> {
  const size = sprite.userData.size as number;
  return tween(ms, (t) => {
    const k = t < 0.7 ? easeOut(t / 0.7) * 1.25 : 1.25 - 0.25 * ((t - 0.7) / 0.3);
    sprite.scale.set(size * k, size * k, 1);
  });
}

const wait = (ms: number): Promise<void> => tween(ms, () => undefined);

const yawOf = (direction: THREE.Vector3): number => Math.atan2(-direction.z, direction.x);

export interface MouseVisit {
  readonly scene: THREE.Scene;
  /** The figure that stopped on the square: it shakes when robbed. */
  readonly token: THREE.Object3D;
  /** Where the figure stands, on the tile. */
  readonly spot: THREE.Vector3;
  /** Height above the figure's head, where the bubble goes. */
  readonly headY: number;
  /** The picture of the stolen item, or null when the mouse found nothing to steal. */
  readonly loot: THREE.Texture | null;
  /** Called the moment the item pops out of the figure (the item list can drop it then). */
  readonly onGrab?: () => void;
}

/** Plays the whole visit. Resolves when the mouse is gone. */
export async function playMouseVisit(visit: MouseVisit): Promise<void> {
  const { scene, token, spot } = visit;
  const mouse = buildMouse();
  const { group, pivot, tail } = mouse;
  scene.add(group);

  // The mouse comes from the front left (the side facing the camera, so the figure never hides it),
  // stops in front of the figure, and leaves the same way.
  const start = spot.clone().addScaledVector(new THREE.Vector3(-0.45, 0, 1).normalize(), 1.7);
  const toward = spot.clone().sub(start).setY(0).normalize();
  const stop = spot.clone().addScaledVector(toward, -0.42);
  const away = toward.clone().negate();
  const ground = spot.y;
  group.position.copy(start).setY(ground);
  group.rotation.y = yawOf(toward);

  const extras: THREE.Sprite[] = [];
  const addSprite = (sprite: THREE.Sprite): THREE.Sprite => {
    scene.add(sprite);
    extras.push(sprite);
    return sprite;
  };
  /** Runs the mouse from where it is to `to` while hopping (or trudging), with the tail wiggling. */
  const run = (to: THREE.Vector3, ms: number, hop: number, ease: (t: number) => number, follow?: () => void): Promise<void> => {
    const from = group.position.clone().setY(0);
    const hops = Math.max(2, Math.round(ms / 110));
    return tween(ms, (t) => {
      group.position.copy(from).lerp(to.clone().setY(0), ease(t));
      group.position.y = ground + Math.abs(Math.sin(t * Math.PI * hops)) * hop;
      tail.rotation.y = Math.sin(t * hops * Math.PI * 2) * 0.5;
      follow?.();
    });
  };
  const turnTo = (yaw: number, ms: number): Promise<void> => {
    const from = group.rotation.y;
    // The short way round.
    const delta = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
    return tween(ms, (t) => {
      group.rotation.y = from + delta * easeOut(t);
    });
  };
  const grow = (): Promise<void> =>
    tween(140, (t) => {
      group.scale.setScalar(Math.max(0.001, SCALE * easeOut(t)));
    });

  // Run in.
  await Promise.all([grow(), run(stop, 650, 0.07, easeOut)]);

  if (visit.loot) {
    // ---- It steals. ----
    visit.onGrab?.();
    const bang = addSprite(bubble('!', '#e8453c'));
    bang.position.set(spot.x, visit.headY, spot.z);
    const loot = addSprite(makeSprite(visit.loot, 0.62));
    const chest = new THREE.Vector3(spot.x, ground + 0.75, spot.z);
    loot.position.copy(chest);
    const originX = token.position.x;
    await Promise.all([
      pop(bang, 220),
      pop(loot, 260),
      tween(320, (t) => {
        token.position.x = originX + Math.sin(t * Math.PI * 6) * 0.05 * (1 - t);
      }),
      tween(260, (t) => {
        loot.position.y = chest.y + 0.45 * easeOut(t);
      }),
    ]);
    token.position.x = originX;

    // Leap up, grab the item, come down with it above the head.
    const grabAt = new THREE.Vector3(spot.x, ground + 1.0, spot.z).addScaledVector(toward, -0.32);
    const lootBase = loot.position.clone();
    await tween(300, (t) => {
      const k = easeOut(t);
      group.position.set(stop.x + (grabAt.x - stop.x) * k, ground + (grabAt.y - ground) * k, stop.z + (grabAt.z - stop.z) * k);
      pivot.rotation.z = 0.9 * k;
      tail.rotation.y = Math.sin(t * 20) * 0.6;
    });
    // Carried above the head, smaller, so the mouse stays visible under it.
    const CARRY_HEIGHT = 0.5;
    const CARRY_SIZE = 0.4;
    const carry = (): void => {
      loot.position.set(group.position.x, group.position.y + CARRY_HEIGHT, group.position.z);
    };
    await tween(120, (t) => {
      loot.position.lerpVectors(lootBase, new THREE.Vector3(group.position.x, group.position.y + CARRY_HEIGHT, group.position.z), t);
      const size = 0.62 + (CARRY_SIZE - 0.62) * t;
      loot.scale.set(size, size, 1);
    });
    await tween(320, (t) => {
      const k = t * t;
      group.position.set(grabAt.x + (stop.x - grabAt.x) * k, grabAt.y + (ground - grabAt.y) * k, grabAt.z + (stop.z - grabAt.z) * k);
      pivot.rotation.z = 0.9 * (1 - k);
      carry();
    });
    group.position.set(stop.x, ground, stop.z);
    pivot.rotation.z = 0;

    // Turn around and sprint away, fast and happy.
    await turnTo(yawOf(away), 140);
    const fade = tween(180, (t) => {
      (bang.material as THREE.SpriteMaterial).opacity = 1 - t;
    });
    await Promise.all([fade, run(start, 520, 0.1, (t) => t * t, carry)]);
  } else {
    // ---- It finds nothing. ----
    // Sniff around: nose down, three times.
    await tween(480, (t) => {
      pivot.rotation.z = -0.3 * Math.abs(Math.sin(t * Math.PI * 3));
      tail.rotation.y = Math.sin(t * 24) * 0.4;
    });
    // Stand up and look at the figure: a question mark.
    const question = addSprite(bubble('?', '#6b7a99'));
    question.position.set(group.position.x, ground + 0.78, group.position.z);
    await Promise.all([
      pop(question, 240),
      tween(250, (t) => {
        pivot.rotation.z = 0.75 * easeOut(t);
      }),
    ]);
    await wait(250);
    // Shake the head: no luck.
    const yaw = group.rotation.y;
    await tween(440, (t) => {
      group.rotation.y = yaw + Math.sin(t * Math.PI * 4) * 0.5 * (1 - t * 0.3);
    });
    group.rotation.y = yaw;
    // Slump, turn away, and trudge off with the head down.
    const fade = tween(300, (t) => {
      pivot.rotation.z = 0.75 - 0.9 * easeOut(t);
      group.scale.y = SCALE * (1 - 0.15 * easeOut(t));
      (question.material as THREE.SpriteMaterial).opacity = 1 - t;
    });
    await Promise.all([fade, turnTo(yawOf(away), 300)]);
    await run(start, 950, 0.02, (t) => t);
  }

  // Gone.
  await tween(140, (t) => {
    group.scale.setScalar(Math.max(0.001, SCALE * (1 - t)));
  });
  scene.remove(group);
  disposeTree(group);
  for (const sprite of extras) {
    scene.remove(sprite);
    disposeSprite(sprite);
  }
}
