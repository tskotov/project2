import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../rules/index.js';
import { DISABLED_LOOKS, FIGURE_VIEWBOX, HEAD_VIEW, disabledFigureSvg, figureSvg, figureViewBox } from './figureArt.js';

/** Names of all attributes in a tag, e.g. `<path d="" fill="">` gives ["d", "fill"]. */
function attributeNames(tag: string): string[] {
  return [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1] as string);
}

describe('figureSvg', () => {
  // The SVG is loaded as an <img>, where the browser is strict: one XML error and the figure is blank.
  const views = [
    ['figure', undefined],
    ['head', HEAD_VIEW],
  ] as const;
  for (const [what, view] of views) for (const character of CHARACTERS) {
    describe(`${character} (${what})`, () => {
      const svg = figureSvg(character, view);

      it('has no attribute twice on the same tag', () => {
        for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
          const names = attributeNames(tag);
          expect(new Set(names).size, tag.slice(0, 80)).toBe(names.length);
        }
      });

      it('has balanced groups and one root', () => {
        expect(svg.match(/<g[\s>]/g)?.length).toBe(svg.match(/<\/g>/g)?.length);
        expect(svg.startsWith('<svg ')).toBe(true);
        expect(svg.endsWith('</svg>')).toBe(true);
      });

      it('has no unescaped ampersands or NaN coordinates', () => {
        expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#)/);
        expect(svg).not.toMatch(/NaN|undefined/);
      });
    });
  }

  it('shows the whole figure by default and only the head with HEAD_VIEW', () => {
    expect(figureSvg('Lila')).toContain('viewBox="0 0 200 400"');
    expect(figureSvg('Lila', HEAD_VIEW)).toContain(`viewBox="${HEAD_VIEW.x} ${HEAD_VIEW.y} ${HEAD_VIEW.width} ${HEAD_VIEW.height}"`);
  });

  it('keeps the head portrait the same size for every character', () => {
    for (const character of CHARACTERS) {
      expect(figureSvg(character, HEAD_VIEW)).toContain(`viewBox="${HEAD_VIEW.x} ${HEAD_VIEW.y} ${HEAD_VIEW.width} ${HEAD_VIEW.height}"`);
    }
  });

  it('gives every playable character the usual 200 x 400 drawing', () => {
    for (const character of CHARACTERS) expect(figureViewBox(character)).toEqual({ x: 0, y: 0, ...FIGURE_VIEWBOX });
  });
});

// Taras is switched off, but his drawing must stay valid so he can be turned on again.
describe('disabled characters', () => {
  const taras = disabledFigureSvg('Taras');

  it('are not playable', () => {
    expect(CHARACTERS as readonly string[]).not.toContain('Taras');
    expect(Object.keys(DISABLED_LOOKS)).toEqual(['Taras']);
  });

  it("keep Taras's drawing valid (strict XML, no duplicate attributes)", () => {
    expect(taras.startsWith('<svg ')).toBe(true);
    expect(taras.endsWith('</svg>')).toBe(true);
    expect(taras.match(/<g[\s>]/g)?.length).toBe(taras.match(/<\/g>/g)?.length);
    expect(taras).not.toMatch(/NaN|undefined/);
    for (const tag of taras.match(/<[a-zA-Z][^>]*>/g) ?? []) {
      const names = attributeNames(tag);
      expect(new Set(names).size, tag.slice(0, 80)).toBe(names.length);
    }
  });

  it('keep Taras wider than the others, centered, so his wings fit', () => {
    const wide = figureViewBox('Taras');
    expect(wide.width).toBeGreaterThan(FIGURE_VIEWBOX.width);
    expect(wide.x + wide.width / 2).toBe(FIGURE_VIEWBOX.width / 2);
    expect(taras).toContain(`viewBox="${wide.x} 0 ${wide.width} ${wide.height}"`);
  });
});
