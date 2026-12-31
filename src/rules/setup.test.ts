import { describe, expect, it } from 'vitest';
import { fixedRng, seededRng } from './rng.js';
import { countSeats, playersFromSeats, seatProblems, shuffleSeats, type Seats } from './setup.js';
import { CHARACTERS } from './types.js';

const seats = (overrides: Partial<Seats> = {}): Seats => ({
  Lila: 'empty',
  Luna: 'empty',
  May: 'empty',
  Jake: 'empty',
  Alex: 'empty',
  Zoro: 'empty',
  ...overrides,
});

describe('playersFromSeats', () => {
  it('builds 1 human + 1 AI', () => {
    expect(playersFromSeats(seats({ Lila: 'human', Luna: 'ai' }))).toEqual([
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ]);
  });

  it('allows 5 humans (5 players)', () => {
    const players = playersFromSeats(
      seats({ Lila: 'human', Luna: 'human', May: 'human', Jake: 'human', Alex: 'human' }),
    );
    expect(players).toHaveLength(5);
    expect(players.every((p) => p.kind === 'human')).toBe(true);
  });

  it('allows 3 humans + 1 AI (4 players), in character order', () => {
    const players = playersFromSeats(seats({ Zoro: 'human', May: 'ai', Lila: 'human', Jake: 'human' }));
    expect(players.map((p) => `${p.character}:${p.kind}`)).toEqual([
      'Lila:human',
      'May:ai',
      'Jake:human',
      'Zoro:human',
    ]);
  });

  it('does not offer Taras: he is switched off for now', () => {
    expect([...CHARACTERS]).toEqual(['Lila', 'Luna', 'May', 'Jake', 'Alex', 'Zoro']);
    expect(CHARACTERS as readonly string[]).not.toContain('Taras');
  });

  it('allows 1 human + 5 AI (6 players)', () => {
    const players = playersFromSeats(
      seats({ Lila: 'ai', Luna: 'ai', May: 'ai', Jake: 'ai', Alex: 'human', Zoro: 'ai' }),
    );
    expect(players).toHaveLength(6);
    expect(players.filter((p) => p.kind === 'human')).toHaveLength(1);
  });

  it('rejects fewer than 2 players', () => {
    expect(() => playersFromSeats(seats({ Lila: 'human' }))).toThrow(/at least 2/);
    expect(() => playersFromSeats(seats())).toThrow(/at least 2/);
  });

  it('rejects a game without a human', () => {
    expect(() => playersFromSeats(seats({ Lila: 'ai', Luna: 'ai' }))).toThrow(/Human/);
  });
});

describe('seatProblems', () => {
  it('is empty for a valid setup', () => {
    expect(seatProblems(seats({ Lila: 'human', Luna: 'ai' }))).toEqual([]);
  });

  it('lists every problem', () => {
    expect(seatProblems(seats())).toHaveLength(2);
  });
});

describe('shuffleSeats', () => {
  const setup = seats({ Lila: 'human', Luna: 'human', May: 'ai', Jake: 'ai', Alex: 'ai' });

  it('keeps the number of humans, AIs and empty slots', () => {
    for (let seed = 0; seed < 100; seed++) {
      const shuffled = shuffleSeats(setup, seededRng(seed));
      expect(countSeats(shuffled, 'human')).toBe(2);
      expect(countSeats(shuffled, 'ai')).toBe(3);
      expect(countSeats(shuffled, 'empty')).toBe(1);
      expect(Object.keys(shuffled)).toEqual([...CHARACTERS]);
    }
  });

  it('moves the seats to other characters', () => {
    const moved = Array.from({ length: 20 }, (_, seed) => shuffleSeats(setup, seededRng(seed))).some(
      (s) => CHARACTERS.some((c) => s[c] !== setup[c]),
    );
    expect(moved).toBe(true);
  });

  it('is predictable with a fixed rng', () => {
    // i=5 swaps with 0, i=4 with 0, i=3 with 0, i=2 with 0, i=1 with 0
    const shuffled = shuffleSeats(setup, fixedRng([0, 0, 0, 0, 0]));
    expect(CHARACTERS.map((c) => shuffled[c])).toEqual(['human', 'ai', 'ai', 'ai', 'empty', 'human']);
  });
});
