import { CHARACTERS, type Character, type PlayerSetup } from './types.js';
import type { Rng } from './rng.js';

/** What a character slot is set to on the setup screen. */
export type Seat = 'human' | 'ai' | 'empty';

/** One slot per character, like the game setup in Heroes of Might and Magic III. */
export type Seats = Readonly<Record<Character, Seat>>;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = CHARACTERS.length;

/** Counts the seats that are set to `kind`. */
export function countSeats(seats: Seats, kind: Seat): number {
  return CHARACTERS.filter((c) => seats[c] === kind).length;
}

/**
 * Lists the problems with a seat setup (empty list = the game can start):
 * 2 to 6 players (one per character), and at least one human.
 */
export function seatProblems(seats: Seats): string[] {
  const problems: string[] = [];
  const humans = countSeats(seats, 'human');
  const players = humans + countSeats(seats, 'ai');
  if (players < MIN_PLAYERS) problems.push(`Set at least ${MIN_PLAYERS} characters to Human or AI.`);
  if (humans < 1) problems.push('At least one character must be Human.');
  return problems;
}

/** Turns a valid seat setup into the players of a game. Throws if the setup is not valid. */
export function playersFromSeats(seats: Seats): PlayerSetup[] {
  const problems = seatProblems(seats);
  if (problems.length > 0) throw new Error(problems.join(' '));
  return CHARACTERS.flatMap((character): PlayerSetup[] => {
    const seat = seats[character];
    return seat === 'empty' ? [] : [{ character, kind: seat }];
  });
}

/**
 * Hands the same seats (same number of humans, AIs and empty slots) to random
 * characters. This is the "Random" button on the setup screen.
 */
export function shuffleSeats(seats: Seats, rng: Rng): Seats {
  const pool: Seat[] = CHARACTERS.map((c) => seats[c]);
  // Fisher-Yates
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const a = pool[i] as Seat;
    pool[i] = pool[j] as Seat;
    pool[j] = a;
  }
  return Object.fromEntries(CHARACTERS.map((c, i) => [c, pool[i]])) as Record<Character, Seat>;
}
