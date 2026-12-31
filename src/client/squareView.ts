import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SquareKind } from '../rules/index.js';
import { TILE_TOP } from './boardConstants.js';
import { createFaceTexture } from './faceTexture.js';
import { createIdle, type Idle } from './squareFx.js';
import { FACE_UNITS, type SquareFace, type Theme, type TileMaterial } from './theme/index.js';

/** How high a square lifts when the mouse is over it (and nobody stands on it). */
const HOVER_LIFT = 0.05;
/** The spring that moves a square up and down (stiffness and damping). */
const SPRING = 160;
const DAMPING = 12;

/** A shape for the tiles of a theme: one geometry shared by all of its squares. */
export function tileGeometry(theme: Theme): THREE.BufferGeometry {
  const { size, thickness, radius } = theme.tile;
  return radius > 0
    ? new RoundedBoxGeometry(size, thickness, size, 3, radius)
    : new THREE.BoxGeometry(size, thickness, size);
}

export interface SquareViewOptions {
  readonly theme: Theme;
  readonly scene: THREE.Scene;
  readonly geometry: THREE.BufferGeometry;
  readonly kind: SquareKind;
  readonly square: number;
  readonly face: SquareFace;
  /** Alternates the two plain tile colors. */
  readonly even: boolean;
  /** The middle of the square on the ground plane (y is ignored). */
  readonly center: THREE.Vector3;
  /** Whether a figure stands on the square right now. */
  readonly occupied: () => boolean;
}

/**
 * One square of the board: the tile, the picture on it, the little 3D extras (cheese, a flag), and its
 * animations: it lifts and glows under the mouse, dips like a pressed key when a figure lands on it,
 * and the special squares have an idle animation of their own.
 */
export class SquareView {
  /** Moves up and down (the spring). Everything that belongs to the square is inside. */
  readonly group = new THREE.Group();
  readonly tile: THREE.Mesh;
  readonly decal: THREE.Mesh;
  readonly kind: SquareKind;
  readonly square: number;

  private readonly material: TileMaterial;
  private readonly glow: THREE.Color;
  private readonly hoverGlow: THREE.Color;
  private readonly idle: Idle | null;
  private readonly occupied: () => boolean;
  private y = 0;
  private velocity = 0;
  private hovered = false;
  private hoverAmount = 0;
  /** Glow added by the idle animation (0..1), in `idleColor`. */
  idleGlow = 0;
  readonly idleColor = new THREE.Color(0xffffff);

  constructor(options: SquareViewOptions) {
    const { theme, kind, square } = options;
    this.kind = kind;
    this.square = square;
    this.occupied = options.occupied;
    this.glow = new THREE.Color(0x000000);
    this.hoverGlow = new THREE.Color(theme.fx.hoverGlow);

    this.group.position.set(options.center.x, 0, options.center.z);

    this.material = theme.tile.material(kind, { square, even: options.even });
    this.tile = new THREE.Mesh(options.geometry, this.material);
    this.tile.position.y = TILE_TOP - theme.tile.thickness / 2;
    this.tile.userData.square = square;
    this.tile.receiveShadow = true;
    this.tile.castShadow = true;

    // The picture lies on top of the tile, turned to face the camera (the camera looks along -x, -z).
    this.decal = new THREE.Mesh(
      new THREE.PlaneGeometry(FACE_UNITS, FACE_UNITS),
      new THREE.MeshLambertMaterial({
        map: createFaceTexture(theme, options.face),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.decal.rotation.order = 'YXZ';
    this.decal.rotation.set(-Math.PI / 2, Math.PI / 4, 0);
    this.decal.position.y = TILE_TOP + 0.004;
    this.decal.receiveShadow = true;
    this.decal.userData.square = square;

    this.group.add(this.tile, this.decal);
    options.scene.add(this.group);
    this.idle = createIdle(kind, {
      theme,
      group: this.group,
      decal: this.decal,
      view: this,
      occupied: options.occupied,
    });
  }

  /** Frees what the square's animations hold. */
  dispose(): void {
    this.idle?.dispose?.();
  }

  /** The square is under the mouse (or not). */
  setHover(hovered: boolean): void {
    this.hovered = hovered;
  }

  /** A figure lands on the square: it dips, and springs back. `strength` 1 is a landing, less is a figure passing. */
  press(strength: number): void {
    this.velocity -= strength * 1.1;
  }

  /** Moves the animations on by `dt` seconds (`time` is the time in seconds since the start). */
  update(dt: number, time: number): void {
    // Spring towards the lifted (or resting) height.
    const target = this.hovered && !this.occupied() ? HOVER_LIFT : 0;
    const step = Math.min(dt, 0.05);
    this.velocity += (-SPRING * (this.y - target) - DAMPING * this.velocity) * step;
    this.y += this.velocity * step;
    this.group.position.y = this.y;

    this.idle?.update(time, step);

    // The glow: under the mouse and from the idle animation.
    const speed = Math.min(1, step * 12);
    this.hoverAmount += ((this.hovered ? 0.28 : 0) - this.hoverAmount) * speed;
    this.glow.setRGB(
      this.hoverGlow.r * this.hoverAmount + this.idleColor.r * this.idleGlow,
      this.hoverGlow.g * this.hoverAmount + this.idleColor.g * this.idleGlow,
      this.hoverGlow.b * this.hoverAmount + this.idleColor.b * this.idleGlow,
    );
    this.material.emissive.copy(this.glow);
  }
}
