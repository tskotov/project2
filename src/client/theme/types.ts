import type * as THREE from 'three';
import type { SquareKind } from '../../rules/index.js';

/**
 * The visual styles of the game. To add a style: add its id here, write a `Theme` in its own file in
 * this folder, and add it to `THEMES` in `index.ts` (the compiler points at both places). Nothing else
 * in the game needs to change: the board only ever asks the theme how things look.
 */
export const THEME_IDS = ['wooden', 'classic'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/**
 * How many tile units the picture on a square covers, across. A tile is a square seen as a diamond, and
 * the picture is a square turned to face the camera, so it has to be wider than the tile (about 1.33
 * units) to reach the corners of the diamond. A point on it is (right, up) from the middle of the tile,
 * in tile units: it is inside the tile when |right| + |up| is at most 0.66.
 */
export const FACE_UNITS = 1.34;

/** What the top of a square shows. */
export interface SquareFace {
  readonly kind: SquareKind;
  /** The square number (0 = the start). */
  readonly number: number;
  /** Extra small text: where a ladder or snake leads ("▲ 15"), or empty. */
  readonly tag: string;
}

/** A tile material that can glow (the hover and idle animations make it glow). */
export type TileMaterial = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;

/** The area the squares cover, in world coordinates (the start pad included). */
export interface BoardExtents {
  /** Where the numbered squares begin on the left (the start pad is to the left of this). */
  readonly gridMinX: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface SceneStyle {
  /** The color around and behind the board. */
  readonly background: number;
  readonly ambient: { readonly color: number; readonly intensity: number };
  /** Soft light from above (sky color) and below (ground color). */
  readonly hemisphere?: { readonly sky: number; readonly ground: number; readonly intensity: number };
  readonly sun: { readonly color: number; readonly intensity: number; readonly position: readonly [number, number, number] };
  /** Whether things cast shadows. */
  readonly shadows: boolean;
}

/** Colors for the 3D extras that stand on some squares. */
export interface PropColors {
  readonly cheese: number;
  readonly cheeseHole: number;
  readonly pole: number;
  readonly flagA: number;
  readonly flagB: number;
}

/** Colors of the effects (dust, crumbs, sparkles, glows). */
export interface FxColors {
  /** The glow of a square under the mouse. */
  readonly hoverGlow: number;
  /** Dust when a figure lands or a Min Square throws it back. */
  readonly dust: readonly number[];
  /** Smoke around a Womp Womp. */
  readonly womp: readonly number[];
  /** Crumbs when a mouse steals. */
  readonly crumbs: readonly number[];
  /** The glow and the sparkles of the finish. */
  readonly sparkle: number;
  /** The slow glow of a Womp Womp square. */
  readonly wompGlow: number;
  /** The bubble of an Energy Shield, and the sparks when it takes a hit. */
  readonly shield: number;
}

export interface Theme {
  readonly id: ThemeId;
  /** The name the player sees. */
  readonly name: string;
  readonly scene: SceneStyle;

  readonly tile: {
    /** Width and depth of a tile (a square is 1 x 1, the rest is the gap). */
    readonly size: number;
    readonly thickness: number;
    /** Rounding of the edges (0 = sharp). */
    readonly radius: number;
    /** A new material for one tile (every tile has its own, so it can glow on its own). `even` alternates the two tile colors. */
    material(kind: SquareKind, context: { readonly square: number; readonly even: boolean }): TileMaterial;
  };

  /**
   * The picture on a square, as an SVG. Every kind of square has an entry (or null for none), so a new
   * kind of square cannot be added without deciding how it looks in every theme.
   */
  readonly emblems: Readonly<Record<SquareKind, string | null>>;
  /** Paints the top of a square (number, emblem, text) on a transparent canvas of `size` x `size`, which covers `FACE_UNITS` tile units. */
  paintFace(ctx: CanvasRenderingContext2D, size: number, face: SquareFace, emblem: CanvasImageSource | null): void;

  /** What the squares sit on (a wooden tray and a table, for example), or nothing. `margin` is how far it reaches past the squares. */
  readonly base: {
    readonly margin: number;
    create(extents: BoardExtents): THREE.Object3D | null;
  };

  readonly walls: { readonly body: number; readonly cap: number };
  readonly links: { readonly ladder: number; readonly snake: number };
  readonly props: PropColors;
  readonly fx: FxColors;
}
