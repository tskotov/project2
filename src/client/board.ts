import * as THREE from 'three';
import { CHARACTERS, cellOf, rowCount, wallsOf, type Character, type ItemId, type MapDef, type MoveReason } from '../rules/index.js';
import { CHARACTER_COLORS } from './characters.js';
import { playCannonShot } from './cannonFx.js';
import { itemImageUrl } from './itemArt.js';
import { loadTexture, playMouseVisit } from './mouseFx.js';
import { FIGURE_HEIGHT, FIGURE_WIDTH, figureTexture } from './figures.js';
import { disposeTree, tween } from './threeUtils.js';

const TILE_TOP = 0.1;
/** How thick a tile (a flat box) is: from TILE_TOP down. */
const TILE_THICKNESS = 0.2;
const HOP_MS = 220;
const SLIDE_MS = 650;
const SETTLE_MS = 200;

/** Distance from the tile center to each token when several share a tile (tile = 1 x 1). */
const RING_RADIUS = [0, 0, 0.27, 0.3, 0.33, 0.34, 0.37];

/** Tokens get smaller when 3 or more share a tile, so they still fit. */
function tokenScale(count: number): number {
  if (count >= 5) return 0.68;
  return count >= 3 ? 0.8 : 1;
}

const COLORS = {
  background: 0xdfe8f2,
  tileA: 0xf3e9d2,
  tileB: 0xe6d8b8,
  ladderStart: 0xbfe3b4,
  snakeHead: 0xf2b8b5,
  min: 0xf8c471,
  womp: 0xc7a6e8,
  mice: 0xcfd6df,
  cheese: 0xffcf3f,
  cheeseHole: 0xe2a516,
  wall: 0x2d3340,
  wallTop: 0x6b7388,
  last: 0xffe066,
  start: 0xb8c4d6,
  ladder: 0x8b5a2b,
  snake: 0x2e9e5b,
};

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
    new THREE.PlaneGeometry(FIGURE_WIDTH, FIGURE_HEIGHT),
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

  token.add(stand, rim, paper);
  return token;
}

function labelTexture(number: string, tag: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3a3a3a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${tag ? 46 : 40}px system-ui, sans-serif`;
    ctx.fillText(number, 64, tag ? 48 : 64);
    if (tag) {
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(tag, 64, 94);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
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

function ladderMesh(a: THREE.Vector3, b: THREE.Vector3): THREE.Group {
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
        new THREE.MeshLambertMaterial({ color: COLORS.ladder }),
      ),
    );
  }
  const rungs = Math.max(3, Math.round(a.distanceTo(b) * 1.2));
  const [left, right] = rails;
  if (left && right) {
    for (let i = 1; i < rungs; i++) {
      const t = i / rungs;
      group.add(
        cylinderBetween(arcPoint(a, b, t, height).add(side), arcPoint(a, b, t, height).sub(side), 0.025, COLORS.ladder),
      );
    }
  }
  return group;
}

function snakeMesh(head: THREE.Vector3, tail: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  const height = Math.min(0.9, 0.25 + head.distanceTo(tail) * 0.05);
  const side = sideways(head, tail);
  const wave = (t: number): number => Math.sin(t * Math.PI * 4) * 0.22 * Math.sin(Math.PI * t) ** 0.5;
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return arcPoint(head, tail, t, height).add(side.clone().multiplyScalar(wave(t)));
  });
  const material = new THREE.MeshLambertMaterial({ color: COLORS.snake });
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
  private readonly tiles = new Map<number, THREE.Mesh>();
  /** Things to update before every frame (for example the pulsing target marks). */
  private readonly frameHooks = new Set<() => void>();
  /** Where the camera is without a shake. */
  private readonly cameraBase = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;
  /** The square each token stands on (a token that is moving has no entry). */
  private readonly positions = new Map<Character, number>();

  constructor(
    private readonly container: HTMLElement,
    private readonly map: MapDef,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(COLORS.background);
    this.renderer.domElement.className = 'board-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 10, 6);
    this.scene.add(sun);

    this.buildTiles();
    this.buildWalls();
    this.buildLinks();

    this.resizeObserver = new ResizeObserver(() => this.fit());
    this.resizeObserver.observe(container);
    this.fit();
    this.renderer.setAnimationLoop(() => {
      for (const hook of this.frameHooks) hook();
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** Places one token per character at the given positions. */
  setPlayers(players: readonly { character: Character; position: number }[]): void {
    for (const token of this.tokens.values()) {
      this.scene.remove(token);
      disposeTree(token);
    }
    this.tokens.clear();
    this.positions.clear();
    for (const { character, position } of players) this.positions.set(character, position);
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
    void this.settle(from);

    if (reason === 'dice' || reason === 'min') {
      const step = to > from ? 1 : -1;
      for (let position = from; position !== to; position += step) {
        const next = position + step;
        if (next === to) this.positions.set(character, to);
        const last = next === to;
        await this.glide(token, last ? this.spotAt(character, to) : worldOf(this.map, next), 0.3, character, last ? to : null);
      }
    } else {
      this.positions.set(character, to);
      // Womp Womp throws the token high; the cannon blasts it back in a quick arc.
      const [height, ms] = reason === 'womp_womp' ? [2.2, SLIDE_MS] : reason === 'cannon' ? [1.8, 520] : [0.8, SLIDE_MS];
      await this.glide(token, this.spotAt(character, to), height, character, to, ms);
    }
  }

  /** Timo's Cannon: the shooter's cannon fires at a square and the ball hits it. Resolves just after the hit. */
  async fireCannon(shooter: Character, square: number): Promise<void> {
    const token = this.tokens.get(shooter);
    if (!token) return;
    await playCannonShot({
      scene: this.scene,
      shooter: token.position.clone(),
      target: worldOf(this.map, square),
      shake: (ms, amplitude) => this.shake(ms, amplitude),
    });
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
        onMove(event);
        if (hovered !== null) finish(hovered);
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
    const hit = raycaster.intersectObjects([...this.tiles.values(), ...this.tokens.values()], true)[0];
    if (!hit) return null;
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      if (typeof o.userData.square === 'number') return o.userData.square;
      if (typeof o.userData.character === 'string') return this.positions.get(o.userData.character as Character) ?? null;
    }
    return null;
  }

  /** Calls `onChange` with the square (0 = the start) under the mouse, or null when it is not over a square. */
  onHover(onChange: (square: number | null) => void): void {
    const canvas = this.renderer.domElement;
    let last: number | null | undefined;
    const report = (square: number | null): void => {
      if (square === last) return;
      last = square;
      onChange(square);
    };
    canvas.addEventListener('pointermove', (event) => report(this.squareFromPointer(event)));
    canvas.addEventListener('pointerleave', () => report(null));
  }

  /**
   * A mouse visits the figure of `character`, who stopped on a Mice Square: it steals `item`, or, with
   * `item` null, finds nothing to steal. Resolves when the mouse is gone.
   */
  async mouseVisit(character: Character, item: ItemId | null, onGrab?: () => void): Promise<void> {
    const token = this.tokens.get(character);
    if (!token) return;
    const loot = item ? await loadTexture(itemImageUrl(item, 'large')) : null;
    await playMouseVisit({
      scene: this.scene,
      token,
      spot: token.position.clone(),
      headY: token.position.y + STAND_HEIGHT + FIGURE_HEIGHT * token.scale.x + 0.3,
      loot,
      onGrab,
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

  private buildTiles(): void {
    const { map } = this;
    const ladderStarts = new Set(map.ladders.map((l) => l.from));
    const snakeHeads = new Map(map.snakes.map((s) => [s.from, s.to]));
    const ladderEnds = new Map(map.ladders.map((l) => [l.from, l.to]));
    const special = new Map(map.special.map((s) => [s.square, s.type]));

    const addTile = (position: number, color: number, number: string, tag: string): void => {
      const center = worldOf(map, position);
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.94, TILE_THICKNESS, 0.94), new THREE.MeshLambertMaterial({ color }));
      tile.position.set(center.x, TILE_TOP - TILE_THICKNESS / 2, center.z);
      tile.userData.square = position;
      this.tiles.set(position, tile);
      this.scene.add(tile);

      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 0.9),
        new THREE.MeshBasicMaterial({ map: labelTexture(number, tag), transparent: true }),
      );
      label.rotation.order = 'YXZ';
      label.rotation.set(-Math.PI / 2, Math.PI / 4, 0);
      label.position.set(center.x, TILE_TOP + 0.01, center.z);
      this.scene.add(label);
    };

    addTile(0, COLORS.start, 'START', '');

    for (let n = 1; n <= map.squares; n++) {
      const type = special.get(n);
      // Two alternating tile colors: stripes on the zigzag, a checkerboard on the spiral.
      const cell = cellOf(map, n);
      const even =
        map.layout.type === 'spiral' ? (cell.col + cell.row) % 2 === 0 : (Math.floor((n - 1) / map.layout.columns) + n) % 2 === 0;
      let color = even ? COLORS.tileA : COLORS.tileB;
      let tag = '';
      if (n === map.squares) {
        color = COLORS.last;
        tag = 'FINISH';
      } else if (type === 'min') {
        color = COLORS.min;
        tag = 'MIN';
      } else if (type === 'womp_womp') {
        color = COLORS.womp;
        tag = 'WOMP';
      } else if (type === 'mice') {
        color = COLORS.mice;
        tag = 'MICE';
        this.addCheese(n);
      } else if (ladderStarts.has(n)) {
        color = COLORS.ladderStart;
        tag = `▲ ${ladderEnds.get(n)}`;
      } else if (snakeHeads.has(n)) {
        color = COLORS.snakeHead;
        tag = `▼ ${snakeHeads.get(n)}`;
      }
      addTile(n, color, String(n), tag);
    }
  }

  /** A wedge of cheese in the back corner of a Mice Square. */
  private addCheese(square: number): void {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.36, 0);
    shape.lineTo(0, 0.19);
    shape.closePath();
    const wedge = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: false }),
      new THREE.MeshLambertMaterial({ color: COLORS.cheese }),
    );
    // The long side lies on the tile, the slope faces the camera.
    wedge.rotation.y = -Math.PI / 4 - Math.PI / 2;
    const holes = new THREE.MeshLambertMaterial({ color: COLORS.cheeseHole });
    for (const [x, r] of [
      [0.09, 0.028],
      [0.19, 0.02],
    ] as const) {
      const hole = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), holes);
      hole.position.set(x, 0.07 * (1 - x / 0.3) + 0.01, 0.2);
      wedge.add(hole);
    }
    const at = worldOf(this.map, square);
    // Back (away from the camera) and to the screen-left of the center.
    wedge.position.set(at.x - 0.05, TILE_TOP, at.z - 0.42);
    this.scene.add(wedge);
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
    const bottom = TILE_TOP - TILE_THICKNESS;
    const body = new THREE.MeshLambertMaterial({ color: COLORS.wall });
    const top = new THREE.MeshLambertMaterial({ color: COLORS.wallTop });
    for (const { inside, other } of wallsOf(this.map)) {
      // On the near side of the start pad the wall is flush with the pad: it hides the side of the pad, but not
      // the figures waiting there (the camera looks from the front).
      const nearPad = inside.col < 0 && other.row < inside.row;
      const height = TILE_THICKNESS + (nearPad ? 0 : ABOVE_TILES);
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
      this.scene.add(wall, cap);
    }
  }

  private buildLinks(): void {
    for (const { from, to } of this.map.ladders) {
      this.scene.add(ladderMesh(worldOf(this.map, from), worldOf(this.map, to)));
    }
    for (const { from, to } of this.map.snakes) {
      this.scene.add(snakeMesh(worldOf(this.map, from), worldOf(this.map, to)));
    }
  }

  /** Sizes the canvas and frames the whole board in an isometric view. */
  private fit(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);

    const { columns } = this.map.layout;
    const rows = rowCount(this.map);
    const center = new THREE.Vector3((columns - 2) / 2, 0, -(rows - 1) / 2);
    this.camera.position.copy(center).add(new THREE.Vector3(1, 1, 1).multiplyScalar(40));
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld();
    this.cameraBase.copy(this.camera.position);

    // Bounding box of the board (including the start pad and the tallest ladders/snakes) in camera space.
    const min = new THREE.Vector2(Infinity, Infinity);
    const max = new THREE.Vector2(-Infinity, -Infinity);
    for (const x of [-1.6, columns - 0.4]) {
      for (const y of [0, 1.8]) {
        for (const z of [-(rows - 1) - 0.6, 0.6]) {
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
    const cx = (min.x + max.x) / 2;
    const cy = (min.y + max.y) / 2;
    this.camera.left = cx - halfW;
    this.camera.right = cx + halfW;
    this.camera.top = cy + halfH;
    this.camera.bottom = cy - halfH;
    this.camera.updateProjectionMatrix();
  }
}
