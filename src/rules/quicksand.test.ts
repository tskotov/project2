import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, playTurn } from './game.js';
import { canUseItem, cannonTargets, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng } from './rng.js';
import { applyAction, autoAction } from './session.js';
import { isStuck, squareKind } from './squares.js';
import { QUICKSAND_ESCAPE, type Character, type GameState, type PlayerState } from './types.js';

/** 24 squares: Quicksand on 8, a Campfire on 12, snakes 14 → 8 (down onto the Quicksand) and 16 → 12, a ladder 2 → 5. */
const map = parseMap(`
id: t
name: T
squares: 24
layout: { type: zigzag, columns: 6 }
ladders:
  - { from: 2, to: 5 }
snakes:
  - { from: 14, to: 8 }
  - { from: 16, to: 12 }
special:
  - { square: 8, type: quicksand }
  - { square: 12, type: campfire }
`);

function game(positions: Partial<Record<Character, number>>, patch: Partial<Record<Character, Partial<PlayerState>>> = {}): GameState {
  const state = createGame(
    map,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ],
    { settings: { bonusEvery: 0 } },
  );
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, position: positions[p.character] ?? 0, ...patch[p.character] })),
  };
}

const at = (state: GameState, character: Character): PlayerState => state.players.find((p) => p.character === character) as PlayerState;
const noRng = fixedRng([]);

describe('the Quicksand square', () => {
  it('is a kind of square, and the escape roll is 4', () => {
    expect(squareKind(map, 8)).toBe('quicksand');
    expect(QUICKSAND_ESCAPE).toBe(4);
  });

  it('sinks a player who stops on it (no move, the turn passes)', () => {
    // Lila 5 + 3 = 8.
    const { state, events } = playTurn(game({ Lila: 5 }), fixedRng([3]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 5, to: 8, reason: 'dice' },
      { type: 'quicksand_sunk', character: 'Lila', square: 8 },
    ]);
    expect(at(state, 'Lila').position).toBe(8);
    expect(currentPlayer(state).character).toBe('Luna');
    expect(isStuck(map, at(state, 'Lila'))).toBe(true);
  });

  it('also sinks a player who slides onto it down a snake (a chained effect)', () => {
    // Lila 11 + 3 = 14, the snake takes her to 8.
    const { events } = playTurn(game({ Lila: 11 }), fixedRng([3]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'quicksand_sunk']);
  });

  it('also sinks a player pushed onto it by a cannon shot, in somebody else\'s turn', () => {
    const start = game({ Lila: 1, Luna: 10 }, { Lila: { items: ['timos_cannon', null, null] } });
    const { state, events } = useItem(start, 0, fixedRng([2]), { square: 10 });
    expect(at(state, 'Luna').position).toBe(8);
    expect(events.at(-1)).toEqual({ type: 'quicksand_sunk', character: 'Luna', square: 8 });
    expect(isStuck(map, at(state, 'Luna'))).toBe(true);
  });

  it('does not sink a player who only passes over it', () => {
    const { events } = playTurn(game({ Lila: 6 }), fixedRng([4]));
    expect(events.some((e) => e.type === 'quicksand_sunk')).toBe(false);
  });
});

describe('being stuck', () => {
  it('is worked out from the position: only a player on a Quicksand square who has not finished', () => {
    expect(isStuck(map, { position: 8, place: null })).toBe(true);
    expect(isStuck(map, { position: 7, place: null })).toBe(false);
    expect(isStuck(map, { position: 0, place: null })).toBe(false);
    expect(isStuck(map, { position: 8, place: 1 })).toBe(false);
  });

  it.each([1, 2, 3])('keeps a player who rolls %i where they are, and the turn passes', (roll) => {
    const { state, events } = playTurn(game({ Lila: 8 }), fixedRng([roll]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: roll, sides: 6 },
      { type: 'quicksand_stuck', character: 'Lila', square: 8, value: roll, needed: 4 },
    ]);
    expect(at(state, 'Lila').position).toBe(8);
    expect(currentPlayer(state).character).toBe('Luna');
    expect(isStuck(map, at(state, 'Lila'))).toBe(true);
  });

  it.each([4, 5])('lets a player who rolls %i pull free and move by the whole roll', (roll) => {
    const { state, events } = playTurn(game({ Lila: 8 }), fixedRng([roll]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: roll, sides: 6 },
      { type: 'quicksand_free', character: 'Lila', square: 8, value: roll },
      { type: 'move', character: 'Lila', from: 8, to: 8 + roll, reason: 'dice' },
    ]);
    expect(at(state, 'Lila').position).toBe(8 + roll);
    expect(isStuck(map, at(state, 'Lila'))).toBe(false);
  });

  it('sinks again when the escape lands on the snake that leads back', () => {
    // 8 + 6 = 14, the snake takes the player back to 8.
    const { events, state } = playTurn(game({ Lila: 8 }), fixedRng([6]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'quicksand_free', 'move', 'move', 'quicksand_sunk']);
    expect(at(state, 'Lila').position).toBe(8);
  });

  it('does not check anything for a player who is not on a Quicksand square', () => {
    const { events } = playTurn(game({ Lila: 7 }), fixedRng([1]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'quicksand_sunk']);
  });

  it('counts a failed roll as the player\'s turn', () => {
    const one = playTurn(game({ Lila: 8, Luna: 3 }), fixedRng([2])).state;
    const two = playTurn(one, fixedRng([1])).state;
    expect(at(two, 'Lila').turns).toBe(2);
    expect(currentPlayer(two).character).toBe('Lila');
  });

  it('is decided by the roll that is kept after a Double Roll', () => {
    const items = { Lila: { items: ['double_roll', null, null] as PlayerState['items'] } };
    const use = (keep: number) => {
      let state = applyAction(game({ Lila: 8 }, items), { type: 'use_item', slot: 0 }, noRng).state;
      state = applyAction(state, { type: 'roll' }, fixedRng([2, 5])).state;
      return applyAction(state, { type: 'choose_roll', keep }, noRng);
    };
    expect(use(1).events.map((e) => e.type)).toEqual(['roll', 'quicksand_free', 'move']);
    expect(use(0).events.map((e) => e.type)).toEqual(['roll', 'quicksand_stuck']);
  });

  it('is easier with a Lucky Eight (a roll of 5 on the D8 pulls free)', () => {
    const items = { Lila: { items: ['lucky_eight', null, null] as PlayerState['items'] } };
    let state = applyAction(game({ Lila: 8 }, items), { type: 'use_item', slot: 0 }, noRng).state;
    const { events } = applyAction(state, { type: 'roll' }, fixedRng([7]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'quicksand_free', 'move']);
    state = applyAction(state, { type: 'roll' }, fixedRng([3])).state;
    expect(at(state, 'Lila').position).toBe(8);
  });

  it('can use items: a stuck player can shoot the cannon, and the Energy Shield changes nothing', () => {
    const items = { Lila: { items: ['timos_cannon', null, null] as PlayerState['items'] }, Luna: {} };
    const start = game({ Lila: 8, Luna: 10 }, items);
    expect(canUseItem(start, 0)).toBe(true);
    const shot = applyAction(start, { type: 'use_item', slot: 0, square: 10 }, fixedRng([1]));
    expect(shot.events.some((e) => e.type === 'cannon_fired')).toBe(true);
    expect(isStuck(map, at(shot.state, 'Lila'))).toBe(true);

    const shielded = game({ Lila: 8 }, { Lila: { shielded: true } });
    expect(playTurn(shielded, fixedRng([2])).events.at(-1)?.type).toBe('quicksand_stuck');
  });

  it('is undone by a cannon shot that pushes the player away: their next turn is a normal one', () => {
    const start = game({ Lila: 1, Luna: 8 }, { Lila: { items: ['timos_cannon', null, null] } });
    const shot = useItem(start, 0, fixedRng([2]), { square: 8 });
    expect(at(shot.state, 'Luna').position).toBe(6);
    expect(isStuck(map, at(shot.state, 'Luna'))).toBe(false);
    // Lila rolls, then Luna (who was pushed to 6) rolls a 2 and simply moves (back onto the Quicksand).
    const lilaTurn = playTurn(shot.state, fixedRng([1])).state;
    const { events, state } = playTurn(lilaTurn, fixedRng([2]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'quicksand_sunk']);
    expect(at(state, 'Luna').position).toBe(8);
  });

  it('is played by the computer like any other turn', () => {
    const start = game({ Lila: 1, Luna: 8 });
    const afterLila = playTurn(start, fixedRng([1])).state;
    const action = autoAction(afterLila, fixedRng([]));
    expect(action).toEqual({ type: 'roll' });
    expect(applyAction(afterLila, action, fixedRng([2])).events.at(-1)?.type).toBe('quicksand_stuck');
  });

  it('is not a cannon target any differently from other squares', () => {
    expect(cannonTargets(game({ Lila: 8, Luna: 3 }))).toEqual([3, 8]);
  });
});
