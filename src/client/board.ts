import * as THREE from 'three';
import {
  CHARACTERS,
  cellOf,
  rowCount,
  squareKind,
  wallsOf,
  type Character,
  type ItemId,
  type MapDef,
  type MoveReason,
} from '../rules/index.js';
import { CHARACTER_COLORS } from './characters.js';
import { playCannonShot } from './cannonFx.js';
import { itemImageUrl } from './itemArt.js';
import { attachTouch, isTouchScreen } from './boardTouch.js';
import { loadTexture, playMouseVisit } from './mouseFx.js';
import { FIGURE_HEIGHT, figureTexture, figureWidth } from './figures.js';
import { TILE_TOP } from './boardConstants.js';
import { Props, debris, smoke } from './particles.js';
import { ShieldBubble } from './shieldFx.js';
import { SquareView, tileGeometry } from './squareView.js';
import type { BoardExtents, Theme } from './theme/index.js';
import { disposeTree, tween } from './threeUtils.js';

const HOP_MS = 220;
const SLIDE_MS = 650;
const SETTLE_MS = 200;
/** How far a pinch can zoom in (1 = the whole board). */
const MAX_ZOOM = 3;

/** Distance from the tile center to each token when several share a tile (tile = 1 x 1). */
const RING_RADIUS = [0, 0, 0.27, 0.3, 0.33, 0.34, 0.37];

/** Tokens get smaller when 3 or more share a tile, so they still fit. */
function tokenScale(count: number): number {
  if (count >= 5) return 0.68;
  return count >= 3 ? 0.8 : 1;
}

/** How far a figure stuck in Quicksand sinks into the square. */
const SINK_DEPTH = 0.16;
const MUD_COLORS = [0x7a4f2b, 0x9a6a3a, 0x5c3a1c];
const CHARM_COLORS = [0x3ca35a, 0xffe27a, 0xffffff];
const SAND_COLORS = [0xd9b56a, 0xc79a4a, 0xa9792f, 0xf3e2b0];
const CONFETTI_COLORS = [0xff5a7a, 0xffd85a, 0x6fe0a0, 0x7fdcff, 0xb39ae0];

const STAND_RADIUS = 0.27;
const STAND_HEIGHT = 0.07;

/**
 * A player figure: a flat round stand (wider than tall) in the character's color, with a paper
 * cut-out of the character standing in it. The paper always faces the (fixed) camera.
 */
function createToken(character: Character): THREE.Group {
  const token = new THREE.Group();

  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(STAND_RADIUS * 0.94, STAND_RADIUS, STAND_HEIGHT, 40),
    new THREE.MeshLambertMaterial({ color: CHARACTER_COLORS[character] }),
  );
  stand.position.y = STAND_HEIGHT / 2;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(STAND_RADIUS * 0.94, 0.012, 8, 40),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = STAND_HEIGHT;

  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(figureWidth(character), FIGURE_HEIGHT),
    new THREE.MeshBasicMaterial({
      map: figureTexture(character),
      side: THREE.DoubleSide,
      alphaTest: 0.3,
      alphaToCoverage: true,
    }),
  );
  // The paper stands a little into the stand, and faces the camera (which looks along -x, -z).
  paper.position.y = STAND_HEIGHT - 0.02 + FIGURE_HEIGHT / 2;
  paper.rotation.y = Math.PI / 4;

  for (const part of [stand, rim, paper]) part.castShadow = true;
  token.add(stand, rim, paper);
  return token;
}

/** Ground-plane position of a board position (0 = start pad). */
function worldOf(map: MapDef, position: number): THREE.Vector3 {
  const { col, row } = cellOf(map, position);
  return new THREE.Vector3(col, TILE_TOP, -row);
}

function arcPoint(a: THREE.Vector3, b: THREE.Vector3, t: number, height: number): THREE.Vector3 {
  const p = a.clone().lerp(b, t);
  p.y += 4 * height * t * (1 - t);
  return p;
}

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, color: number): THREE.Mesh {
  const length = a.distanceTo(b);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 8),
    new THREE.MeshLambertMaterial({ color }),
  );
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
}

/** Perpendicular to a→b on the ground plane. */
function sideways(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
  const d = b.clone().sub(a);
  return new THREE.Vector3(-d.z, 0, d.x).normalize();
}

function ladderMesh(a: THREE.Vector3, b: THREE.Vector3, color: number): THREE.Group {
  const group = new THREE.Group();
  const height = Math.min(1.1, 0.35 + a.distanceTo(b) * 0.08);
  const side = sideways(a, b).multiplyScalar(0.13);
  const rails = [side, side.clone().negate()].map((offset) => {
    const points = Array.from({ length: 21 }, (_, i) => arcPoint(a, b, i / 20, height).add(offset));
    return points;
  });
  for (const points of rails) {
    const curve = new THREE.CatmullRomCurve3(points);
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(curve, 40, 0.035, 6),
        new THREE.MeshLambertMaterial({ color }),
      ),
    );
  }
  const rungs = Math.max(3, Math.round(a.distanceTo(b) * 1.2));
  const [left, right] = rails;
  if (left && right) {
    for (let i = 1; i < rungs; i++) {
      const t = i / rungs;
      group.add(
        cylinderBetween(arcPoint(a, b, t, height).add(side), arcPoint(a, b, t, height).sub(side), 0.025, color),
      );
    }
  }
  return group;
}

function snakeMesh(head: THREE.Vector3, tail: THREE.Vector3, color: number): THREE.Group {
  const group = new THREE.Group();
  const height = Math.min(0.9, 0.25 + head.distanceTo(tail) * 0.05);
  const side = sideways(head, tail);
  const wave = (t: number): number => Math.sin(t * Math.PI * 4) * 0.22 * Math.sin(Math.PI * t) ** 0.5;
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return arcPoint(head, tail, t, height).add(side.clone().multiplyScalar(wave(t)));
  });
  const material = new THREE.MeshLambertMaterial({ color });
  group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 80, 0.06, 8), material));
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), material);
  headMesh.position.copy(points[0] ?? head);
  group.add(headMesh);
  for (const sign of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.copy(headMesh.position).add(new THREE.Vector3(0, 0.08, 0)).add(side.clone().multiplyScalar(sign * 0.06));
    group.add(eye);
  }
  return group;
}

/** The 3D board (placeholder graphics: flat boxes, simple shapes) and the player tokens. */
export class Board {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly tokens = new Map<Character, THREE.Group>();
  /** The squares, by number (0 = the start). */
  private readonly squares = new Map<number, SquareView>();
  /** Temporary effects (dust, crumbs). */
  private readonly fx: Props;
  private readonly hoverListeners = new Set<(square: number | null) => void>();
  /** The Energy Shields that are up, by the character they protect. */
  private readonly shields = new Map<Character, { bubble: ShieldBubble; hook: () => void }>();
  private hovered: number | null = null;
  private lastFrame = performance.now();
  /** Things to update before every frame (for example the pulsing target marks). */
  private readonly frameHooks = new Set<() => void>();
  /** Where the camera is without a shake. */
  private readonly cameraBase = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;
  /** The board framed to fit the window (camera space), before zooming and panning. */
  private base = { cx: 0, cy: 0, halfW: 1, halfH: 1 };
  /** Zoom of a pinch (1 = the whole board) and where the view is moved to (camera space). */
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private readonly tapListeners = new Set<(event: PointerEvent) => void>();
  private readonly detachTouch: () => void;
  private touchClear: ReturnType<typeof setTimeout> | null = null;
  /** The square each token stands on (a token that is moving has no entry). */
  private readonly positions = new Map<Character, number>();
  /** The figures that are stuck in Quicksand: they stand a little lower (see `spotAt`). */
  private readonly sunk = new Set<Character>();

  constructor(
    private readonly container: HTMLElement,
    private readonly map: MapDef,
    private readonly theme: Theme,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    // Phones get a lighter picture (fewer pixels, smaller shadow map) so the game stays smooth.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouchScreen() ? 1.5 : 2));
    this.renderer.setClearColor(theme.scene.background);
    this.renderer.domElement.className = 'board-canvas';
    container.appendChild(this.renderer.domElement);
    this.fx = new Props(this.scene);

    this.setUpLight();
    const base = theme.base.create(this.extents());
    if (base) this.scene.add(base);
    this.buildSquares();
    this.buildWalls();
    this.buildLinks();

    const canvas = this.renderer.domElement;
    // The finger moves the view (pinch, drag), so the browser must not scroll or zoom the page from here.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') this.hover(this.squareFromPointer(event));
    });
    canvas.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') this.hover(null);
    });
    this.detachTouch = attachTouch(canvas, {
      // A tap stands in for the mouse being over a square: its description shows for a few seconds.
      onTap: (event) => {
        const square = this.squareFromPointer(event);
        this.hover(square);
        if (this.touchClear) clearTimeout(this.touchClear);
        this.touchClear = square === null ? null : setTimeout(() => this.hover(null), 6000);
        for (const listener of [...this.tapListeners]) listener(event);
      },
      onPan: (dx, dy) => this.panBy(dx, dy),
      onZoom: (factor, x, y) => this.zoomBy(factor, x, y),
    });

    this.resizeObserver = new ResizeObserver(() => this.fit());
    this.resizeObserver.observe(container);
    this.fit();
    this.renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = (now - this.lastFrame) / 1000;
      this.lastFrame = now;
      for (const view of this.squares.values()) view.update(dt, now / 1000);
      for (const hook of this.frameHooks) hook();
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** The lights (and shadows) of the theme. */
  private setUpLight(): void {
    const { scene } = this.theme;
    this.scene.add(new THREE.AmbientLight(scene.ambient.color, scene.ambient.intensity));
    if (scene.hemisphere) {
      this.scene.add(new THREE.HemisphereLight(scene.hemisphere.sky, scene.hemisphere.ground, scene.hemisphere.intensity));
    }
    const sun = new THREE.DirectionalLight(scene.sun.color, scene.sun.intensity);
    const extents = this.extents();
    const center = new THREE.Vector3((extents.minX + extents.maxX) / 2, 0, (extents.minZ + extents.maxZ) / 2);
    sun.position.set(...scene.sun.position).add(center);
    sun.target.position.copy(center);
    this.scene.add(sun, sun.target);
    if (scene.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      sun.castShadow = true;
      const reach = Math.max(extents.maxX - extents.minX, extents.maxZ - extents.minZ) * 0.85 + 2;
      sun.shadow.camera.left = -reach;
      sun.shadow.camera.right = reach;
      sun.shadow.camera.top = reach;
      sun.shadow.camera.bottom = -reach;
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 60;
      const shadowSize = isTouchScreen() ? 1024 : 2048;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.02;
    }
  }

  /** The area the squares cover on the ground, the start pad included. */
  private extents(): BoardExtents {
    const { columns } = this.map.layout;
    const rows = rowCount(this.map);
    return { gridMinX: -0.5, minX: -1.5, maxX: columns - 0.5, minZ: -(rows - 1) - 0.5, maxZ: 0.5 };
  }

  /** Whether a figure stands on a square. */
  private isOccupied(square: number): boolean {
    return CHARACTERS.some((c) => this.positions.get(c) === square);
  }

  /** The square under the mouse changed: it lifts and glows, and whoever listens is told. */
  private hover(square: number | null): void {
    if (square === this.hovered) return;
    if (this.hovered !== null) this.squares.get(this.hovered)?.setHover(false);
    this.hovered = square;
    if (square !== null) this.squares.get(square)?.setHover(true);
    for (const listener of this.hoverListeners) listener(square);
  }

  /** Places one token per character at the given positions. */
  setPlayers(players: readonly { character: Character; position: number }[]): void {
    this.removeShields();
    for (const token of this.tokens.values()) {
      this.scene.remove(token);
      disposeTree(token);
    }
    this.tokens.clear();
    this.positions.clear();
    this.sunk.clear();
    for (const { character, position } of players) {
      this.positions.set(character, position);
      if (squareKind(this.map, position) === 'quicksand') this.sunk.add(character);
    }
    for (const { character, position } of players) {
      const token = createToken(character);
      token.userData.character = character;
      token.position.copy(this.spotAt(character, position));
      token.scale.setScalar(tokenScale(this.occupants(character, position).length));
      this.tokens.set(character, token);
      this.scene.add(token);
    }
  }

  /**
   * Animates a token. Dice moves and Min Square hop square by square (over the centers of the
   * squares in between), the rest slide in an arc. The token ends in its own spot on the
   * target square, and the tokens left behind and the tokens already there make room.
   */
  async moveToken(character: Character, from: number, to: number, reason: MoveReason): Promise<void> {
    const token = this.tokens.get(character);
    if (!token || from === to) return;

    this.positions.delete(character);
    this.sunk.delete(character); // a figure that moves rises out of the sand
    void this.settle(from);
    this.departureEffect(from, reason);

    if (reason === 'dice' || reason === 'min') {
      const step = to > from ? 1 : -1;
      for (let position = from; position !== to; position += step) {
        const next = position + step;
        if (next === to) this.positions.set(character, to);
        const last = next === to;
        await this.glide(token, last ? this.spotAt(character, to) : worldOf(this.map, next), 0.3, character, last ? to : null);
        this.landed(next, last ? 1 : 0.45);
      }
    } else {
      this.positions.set(character, to);
      // Womp Womp throws the token high; the cannon blasts it back in a quick arc.
      const [height, ms] = reason === 'womp_womp' ? [2.2, SLIDE_MS] : reason === 'cannon' ? [1.8, 520] : [0.8, SLIDE_MS];
      await this.glide(token, this.spotAt(character, to), height, character, to, ms);
      this.landed(to, 1);
    }
  }

  /** A Reroll square triggers: the square dips, green sparks fly, and a ring ripples out. */
  rerollAt(square: number): void {
    this.squares.get(square)?.press(1);
    const at = worldOf(this.map, square);
    void debris(this.fx, at, 700, { colors: [0x6fe0a0, 0xffffff, 0xcfeacb], count: 12, power: 0.55, size: 0.5 });
    this.ripple(at);
  }

  /** A player stopped on a Gift Box: the box pops open, confetti flies and sparkles rise. */
  async giftOpen(square: number): Promise<void> {
    this.squares.get(square)?.press(1.4);
    const at = worldOf(this.map, square);
    void debris(this.fx, at, 900, { colors: CONFETTI_COLORS, count: 26, power: 0.85, size: 0.6 });
    void debris(this.fx, at, 700, { colors: [this.theme.fx.sparkle, 0xffffff], count: 8, power: 0.5, size: 0.4 });
    await tween(650, () => undefined);
  }

  /** A figure stops on Quicksand: it sinks into the square, and bubbles pop up. */
  async sink(character: Character): Promise<void> {
    const token = this.tokens.get(character);
    const square = this.positions.get(character);
    if (!token || square === undefined) return;
    this.sunk.add(character);
    const from = token.position.clone();
    const to = this.spotAt(character, square);
    this.sandBubbles(token.position);
    await tween(550, (t) => token.position.lerpVectors(from, to, t));
  }

  /** A stuck figure rolled too low: it struggles, wobbles, and sinks back. */
  async struggle(character: Character): Promise<void> {
    const token = this.tokens.get(character);
    if (!token) return;
    this.sandBubbles(token.position);
    const base = token.position.clone();
    await tween(650, (t) => {
      const shake = Math.sin(t * Math.PI * 7) * 0.18 * (1 - t);
      token.rotation.z = shake;
      token.position.y = base.y + Math.max(0, Math.sin(t * Math.PI * 2)) * 0.09;
      if (t === 1) {
        token.rotation.z = 0;
        token.position.y = base.y;
      }
    });
  }

  /** A stuck figure rolled enough and pulls free: sand and bubbles splash (the move out follows). */
  async pullFree(character: Character): Promise<void> {
    const token = this.tokens.get(character);
    if (!token) return;
    this.sandBubbles(token.position);
    void debris(this.fx, token.position, 700, { colors: SAND_COLORS, count: 14, power: 0.6, size: 0.5 });
    this.ripple(token.position, 0x8a5a22);
    await tween(350, () => undefined);
  }

  /** A Mud Puddle: a glob of mud flies from the thrower to the target and splats on it. */
  async mudThrow(thrower: Character, target: Character): Promise<void> {
    const from = this.tokens.get(thrower);
    const to = this.tokens.get(target);
    if (!from || !to) return;
    const glob = this.fx.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), new THREE.MeshLambertMaterial({ color: MUD_COLORS[0] })));
    const start = from.position.clone().setY(from.position.y + 0.9);
    const end = to.position.clone().setY(to.position.y + 0.7);
    await tween(560, (t) => {
      glob.position.copy(arcPoint(start, end, t, 1.1));
      glob.rotation.set(t * 9, t * 6, 0);
    });
    this.fx.remove(glob);
    // The splat: flying mud, a brown ring on the ground, a little shake of the figure.
    void debris(this.fx, end, 700, { colors: MUD_COLORS, count: 16, power: 0.6, size: 0.55 });
    this.ripple(to.position, MUD_COLORS[1]);
    const base = to.position.clone();
    await tween(320, (t) => {
      to.position.x = base.x + Math.sin(t * Math.PI * 6) * 0.05 * (1 - t);
      if (t === 1) to.position.copy(base);
    });
  }

  /** The Snake Charm is played: green and golden sparks, like a tune, rise from the figure. */
  charmPlayed(character: Character): void {
    const token = this.tokens.get(character);
    if (!token) return;
    void debris(this.fx, token.position.clone().setY(token.position.y + 0.6), 800, { colors: CHARM_COLORS, count: 12, power: 0.45, size: 0.45 });
    this.ripple(token.position, CHARM_COLORS[0]);
  }

  /** The Snake Charm calms a snake: the square dips, sparks fly, and the figure does a happy hop. */
  async snakeCharmed(character: Character, square: number): Promise<void> {
    this.squares.get(square)?.press(1);
    const token = this.tokens.get(character);
    const at = worldOf(this.map, square);
    void debris(this.fx, at, 800, { colors: CHARM_COLORS, count: 16, power: 0.6, size: 0.5 });
    if (!token) return;
    const base = token.position.clone();
    await tween(500, (t) => {
      token.position.y = base.y + Math.max(0, Math.sin(t * Math.PI * 2)) * 0.22;
      if (t === 1) token.position.y = base.y;
    });
  }

  /** Sticky Fingers: the item pops out of the victim and flies to the thief. */
  async stealItem(thief: Character, victim: Character, item: ItemId, onGrab?: () => void): Promise<void> {
    const from = this.tokens.get(victim);
    const to = this.tokens.get(thief);
    if (!from || !to) return;
    const texture = await loadTexture(itemImageUrl(item, 'large'));
    const sprite = this.fx.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })));
    sprite.renderOrder = 6;
    const start = from.position.clone().setY(from.position.y + 0.9);
    const end = to.position.clone().setY(to.position.y + 0.9);
    sprite.position.copy(start);
    sprite.scale.setScalar(0.1);
    onGrab?.();
    void debris(this.fx, start, 600, { colors: [0xff7ab8, 0xffffff, 0xffe27a], count: 10, power: 0.45, size: 0.4 });
    await tween(260, (t) => sprite.scale.setScalar(0.1 + 0.5 * t));
    await tween(650, (t) => {
      sprite.position.copy(arcPoint(start, end, t, 0.9));
      sprite.scale.setScalar(0.6 - 0.25 * t);
    });
    this.fx.remove(sprite);
    sprite.material.dispose();
    texture.dispose();
    void debris(this.fx, end, 500, { colors: [0xff7ab8, 0xffffff], count: 8, power: 0.35, size: 0.35 });
  }

  /** A few bubbles of sand rise from a figure in Quicksand and pop. */
  private sandBubbles(at: THREE.Vector3): void {
    smoke(this.fx, at.clone().setY(at.y + 0.1), 5, 0.2, 0.3, 650, { colors: [0xf3e2b0, 0xd9b56a], size: 0.35 });
  }

  /** A figure lands on (or hops over) a square: the square dips like a pressed key, and a little dust rises. */
  private landed(square: number, strength: number): void {
    this.squares.get(square)?.press(strength);
    if (strength >= 1) {
      smoke(this.fx, worldOf(this.map, square), 3, 0.16, 0.12, 420, { colors: this.theme.fx.dust, size: 0.4 });
    }
  }

  /** What happens on the square a figure is thrown off: a Min Square kicks up dust, a Womp Womp a swirl of smoke. */
  private departureEffect(square: number, reason: MoveReason): void {
    const at = worldOf(this.map, square);
    if (reason === 'min') {
      smoke(this.fx, at, 6, 0.3, 0.3, 600, { colors: this.theme.fx.dust, size: 0.7 });
    } else if (reason === 'womp_womp') {
      smoke(this.fx, at, 9, 0.25, 0.8, 800, { colors: this.theme.fx.womp, size: 0.8 });
    }
  }

  /**
   * Timo's Cannon: the shooter's cannon fires at a square and the ball hits it. Resolves just after the
   * hit. The Energy Shields of `blocked` flash at the moment of the hit: the shot does nothing to them.
   */
  async fireCannon(shooter: Character, square: number, blocked: readonly Character[] = []): Promise<void> {
    const token = this.tokens.get(shooter);
    if (!token) return;
    await playCannonShot({
      scene: this.scene,
      shooter: token.position.clone(),
      target: worldOf(this.map, square),
      shake: (ms, amplitude) => this.shake(ms, amplitude),
      onImpact: () => {
        for (const character of blocked) this.shieldFlash(character);
      },
    });
  }

  /** An Energy Shield goes up around a figure: the bubble pops up, a ring ripples out on the ground. */
  async shieldUp(character: Character): Promise<void> {
    const token = this.tokens.get(character);
    if (!token || this.shields.has(character)) return;
    const bubble = new ShieldBubble(this.theme.fx.shield);
    token.add(bubble.group);
    let last = performance.now();
    const hook = (): void => {
      const now = performance.now();
      bubble.update(now / 1000, (now - last) / 1000);
      last = now;
    };
    this.frameHooks.add(hook);
    this.shields.set(character, { bubble, hook });
    this.ripple(token.position);
    void debris(this.fx, token.position, 650, { colors: [this.theme.fx.shield, 0xffffff], count: 10, power: 0.45, size: 0.4 });
    await bubble.raise();
  }

  /** An Energy Shield is gone: the bubble swells and fades away. */
  async shieldDown(character: Character): Promise<void> {
    const entry = this.shields.get(character);
    const token = this.tokens.get(character);
    if (!entry) return;
    this.shields.delete(character);
    await entry.bubble.drop();
    this.frameHooks.delete(entry.hook);
    token?.remove(entry.bubble.group);
    entry.bubble.dispose();
  }

  /** An Energy Shield takes a hit: the bubble flares, a ring ripples and sparks fly. */
  private shieldFlash(character: Character): void {
    const entry = this.shields.get(character);
    const token = this.tokens.get(character);
    if (!entry || !token) return;
    entry.bubble.flash();
    this.ripple(token.position);
    void debris(this.fx, token.position.clone().setY(token.position.y + 0.5), 600, {
      colors: [this.theme.fx.shield, 0xffffff],
      count: 12,
      power: 0.6,
      size: 0.35,
    });
  }

  /** A ring that spreads out over the ground from a point and fades. */
  private ripple(at: THREE.Vector3, color: number = this.theme.fx.shield): void {
    const ring = this.fx.add(
      new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.36, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
      ),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, TILE_TOP + 0.05, at.z);
    void tween(650, (t) => {
      ring.scale.setScalar(1 + 2.4 * t);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
    }).then(() => this.fx.remove(ring));
  }

  /** Takes away every Energy Shield at once (when the figures are set up again). */
  private removeShields(): void {
    for (const { bubble, hook } of this.shields.values()) {
      this.frameHooks.delete(hook);
      bubble.dispose();
    }
    this.shields.clear();
  }

  /**
   * Lets the player click one of `squares` (squares and the figures standing on them), which are
   * marked with a pulsing target. Resolves with the square, or with null when `signal` is aborted.
   */
  pickSquare(squares: readonly number[], signal: AbortSignal): Promise<number | null> {
    return new Promise((resolve) => {
      const canvas = this.renderer.domElement;
      const valid = new Set(squares);
      const markers = new Map<number, THREE.Group>();
      for (const square of valid) {
        const marker = new THREE.Group();
        const fill = new THREE.Mesh(
          new THREE.PlaneGeometry(0.9, 0.9),
          new THREE.MeshBasicMaterial({ color: 0xff5a36, transparent: true, opacity: 0.3, depthWrite: false }),
        );
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.3, 0.4, 40),
          new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
        );
        for (const part of [fill, ring]) {
          part.rotation.x = -Math.PI / 2;
          marker.add(part);
        }
        const at = worldOf(this.map, square);
        marker.position.set(at.x, TILE_TOP + 0.03, at.z);
        marker.userData = { fill, ring };
        this.scene.add(marker);
        markers.set(square, marker);
      }

      let hovered: number | null = null;
      const onMove = (event: PointerEvent): void => {
        const square = this.squareFromPointer(event);
        hovered = square !== null && valid.has(square) ? square : null;
        canvas.style.cursor = hovered === null ? '' : 'pointer';
      };
      const onClick = (event: PointerEvent): void => {
        if (event.pointerType === 'touch') return; // a finger uses `onTap`
        onMove(event);
        if (hovered !== null) finish(hovered);
      };
      // With a finger the first tap marks a square and a second tap on it fires: a shot cannot be undone.
      const onTap = (event: PointerEvent): void => {
        const square = this.squareFromPointer(event);
        const picked = square !== null && valid.has(square) ? square : null;
        if (picked !== null && picked === hovered) finish(picked);
        else hovered = picked;
      };
      const animate = (): void => {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160);
        for (const [square, marker] of markers) {
          const { fill, ring } = marker.userData as { fill: THREE.Mesh; ring: THREE.Mesh };
          const on = square === hovered;
          (fill.material as THREE.MeshBasicMaterial).opacity = on ? 0.6 : 0.2 + 0.2 * pulse;
          ring.scale.setScalar(on ? 1.25 : 0.9 + 0.2 * pulse);
        }
      };
      const finish = (square: number | null): void => {
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerdown', onClick);
        this.tapListeners.delete(onTap);
        signal.removeEventListener('abort', onAbort);
        this.frameHooks.delete(animate);
        canvas.style.cursor = '';
        for (const marker of markers.values()) {
          this.scene.remove(marker);
          disposeTree(marker);
        }
        resolve(square);
      };
      const onAbort = (): void => finish(null);

      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerdown', onClick);
      this.tapListeners.add(onTap);
      this.frameHooks.add(animate);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort);
    });
  }

  /** The square under a mouse position: a tile, or the figure standing on one. Null if none. */
  private squareFromPointer(event: PointerEvent): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const hit = raycaster.intersectObjects([...[...this.squares.values()].map((v) => v.tile), ...this.tokens.values()], true)[0];
    if (!hit) return null;
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      if (typeof o.userData.square === 'number') return o.userData.square;
      if (typeof o.userData.character === 'string') return this.positions.get(o.userData.character as Character) ?? null;
    }
    return null;
  }

  /** Calls `onChange` with the square (0 = the start) under the mouse, or null when it is not over a square. */
  onHover(onChange: (square: number | null) => void): void {
    this.hoverListeners.add(onChange);
  }

  /**
   * A mouse visits the figure of `character`, who stopped on a Mice Square: it steals `item`, or, with
   * `item` null, finds nothing to steal. Resolves when the mouse is gone.
   */
  async mouseVisit(character: Character, item: ItemId | null, onGrab?: () => void): Promise<void> {
    const token = this.tokens.get(character);
    if (!token) return;
    const loot = item ? await loadTexture(itemImageUrl(item, 'large')) : null;
    const spot = token.position.clone();
    await playMouseVisit({
      scene: this.scene,
      token,
      spot,
      headY: token.position.y + STAND_HEIGHT + FIGURE_HEIGHT * token.scale.x + 0.3,
      loot,
      onGrab: () => {
        onGrab?.();
        // Cheese crumbs fly where the mouse snatches the item.
        void debris(this.fx, spot, 700, { colors: this.theme.fx.crumbs, count: 9, power: 0.45, size: 0.55 });
      },
    });
  }

  /** Shakes the view for `ms`, getting weaker. */
  private shake(ms: number, amplitude: number): Promise<void> {
    return tween(ms, (t) => {
      const a = amplitude * (1 - t) ** 2;
      this.camera.position.copy(this.cameraBase).add(
        new THREE.Vector3((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a),
      );
      if (t === 1) this.camera.position.copy(this.cameraBase);
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.detachTouch();
    if (this.touchClear) clearTimeout(this.touchClear);
    for (const view of this.squares.values()) view.dispose();
    disposeTree(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** The tokens on a square, in character order. `mover` is counted even if it is not there yet. */
  private occupants(mover: Character, position: number): Character[] {
    return CHARACTERS.filter((c) => c === mover || this.positions.get(c) === position);
  }

  /**
   * Where a token stands on a square: exactly in the center when it is alone, otherwise on a
   * ring around the center, spaced equally (in screen directions, so two tokens sit side by side).
   */
  private spotAt(character: Character, position: number): THREE.Vector3 {
    const center = worldOf(this.map, position);
    if (this.sunk.has(character)) center.y -= SINK_DEPTH;
    const list = this.occupants(character, position);
    const n = list.length;
    if (n <= 1) return center;
    const angle = Math.PI + (list.indexOf(character) * 2 * Math.PI) / n;
    const radius = RING_RADIUS[n] ?? 0.38;
    const screenRight = new THREE.Vector3(1, 0, -1).normalize();
    const towardCamera = new THREE.Vector3(1, 0, 1).normalize();
    return center
      .add(screenRight.multiplyScalar(Math.cos(angle) * radius))
      .add(towardCamera.multiplyScalar(Math.sin(angle) * radius));
  }

  /** Moves a token to `target` in an arc, and resizes it for the number of tokens on `square`. */
  private glide(
    token: THREE.Group,
    target: THREE.Vector3,
    height: number,
    character: Character,
    square: number | null,
    ms = HOP_MS,
  ): Promise<void> {
    const from = token.position.clone();
    const scaleFrom = token.scale.x;
    const scaleTo = square === null ? 1 : tokenScale(this.occupants(character, square).length);
    // Everybody already on the target square makes room at the same time.
    if (square !== null) void this.settle(square, character);
    return tween(ms, (t) => {
      token.position.copy(arcPoint(from, target, t, height));
      token.scale.setScalar(scaleFrom + (scaleTo - scaleFrom) * t);
    });
  }

  /** Re-spaces the tokens standing on a square (after one arrived or left). */
  private async settle(position: number, except?: Character): Promise<void> {
    await Promise.all(
      CHARACTERS.filter((c) => c !== except && this.positions.get(c) === position).map((c) => {
        const token = this.tokens.get(c);
        if (!token) return Promise.resolve();
        const from = token.position.clone();
        const to = this.spotAt(c, position);
        const scaleFrom = token.scale.x;
        const scaleTo = tokenScale(this.occupants(c, position).length);
        return tween(SETTLE_MS, (t) => {
          token.position.lerpVectors(from, to, t);
          token.scale.setScalar(scaleFrom + (scaleTo - scaleFrom) * t);
        });
      }),
    );
  }

  /** One view per square: the start pad and squares 1..squares, dressed by the theme. */
  private buildSquares(): void {
    const { map, theme } = this;
    const geometry = tileGeometry(theme);
    for (let n = 0; n <= map.squares; n++) {
      const kind = squareKind(map, n);
      const ladder = map.ladders.find((l) => l.from === n);
      const snake = map.snakes.find((s) => s.from === n);
      const tag = ladder ? `▲ ${ladder.to}` : snake ? `▼ ${snake.to}` : '';
      // Two alternating tile colors: stripes on the zigzag, a checkerboard on the spiral.
      const cell = cellOf(map, n);
      const even =
        map.layout.type === 'spiral' ? (cell.col + cell.row) % 2 === 0 : (Math.floor((n - 1) / map.layout.columns) + n) % 2 === 0;
      const view = new SquareView({
        theme,
        scene: this.scene,
        geometry,
        kind,
        square: n,
        face: { kind, number: n, tag },
        even,
        center: worldOf(map, n),
        occupied: () => this.isOccupied(n),
      });
      this.squares.set(n, view);
    }
  }

  /**
   * The walls of a spiral map: low dark walls with a lighter top, on the edges the path never
   * crosses, so the path reads as a winding corridor. They stand only a little above the squares
   * (so figures behind them stay visible) but go down to the bottom of the tiles, so the sides of
   * the squares along a wall are not seen under it.
   */
  private buildWalls(): void {
    const THICKNESS = 0.09;
    const ABOVE_TILES = 0.1;
    const CAP = 0.03;
    const thickness = this.theme.tile.thickness;
    const bottom = TILE_TOP - thickness;
    const body = new THREE.MeshLambertMaterial({ color: this.theme.walls.body });
    const top = new THREE.MeshLambertMaterial({ color: this.theme.walls.cap });
    for (const { inside, other } of wallsOf(this.map)) {
      // On the near side of the start pad the wall is flush with the pad: it hides the side of the pad, but not
      // the figures waiting there (the camera looks from the front).
      const nearPad = inside.col < 0 && other.row < inside.row;
      const height = thickness + (nearPad ? 0 : ABOVE_TILES);
      const a = new THREE.Vector3(inside.col, TILE_TOP, -inside.row);
      const b = new THREE.Vector3(other.col, TILE_TOP, -other.row);
      const middle = a.clone().add(b).multiplyScalar(0.5);
      // The wall lies along the shared edge: along z when the cells are side by side, along x when stacked.
      // It is a bit longer than the edge, so neighbouring walls meet in the corners.
      const alongZ = inside.col !== other.col;
      const length = 1 + THICKNESS;
      const sizeX = alongZ ? THICKNESS : length;
      const sizeZ = alongZ ? length : THICKNESS;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sizeX, height - CAP, sizeZ), body);
      wall.position.set(middle.x, bottom + (height - CAP) / 2, middle.z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(sizeX, CAP, sizeZ), top);
      cap.position.set(middle.x, bottom + height - CAP / 2, middle.z);
      for (const part of [wall, cap]) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
      this.scene.add(wall, cap);
    }
  }

  private buildLinks(): void {
    const casting = (object: THREE.Object3D): THREE.Object3D => {
      object.traverse((child) => {
        child.castShadow = true;
      });
      return object;
    };
    for (const { from, to } of this.map.ladders) {
      this.scene.add(casting(ladderMesh(worldOf(this.map, from), worldOf(this.map, to), this.theme.links.ladder)));
    }
    for (const { from, to } of this.map.snakes) {
      this.scene.add(casting(snakeMesh(worldOf(this.map, from), worldOf(this.map, to), this.theme.links.snake)));
    }
  }

  /** Sizes the canvas and frames the whole board in an isometric view. */
  private fit(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);

    const e = this.extents();
    const margin = this.theme.base.margin + 0.1;
    const center = new THREE.Vector3((e.minX + e.maxX) / 2, 0, (e.minZ + e.maxZ) / 2);
    this.camera.position.copy(center).add(new THREE.Vector3(1, 1, 1).multiplyScalar(40));
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld();
    this.cameraBase.copy(this.camera.position);

    // Bounding box of the board (including the start pad and the tallest ladders/snakes) in camera space.
    const min = new THREE.Vector2(Infinity, Infinity);
    const max = new THREE.Vector2(-Infinity, -Infinity);
    const lowest = this.theme.base.margin > 0 ? -0.8 : 0;
    for (const x of [e.minX - margin, e.maxX + margin]) {
      for (const y of [lowest, 1.8]) {
        for (const z of [e.minZ - margin, e.maxZ + margin]) {
          const p = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
          min.min(new THREE.Vector2(p.x, p.y));
          max.max(new THREE.Vector2(p.x, p.y));
        }
      }
    }
    const padding = 1.08;
    let halfW = ((max.x - min.x) * padding) / 2;
    let halfH = ((max.y - min.y) * padding) / 2;
    const aspect = width / height;
    if (halfW / halfH < aspect) halfW = halfH * aspect;
    else halfH = halfW / aspect;
    this.base = { cx: (min.x + max.x) / 2, cy: (min.y + max.y) / 2, halfW, halfH };
    this.applyView();
  }

  /** Puts the camera on the framed board, zoomed in by `zoom` and moved by the pan (never off the board). */
  private applyView(): void {
    const { cx, cy, halfW, halfH } = this.base;
    const w = halfW / this.zoom;
    const h = halfH / this.zoom;
    this.panX = Math.min(Math.max(this.panX, -(halfW - w)), halfW - w);
    this.panY = Math.min(Math.max(this.panY, -(halfH - h)), halfH - h);
    this.camera.left = cx + this.panX - w;
    this.camera.right = cx + this.panX + w;
    this.camera.top = cy + this.panY + h;
    this.camera.bottom = cy + this.panY - h;
    this.camera.updateProjectionMatrix();
  }

  /** Drags the view by a finger movement of `dx`, `dy` pixels (only does something when zoomed in). */
  private panBy(dx: number, dy: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.panX -= (dx / rect.width) * (this.camera.right - this.camera.left);
    this.panY += (dy / rect.height) * (this.camera.top - this.camera.bottom);
    this.applyView();
  }

  /** Zooms by `factor` (from a pinch) keeping the point under the fingers, at the screen position `x`, `y`, in place. */
  private zoomBy(factor: number, x: number, y: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const { cx, cy, halfW, halfH } = this.base;
    const nx = ((x - rect.left) / rect.width) * 2 - 1;
    const ny = ((y - rect.top) / rect.height) * 2 - 1;
    const before = { w: halfW / this.zoom, h: halfH / this.zoom };
    const pointX = cx + this.panX + nx * before.w;
    const pointY = cy + this.panY - ny * before.h;
    this.zoom = Math.min(Math.max(this.zoom * factor, 1), MAX_ZOOM);
    this.panX = pointX - cx - nx * (halfW / this.zoom);
    this.panY = pointY - cy + ny * (halfH / this.zoom);
    this.applyView();
  }
}
