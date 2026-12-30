import * as THREE from 'three';
import { disposeTree, easeOut, tween } from './threeUtils.js';

/** The look of Timo's Cannon on the board: a toy cannon appears, fires, and the ball hits a square. */

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

function buildCannon(): { group: THREE.Group; barrel: THREE.Group; muzzle: THREE.Object3D } {
  const iron = new THREE.MeshLambertMaterial({ color: 0x56657a });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2f3a4a });
  const wood = new THREE.MeshLambertMaterial({ color: 0xa8693a });
  const hub = new THREE.MeshLambertMaterial({ color: 0xf2cf8d });

  const group = new THREE.Group();
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.26), wood);
  carriage.position.y = 0.2;
  group.add(carriage);
  for (const z of [-0.17, 0.17]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20), wood);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(0, 0.17, z);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.075, 12), hub);
    cap.rotation.x = Math.PI / 2;
    cap.position.copy(wheel.position);
    group.add(wheel, cap);
  }

  // The barrel points along +x and is tilted up.
  const barrel = new THREE.Group();
  barrel.position.y = 0.3;
  barrel.rotation.z = 0.62;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.62, 18), iron);
  tube.rotation.z = -Math.PI / 2;
  tube.position.x = 0.2;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 18), dark);
  ring.rotation.z = -Math.PI / 2;
  ring.position.x = 0.5;
  const breech = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), dark);
  breech.position.x = -0.1;
  const muzzle = new THREE.Object3D();
  muzzle.position.x = 0.58;
  barrel.add(tube, ring, breech, muzzle);
  group.add(barrel);
  return { group, barrel, muzzle };
}

function ball(radius: number, color: number, opacity: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 14, 14),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity }),
  );
}

/** Temporary objects: added to the scene, removed and freed when the effect ends. */
class Props {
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

/** Soft grey smoke puffs that drift up, grow and fade. Not awaited by the shot. */
function smoke(props: Props, at: THREE.Vector3, count: number, spread: number, rise: number, ms: number): Promise<void> {
  return Promise.all(
    Array.from({ length: count }, () => {
      const shade = rand(0.62, 0.92);
      const puff = props.add(ball(rand(0.1, 0.17), new THREE.Color(shade, shade, shade * 1.02).getHex(), 0.85));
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

/** Bits of tile and dust thrown up by the hit. Not awaited by the shot. */
function debris(props: Props, at: THREE.Vector3, ms: number): Promise<void> {
  const colors = [0xf3e9d2, 0xe6d8b8, 0x8a7a5a, 0x4a4040];
  return Promise.all(
    Array.from({ length: 16 }, () => {
      const size = rand(0.05, 0.1);
      const bit = props.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(size, size, size),
          new THREE.MeshLambertMaterial({ color: colors[Math.floor(Math.random() * colors.length)] ?? 0x8a7a5a }),
        ),
      );
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.9, 2.2);
      const velocity = new THREE.Vector3(Math.cos(angle) * speed, rand(2.4, 4.2), Math.sin(angle) * speed);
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

export interface CannonShot {
  readonly scene: THREE.Scene;
  /** Where the player who uses the cannon stands. */
  readonly shooter: THREE.Vector3;
  /** The center of the square that is hit (on the tile surface). */
  readonly target: THREE.Vector3;
  /** Shakes the view. */
  shake(ms: number, amplitude: number): Promise<void>;
}

/**
 * The whole shot: the cannon pops up next to the shooter and turns to the target, fires (flash,
 * smoke, recoil), the ball flies in a high arc and hits the square (flash, shock ring, flying
 * debris, smoke, the view shakes), the cannon goes away. Resolves just after the hit; the
 * dust keeps settling after that.
 */
export async function playCannonShot(shot: CannonShot): Promise<void> {
  const props = new Props(shot.scene);
  const { target } = shot;

  // The cannon stands to the screen-left of the shooter, aimed at the target.
  const screenLeft = new THREE.Vector3(-1, 0, 1).normalize();
  const base = shot.shooter.clone().setY(target.y).addScaledVector(screenLeft, 0.62);
  const toTarget = target.clone().sub(base).setY(0);
  const { group, barrel, muzzle } = buildCannon();
  group.position.copy(base);
  group.rotation.y = Math.atan2(-toTarget.z, toTarget.x);
  group.scale.setScalar(0.001);
  props.add(group);

  // Pop up with a little overshoot.
  await tween(260, (t) => group.scale.setScalar(Math.max(0.001, easeOut(t) * (1 + 0.15 * Math.sin(t * Math.PI)))));
  await tween(220, () => undefined);

  // Fire: flash and smoke at the muzzle, recoil, and the ball leaves.
  group.updateMatrixWorld(true);
  const mouth = muzzle.getWorldPosition(new THREE.Vector3());
  const flash = props.add(ball(0.2, 0xffd27a, 1));
  flash.position.copy(mouth);
  void tween(160, (t) => {
    flash.scale.setScalar(0.6 + 1.4 * t);
    (flash.material as THREE.MeshBasicMaterial).opacity = 1 - t;
  }).then(() => props.remove(flash));
  void smoke(props, mouth, 5, 0.18, 0.5, 700);
  void tween(260, (t) => {
    barrel.position.x = -0.14 * Math.sin(Math.PI * Math.min(1, t * 1.4)) * (1 - t);
  }).then(() => {
    barrel.position.x = 0;
  });

  const cannonball = props.add(ball(0.13, 0x20242c, 1));
  const shadow = props.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.15, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  const end = target.clone().setY(target.y + 0.13);
  const distance = mouth.distanceTo(end);
  const height = 2.6 + distance * 0.22;
  await tween(520 + distance * 55, (t) => {
    const p = mouth.clone().lerp(end, t);
    p.y += 4 * height * t * (1 - t);
    cannonball.position.copy(p);
    shadow.position.set(p.x, target.y + 0.02, p.z);
    shadow.scale.setScalar(Math.max(0.3, 1 - (p.y - target.y) / 4));
    cannonball.rotation.x = t * 9;
  });
  props.remove(cannonball);
  props.remove(shadow);

  // Impact.
  const hit = target.clone().setY(target.y + 0.2);
  const burst = props.add(ball(0.5, 0xfff1b0, 1));
  const core = props.add(ball(0.5, 0xff8a2b, 0.95));
  burst.position.copy(hit);
  core.position.copy(hit);
  const ring = props.add(
    new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.5, 44),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    ),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(target.x, target.y + 0.04, target.z);

  void debris(props, hit, 900);
  void smoke(props, hit, 9, 0.35, 0.9, 900);
  await Promise.all([
    tween(300, (t) => {
      burst.scale.setScalar(0.3 + 1.5 * easeOut(t));
      (burst.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      core.scale.setScalar(0.2 + 1.0 * easeOut(t));
      (core.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - t) ** 1.5;
    }),
    tween(520, (t) => {
      ring.scale.setScalar(0.5 + 1.9 * easeOut(t));
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
    }),
    shot.shake(320, 0.16),
    tween(260, () => undefined).then(() =>
      tween(260, (t) => group.scale.setScalar(Math.max(0.001, 1 - easeOut(t)))),
    ),
  ]);
  for (const piece of [burst, core, ring, group]) props.remove(piece);
}
