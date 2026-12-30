import { describe, expect, it } from 'vitest';
import { ITEM_IDS } from '../rules/index.js';
import { ITEM_INFO, itemSvg } from './itemArt.js';

describe('item art', () => {
  for (const item of ITEM_IDS) {
    describe(item, () => {
      it('has a name and a description', () => {
        expect(ITEM_INFO[item].name.length).toBeGreaterThan(0);
        expect(ITEM_INFO[item].description.length).toBeGreaterThan(0);
      });

      for (const size of ['large', 'small'] as const) {
        it(`${size} picture is strict XML (it is loaded as an image)`, () => {
          const svg = itemSvg(item, size);
          expect(svg.startsWith('<svg ')).toBe(true);
          expect(svg.endsWith('</svg>')).toBe(true);
          for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
            const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1]);
            expect(new Set(names).size, tag.slice(0, 80)).toBe(names.length);
          }
          expect(svg).not.toMatch(/NaN|undefined/);
        });
      }
    });
  }
});
