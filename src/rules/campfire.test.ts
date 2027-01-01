import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, playTurn } from './game.js';
import { canUseItem, cannonTargets, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng } from './rng.js';
import { ActionError, applyAction } from './session.js';
import { isProtected, squareKind } from './squares.js';
import type { Character, GameState, PlayerState } from './types.js';

/** 24 squares: a Campfire on 12 and on 20, Quicksand on 8, snake 16 → 12. */
const map = parseMap(`
id: t
name: T
squares: 24
layout: { type: zigzag, columns: 6 }
snakes:
  - { from: 16, to: 12 }
special:
  - { square: 8, type: quicksand }
  - { square: 12, type: campfire }
  - { square: 20, type: campfire }
`);

const CANNON: PlayerState['items'] = ['timos_cannon', null, null];

function game(positions: Partial<Record<Character, number>>, patch: Partial<Record<Character, Partial<PlayerState>>> = {}): GameState {
  const state = createGame(
    map,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
      { character: 'May', kind: 'human' },
    ],
    { settings: { bonusEvery: 0 } },
  );
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0, ...patch[p.character] })),
  };
}

const at = (state: GameState, character: Character): PlayerState => state.players.find((p) => p.character === character) as PlayerState;

describe('the Campfire square', () => {
  it('is a kind of square', () => {
    expect(squareKind(map, 12)).toBe('campfire');
  });

  it('does nothing when a player stops on it', () => {
    // Lila 9 + 3 = 12.
    const { state, events } = playTurn(game({ Lila: 9 }), fixedRng([3]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 9, to: 12, reason: 'dice' },
    ]);
    expect(state.pending).toBeNull();
    expect(currentPlayer(state).character).toBe('Luna');
  });
});

describe('isProtected', () => {
  const player = (position: number, shielded = false, place: number | null = null) => ({ position, shielded, place });

  it('is true under an Energy Shield, on a Campfire, or both', () => {
    expect(isProtected(map, player(5, true))).toBe(true);
    expect(isProtected(map, player(12))).toBe(true);
    expect(isProtected(map, player(20, true))).toBe(true);
  });

  it('is false anywhere else, at the start, and for a player who has finished', () => {
    expect(isProtected(map, player(5))).toBe(false);
    expect(isProtected(map, player(0))).toBe(false);
    expect(isProtected(map, player(12, false, 1))).toBe(false);
  });
});

describe('Timo\'s Cannon and the Campfire', () => {
  it('cannot pick a Campfire square, even with a player on it', () => {
    const state = game({ Lila: 3, Luna: 12, May: 7 }, { Lila: { items: CANNON } });
    expect(cannonTargets(state)).toEqual([3, 7]);
    expect(() => applyAction(state, { type: 'use_item', slot: 0, square: 12 }, fixedRng([1]))).toThrow(ActionError);
    expect(() => useItem(state, 0, fixedRng([1]), { square: 12 })).toThrow(/Pick a square/);
  });

  it('cannot be used at all when everybody on a square is at a Campfire', () => {
    const state = game({ Lila: 0, Luna: 12, May: 20 }, { Lila: { items: CANNON } });
    expect(cannonTargets(state)).toEqual([]);
    expect(canUseItem(state, 0)).toBe(false);
  });

  it('cannot pick the shooter\'s own square when the shooter is at a Campfire', () => {
    const state = game({ Lila: 12, Luna: 5 }, { Lila: { items: CANNON } });
    expect(cannonTargets(state)).toEqual([5]);
  });

  it('can still hit a player on the square next to a Campfire, and does not touch the one on the Campfire', () => {
    const state = game({ Lila: 3, Luna: 12, May: 11 }, { Lila: { items: CANNON } });
    const { state: after, events } = useItem(state, 0, fixedRng([2]), { square: 11 });
    expect(at(after, 'May').position).toBe(9);
    expect(at(after, 'Luna').position).toBe(12);
    expect(events.find((e) => e.type === 'cannon_fired')).toMatchObject({ square: 11, blocked: [] });
  });

  it('protects a player who is pushed onto a Campfire from then on, and not one who leaves it', () => {
    // Luna on 14 is shot back 2 to 12.
    const start = game({ Lila: 1, Luna: 14 }, { Lila: { items: CANNON } });
    const shot = useItem(start, 0, fixedRng([2]), { square: 14 });
    expect(at(shot.state, 'Luna').position).toBe(12);
    expect(shot.events.filter((e) => e.type === 'cannon_fired' || e.type === 'move').length).toBe(2);
    expect(cannonTargets(shot.state)).toEqual([1]);

    // Later she moves off the Campfire and can be hit again.
    const left = { ...shot.state, players: shot.state.players.map((p) => (p.character === 'Luna' ? { ...p, position: 13 } : p)) };
    expect(cannonTargets(left)).toEqual([1, 13]);
  });

  it('protects at the same time as an Energy Shield (the shield still drops on the player\'s turn)', () => {
    const state = game({ Lila: 1, Luna: 12 }, { Luna: { shielded: true } });
    const afterLila = playTurn(state, fixedRng([1])).state;
    // Luna's turn: her shield is gone, but she stands on the Campfire, so she is still protected.
    expect(at(afterLila, 'Luna').shielded).toBe(false);
    expect(isProtected(map, at(afterLila, 'Luna'))).toBe(true);
  });
});
