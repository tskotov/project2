import { describe, expect, it } from 'vitest';
import { fixedRng, mathRng, seededRng } from './rng.js';

describe('rng', () => {
  it('seededRng is repeatable and stays in range', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    for (let i = 0; i < 100; i++) {
      const value = a.int(1, 6);
      expect(value).toBe(b.int(1, 6));
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(6);
    }
  });

  it('seededRng can produce every die face', () => {
    const rng = seededRng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(rng.int(1, 6));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('mathRng stays in range', () => {
    const rng = mathRng();
    for (let i = 0; i < 200; i++) {
      const value = rng.int(1, 3);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(3);
    }
  });

  it('fixedRng returns values in order and complains about misuse', () => {
    const rng = fixedRng([3, 6]);
    expect(rng.int(1, 6)).toBe(3);
    expect(() => rng.int(1, 3)).toThrow(/outside the requested range/);
    expect(() => rng.int(1, 6)).toThrow(/ran out/);
  });
});
