import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../rules/index.js';
import { HEAD_VIEW, figureSvg } from './figureArt.js';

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
});
