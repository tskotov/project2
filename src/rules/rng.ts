/** Source of randomness. Injected into the rules so tests can use fixed rolls. */
export interface Rng {
  /** Random integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
}

export function mathRng(): Rng {
  return {
    int: (min, max) => min + Math.floor(Math.random() * (max - min + 1)),
  };
}

/** Deterministic generator (mulberry32). The same seed gives the same sequence. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (min, max) => min + Math.floor(next() * (max - min + 1)) };
}

/**
 * Returns the given values one by one, ignoring the requested range's randomness.
 * Throws if a value is outside the requested range or the values run out.
 */
export function fixedRng(values: readonly number[]): Rng {
  let i = 0;
  return {
    int(min, max) {
      const value = values[i++];
      if (value === undefined) throw new Error('fixedRng: ran out of values');
      if (value < min || value > max) {
        throw new Error(`fixedRng: value ${value} is outside the requested range ${min}-${max}`);
      }
      return value;
    },
  };
}
