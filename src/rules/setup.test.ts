import { describe, expect, it } from 'vitest';
import { fixedRng, seededRng } from './rng.js';
import { assignCharacters } from './setup.js';

describe('assignCharacters', () => {
  it('keeps explicit choices', () => {
    expect(assignCharacters('Jake', 'May', fixedRng([]))).toEqual({ human: 'Jake', ai: 'May' });
  });

  it('picks a random character for the AI that differs from the human', () => {
    // free = every character except Lila, so index 0 is Luna
    expect(assignCharacters('Lila', 'random', fixedRng([0]))).toEqual({ human: 'Lila', ai: 'Luna' });
  });

  it('picks a random human character that differs from the AI', () => {
    // free = every character except Lila, so index 4 is Zoro
    expect(assignCharacters('random', 'Lila', fixedRng([4]))).toEqual({ human: 'Zoro', ai: 'Lila' });
  });

  it('never gives both players the same character when both are random', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { human, ai } = assignCharacters('random', 'random', seededRng(seed));
      expect(human).not.toBe(ai);
    }
  });

  it('rejects the same explicit character for both', () => {
    expect(() => assignCharacters('May', 'May', fixedRng([]))).toThrow(/cannot be May/);
  });
});
