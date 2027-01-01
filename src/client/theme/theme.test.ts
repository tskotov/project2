import { describe, expect, it } from 'vitest';
import { SPECIAL_TYPES, type SquareKind } from '../../rules/index.js';
import { screenOffset } from '../squareFx.js';
import { DEFAULT_THEME_ID, THEMES, THEME_IDS, getTheme, isThemeId, themeFromLocation } from './index.js';

const ALL_KINDS: readonly SquareKind[] = ['start', 'finish', 'plain', 'ladder', 'snake', ...SPECIAL_TYPES];

/** Names of all attributes in a tag. */
const attributeNames = (tag: string): string[] => [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1] as string);

describe('the theme registry', () => {
  it('has a theme for every theme id, and each theme knows its own id', () => {
    expect(Object.keys(THEMES).sort()).toEqual([...THEME_IDS].sort());
    for (const id of THEME_IDS) expect(THEMES[id].id).toBe(id);
  });

  it('gives every theme a name the player can read', () => {
    for (const theme of Object.values(THEMES)) expect(theme.name.length).toBeGreaterThan(2);
  });

  it('uses the wooden theme by default, and for anything it does not know', () => {
    expect(DEFAULT_THEME_ID).toBe('wooden');
    expect(getTheme().id).toBe('wooden');
    expect(getTheme('nonsense').id).toBe('wooden');
    expect(getTheme(null).id).toBe('wooden');
  });

  it('finds a theme by id and from the page address (?theme=...)', () => {
    expect(getTheme('classic').id).toBe('classic');
    expect(themeFromLocation('?theme=classic').id).toBe('classic');
    expect(themeFromLocation('?theme=wooden').id).toBe('wooden');
    expect(themeFromLocation('').id).toBe('wooden');
    expect(themeFromLocation('?theme=nope').id).toBe('wooden');
  });

  it('knows which texts are theme ids', () => {
    expect(isThemeId('wooden')).toBe(true);
    expect(isThemeId('classic')).toBe(true);
    expect(isThemeId('nope')).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });
});

describe.each(THEME_IDS)('the %s theme', (id) => {
  const theme = THEMES[id];

  it('has an emblem entry for every kind of square (a picture, or null for none)', () => {
    expect(Object.keys(theme.emblems).sort()).toEqual([...ALL_KINDS].sort());
  });

  it('has emblems that are strict XML (they are loaded as images)', () => {
    for (const [kind, svg] of Object.entries(theme.emblems)) {
      if (svg === null) continue;
      expect(svg.startsWith('<svg '), kind).toBe(true);
      expect(svg.endsWith('</svg>'), kind).toBe(true);
      expect(svg, kind).not.toMatch(/NaN|undefined/);
      for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
        const names = attributeNames(tag);
        expect(new Set(names).size, `${kind}: ${tag.slice(0, 60)}`).toBe(names.length);
      }
    }
  });

  it('has sensible tile sizes: a gap between tiles, some thickness, rounding that fits', () => {
    expect(theme.tile.size).toBeGreaterThan(0.5);
    expect(theme.tile.size).toBeLessThan(1);
    expect(theme.tile.thickness).toBeGreaterThan(0);
    expect(theme.tile.radius).toBeGreaterThanOrEqual(0);
    expect(theme.tile.radius).toBeLessThan(theme.tile.thickness);
  });

  it('has lights', () => {
    expect(theme.scene.ambient.intensity).toBeGreaterThan(0);
    expect(theme.scene.sun.intensity).toBeGreaterThan(0);
    expect(theme.scene.sun.position).toHaveLength(3);
  });

  it('has effect colors to pick from', () => {
    for (const colors of [theme.fx.dust, theme.fx.womp, theme.fx.crumbs]) expect(colors.length).toBeGreaterThan(0);
  });

  it('has a base margin of zero or more', () => {
    expect(theme.base.margin).toBeGreaterThanOrEqual(0);
  });
});

describe('the wooden theme', () => {
  const emblems = THEMES.wooden.emblems;

  it('paints a picture on every square that does something', () => {
    for (const kind of ['start', 'finish', 'ladder', 'snake', 'min', 'womp_womp', 'mice', 'reroll', 'gift_box', 'quicksand', 'campfire'] as const) {
      expect(emblems[kind], kind).not.toBeNull();
    }
  });

  it('leaves plain squares with just their number', () => {
    expect(emblems.plain).toBeNull();
  });

  it('shows a question mark on the squares that are not working yet', () => {
    for (const kind of ['little_story', 'helper', 'good_or_bad', 'the_x', 'tell_a_joke', 'miss_a_turn', 'swap_with_loser'] as const) {
      expect(emblems[kind], kind).toBe(emblems.little_story);
    }
  });

  it('casts shadows', () => {
    expect(THEMES.wooden.scene.shadows).toBe(true);
  });
});

describe('the classic theme', () => {
  it('has no pictures and no base', () => {
    expect(Object.values(THEMES.classic.emblems).every((svg) => svg === null)).toBe(true);
    expect(THEMES.classic.base.margin).toBe(0);
    expect(THEMES.classic.base.create({ gridMinX: -0.5, minX: -1.5, maxX: 6.5, minZ: -5.5, maxZ: 0.5 })).toBeNull();
  });

  it('gives every tile its own material (so each can glow on its own)', () => {
    const a = THEMES.classic.tile.material('plain', { square: 1, even: true });
    const b = THEMES.classic.tile.material('plain', { square: 2, even: true });
    expect(a).not.toBe(b);
    expect(a.emissive).toBeDefined();
  });
});

describe('screenOffset', () => {
  it('"right" runs along the screen to the right, "up" away from the camera', () => {
    const right = screenOffset(1, 0);
    expect(right.x).toBeCloseTo(Math.SQRT1_2);
    expect(right.z).toBeCloseTo(-Math.SQRT1_2);
    const up = screenOffset(0, 1);
    expect(up.x).toBeCloseTo(-Math.SQRT1_2);
    expect(up.z).toBeCloseTo(-Math.SQRT1_2);
  });

  it('keeps the ground level', () => {
    expect(screenOffset(0.3, -0.7).y).toBe(0);
  });
});
