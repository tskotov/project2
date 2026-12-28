import * as THREE from 'three';
import { cellOf, rowCount, type Character, type MapDef, type MoveReason } from '../rules/index.js';
import { CHARACTER_COLORS } from './characters.js';

const TILE_TOP = 0.1;
const HOP_MS = 220;
const SLIDE_MS = 650;

const COLORS = {
  background: 0xdfe8f2,
  tileA: 0xf3e9d2,
  tileB: 0xe6d8b8,
  ladderStart: 0xbfe3b4,
  snakeHead: 0xf2b8b5,
  min: 0xf8c471,
  womp: 0xc7a6e8,
  last: 0xffe066,
  start: 0xb8c4d6,
  ladder: 0x8b5a2b,
  snake: 0x2e9e5b,
};

function tween(ms: number, step: (t: number) => void): Promise<void> {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const frame = (now: number): void => {
      const t = Math.min(1, (now - startedAt) / ms);
      step(t);
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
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
  private readonly resizeObserver: ResizeObserver;
  private players: readonly Character[] = [];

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
    this.buildLinks();

    this.resizeObserver = new ResizeObserver(() => this.fit());
    this.resizeObserver.observe(container);
    this.fit();
    this.renderer.setAnimationLoop(() => this.renderer.render(this.scene, this.camera));
  }

  /** Places one token per character at the given positions. */
  setPlayers(players: readonly { character: Character; position: number }[]): void {
    for (const token of this.tokens.values()) this.scene.remove(token);
    this.tokens.clear();
    this.players = players.map((p) => p.character);
    for (const { character, position } of players) {
      const token = new THREE.Group();
      const material = new THREE.MeshLambertMaterial({ color: CHARACTER_COLORS[character] });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.4, 16), material);
      body.position.y = 0.2;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), material);
      head.position.y = 0.55;
      token.add(body, head);
      token.position.copy(this.spot(character, position));
      this.tokens.set(character, token);
      this.scene.add(token);
    }
  }

  /** Animates a token. Dice moves and Min Square hop square by square, the rest slide in an arc. */
  async moveToken(character: Character, from: number, to: number, reason: MoveReason): Promise<void> {
    const token = this.tokens.get(character);
    if (!token || from === to) return;

    if (reason === 'dice' || reason === 'min') {
      const step = to > from ? 1 : -1;
      for (let position = from; position !== to; position += step) {
        const a = this.spot(character, position);
        const b = this.spot(character, position + step);
        await tween(HOP_MS, (t) => token.position.copy(arcPoint(a, b, t, 0.3)));
      }
    } else {
      const a = this.spot(character, from);
      const b = this.spot(character, to);
      const height = reason === 'womp_womp' ? 2.2 : 0.8;
      await tween(SLIDE_MS, (t) => token.position.copy(arcPoint(a, b, t, height)));
    }
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
          material.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Where a token stands: the tile, shifted sideways so several tokens on one tile do not overlap. */
  private spot(character: Character, position: number): THREE.Vector3 {
    const index = this.players.indexOf(character);
    const shift = (index - (this.players.length - 1) / 2) * 0.28;
    const screenRight = new THREE.Vector3(1, 0, -1).normalize();
    return worldOf(this.map, position).add(screenRight.multiplyScalar(shift));
  }

  private buildTiles(): void {
    const { map } = this;
    const ladderStarts = new Set(map.ladders.map((l) => l.from));
    const snakeHeads = new Map(map.snakes.map((s) => [s.from, s.to]));
    const ladderEnds = new Map(map.ladders.map((l) => [l.from, l.to]));
    const special = new Map(map.special.map((s) => [s.square, s.type]));

    const addTile = (position: number, color: number, number: string, tag: string): void => {
      const center = worldOf(map, position);
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.2, 0.94), new THREE.MeshLambertMaterial({ color }));
      tile.position.set(center.x, TILE_TOP - 0.1, center.z);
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
      let color = (Math.floor((n - 1) / map.layout.columns) + n) % 2 === 0 ? COLORS.tileA : COLORS.tileB;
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
