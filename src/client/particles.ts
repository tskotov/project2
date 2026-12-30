import * as THREE from 'three';
import { disposeTree, easeOut, tween } from './threeUtils.js';

/** Small effects shared by the board animations: smoke and dust puffs, flying bits. */

export const rand = (min: number, max: number): number => min + Math.random() * (max - min);

export function ball(radius: number, color: number, opacity: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 14, 14),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity }),
  );
}

/** Temporary objects: added to the scene, removed and freed when the effect ends. */
export class Props {
  constructor(private readonly scene: THREE.Scene) {}

  add<T extends THREE.Object3D>(object: T): T {
    this.scene.add(object);
    return object;
  }

  remove(object: THREE.Object3D): void {
    this.scene.remove(object);
    disposeTree(object);
  }
}

export interface PuffOptions {
  /** Colors to pick from (default: shades of grey). */
  readonly colors?: readonly number[];
  /** Size of one puff (default 1; dust is smaller). */
  readonly size?: number;
}

/** Soft puffs of smoke or dust that drift up, grow and fade. Resolves when they are gone. */
export function smoke(
  props: Props,
  at: THREE.Vector3,
  count: number,
  spread: number,
  rise: number,
  ms: number,
  options: PuffOptions = {},
): Promise<void> {
  const size = options.size ?? 1;
  return Promise.all(
    Array.from({ length: count }, () => {
      const shade = rand(0.62, 0.92);
      const picked = options.colors?.[Math.floor(Math.random() * options.colors.length)];
      const color = picked ?? new THREE.Color(shade, shade, shade * 1.02).getHex();
      const puff = props.add(ball(rand(0.1, 0.17) * size, color, 0.85));
      const start = at.clone().add(new THREE.Vector3(rand(-spread, spread), rand(0, 0.15), rand(-spread, spread)));
      const drift = new THREE.Vector3(rand(-spread, spread), rise * rand(0.7, 1.2), rand(-spread, spread));
      puff.position.copy(start);
      return tween(ms * rand(0.8, 1.2), (t) => {
        puff.position.copy(start).addScaledVector(drift, easeOut(t));
        puff.scale.setScalar(1 + 2.2 * t);
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - t);
      }).then(() => props.remove(puff));
    }),
  ).then(() => undefined);
}

export interface DebrisOptions {
  readonly colors?: readonly number[];
  /** How many bits (default 16). */
  readonly count?: number;
  /** How far and high they fly: 1 is a hit of the cannon, 0.4 is a few crumbs (default 1). */
  readonly power?: number;
  /** Size of one bit (default 1). */
  readonly size?: number;
}

/** Bits (of tile, wood, crumbs) thrown up from a point. Resolves when they are gone. */
export function debris(props: Props, at: THREE.Vector3, ms: number, options: DebrisOptions = {}): Promise<void> {
  const colors = options.colors ?? [0xf3e9d2, 0xe6d8b8, 0x8a7a5a, 0x4a4040];
  const power = options.power ?? 1;
  const size0 = options.size ?? 1;
  return Promise.all(
    Array.from({ length: options.count ?? 16 }, () => {
      const size = rand(0.05, 0.1) * size0;
      const bit = props.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(size, size, size),
          new THREE.MeshLambertMaterial({ color: colors[Math.floor(Math.random() * colors.length)] ?? 0x8a7a5a }),
        ),
      );
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.9, 2.2) * power;
      const velocity = new THREE.Vector3(Math.cos(angle) * speed, rand(2.4, 4.2) * power, Math.sin(angle) * speed);
      const spin = new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      const seconds = ms / 1000;
      return tween(ms, (t) => {
        const s = t * seconds;
        bit.position.set(
          at.x + velocity.x * s,
          Math.max(at.y, at.y + 0.1 + velocity.y * s - 4.9 * s * s),
          at.z + velocity.z * s,
        );
        bit.rotation.set(spin.x * s, spin.y * s, spin.z * s);
        bit.scale.setScalar(t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      }).then(() => props.remove(bit));
    }),
  ).then(() => undefined);
}
