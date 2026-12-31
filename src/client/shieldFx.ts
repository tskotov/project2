import * as THREE from 'three';
import { easeOut, tween } from './threeUtils.js';

/**
 * The look of an Energy Shield: a glowing bubble of energy around a figure, with a faint net of lines
 * on it. It follows the figure, breathes a little, flashes when it takes a hit, and pops in and out.
 */

const VERTEX = `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-view.xyz);
  gl_Position = projectionMatrix * view;
}`;

/** Clear in the middle and bright at the edge (a Fresnel rim), so it reads as a bubble, not a ball. */
const FRAGMENT = `
uniform vec3 uColor;
uniform float uBase;
uniform float uRim;
uniform float uOpacity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
  float alpha = clamp(uBase + rim * uRim, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(uColor, alpha);
}`;

/** The size of the bubble around a figure (the figure is 1.4 tall and 0.7 wide). */
const RADIUS = new THREE.Vector3(0.6, 0.86, 0.6);
const CENTER_Y = 0.72;

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export class ShieldBubble {
  /** Goes inside the token's group, so the bubble moves and scales with the figure. */
  readonly group = new THREE.Group();
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly shell: THREE.Mesh;
  private readonly net: THREE.LineSegments;
  private readonly netMaterial: THREE.LineBasicMaterial;
  /** 0 = not there, 1 = fully up (scale and opacity). */
  private presence = 0;
  /** A hit: 1 right after, fading to 0. */
  private flashAmount = 0;

  constructor(color: number) {
    this.uniforms = {
      uColor: { value: new THREE.Color(color) },
      uBase: { value: 0.07 },
      uRim: { value: 0.75 },
      uOpacity: { value: 1 },
    };
    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 28),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.netMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false });
    this.net = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.01, 1)), this.netMaterial);
    for (const part of [this.shell, this.net]) {
      part.scale.copy(RADIUS);
      part.renderOrder = 4;
      part.raycast = () => undefined; // the mouse goes through the bubble (to the square under it)
      this.group.add(part);
    }
    this.group.position.y = CENTER_Y;
    this.apply(0);
  }

  private apply(time: number): void {
    const breathe = 1 + Math.sin(time * 2.4) * 0.018 + this.flashAmount * 0.1;
    this.group.scale.setScalar(Math.max(0.001, this.presence * breathe));
    this.uniforms.uOpacity!.value = Math.min(1, this.presence);
    this.uniforms.uRim!.value = 0.75 + this.flashAmount * 1.6;
    this.uniforms.uBase!.value = 0.07 + this.flashAmount * 0.4;
    this.netMaterial.opacity = (0.3 + this.flashAmount * 0.6) * Math.min(1, this.presence);
    this.net.rotation.y = time * 0.35;
  }

  /** Call every frame: the bubble breathes and the net turns slowly. `time` is in seconds. */
  update(time: number, dt: number): void {
    this.flashAmount = Math.max(0, this.flashAmount - dt * 3.2);
    this.apply(time);
  }

  /** The bubble takes a hit: it flares up and fades back. */
  flash(): void {
    this.flashAmount = 1;
  }

  /** The bubble pops up with a little overshoot. */
  async raise(): Promise<void> {
    await tween(480, (t) => {
      this.presence = Math.max(0.001, easeOutBack(t));
    });
    this.presence = 1;
  }

  /** The bubble swells a little and fades away. */
  async drop(): Promise<void> {
    const from = this.presence;
    await tween(420, (t) => {
      this.presence = from * (1 - easeOut(t)) * (1 + 0.25 * t);
    });
    this.presence = 0;
  }

  dispose(): void {
    this.shell.geometry.dispose();
    (this.shell.material as THREE.Material).dispose();
    this.net.geometry.dispose();
    this.netMaterial.dispose();
  }
}
