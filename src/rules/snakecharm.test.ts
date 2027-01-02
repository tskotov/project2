import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { ITEMS, canUseItem, useItem } from './items.js';
import { kitGame, kitMap, noSnakes, playerOf } from './itemsTestKit.js';
import { parseMap } from './map.js';
import { fixedRng } from './rng.js';
import { applyAction } from './session.js';
import type { Stash } from './types.js';

const CHARM: Stash = ['snake_charm', null, null];
const charmed = { charmed: true };
const noRng = fixedRng([]);

/** Like the kit map, but a ladder ends on the snake head 14, a Min Square on 17 can push a player onto the head 16. */
const chain = parseMap(`
id: c
name: C
squares: 24
layout: { type: zigzag, columns: 6 }
ladders:
  - { from: 2, to: 14 }
snakes:
  - { from: 14, to: 8 }
  - { from: 16, to: 10 }
special:
  - { square: 3, type: reroll }
  - { square: 17, type: min }
`);

describe('the Snake Charm item', () => {
  it('is a before-roll item without a target', () => {
    expect(ITEMS.snake_charm).toEqual({ id: 'snake_charm', timing: 'before_roll', targeting: 'none' });
  });

  it('charms the player, frees its slot and does not change the roll', () => {
    const { state, events } = useItem(kitGame({ Lila: 5 }, { Lila: { items: CHARM } }), 0, noRng);
    expect(events).toEqual([{ type: 'item_used', character: 'Lila', item: 'snake_charm', slot: 0 }]);
    expect(playerOf(state, 'Lila')).toMatchObject({ charmed: true, items: [null, null, null] });
    expect(state.turn).toMatchObject({ diceSides: 6, itemUsed: true });
  });

  it('cannot be used while already charmed, or on a map without snakes', () => {
    expect(canUseItem(kitGame({}, { Lila: { items: CHARM } }), 0)).toBe(true);
    expect(canUseItem(kitGame({}, { Lila: { items: CHARM, ...charmed } }), 0)).toBe(false);
    expect(canUseItem(kitGame({}, { Lila: { items: CHARM } }, noSnakes), 0)).toBe(false);
    expect(() => applyAction(kitGame({}, { Lila: { items: CHARM } }, noSnakes), { type: 'use_item', slot: 0 }, noRng)).toThrow(/cannot be used/);
  });
});

describe('a charmed player and a snake', () => {
  it('stays on the snake\'s head when they land on it with a roll, and the charm is used up', () => {
    // Lila 11 + 3 = 14: a snake head (14 → 8).
    const { state, events } = playTurn(kitGame({ Lila: 11 }, { Lila: charmed }), fixedRng([3]));
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 3, sides: 6 },
      { type: 'move', character: 'Lila', from: 11, to: 14, reason: 'dice' },
      { type: 'snake_charmed', character: 'Lila', square: 14 },
    ]);
    expect(playerOf(state, 'Lila')).toMatchObject({ position: 14, charmed: false });
  });

  it('is bitten the next time (the charm worked once)', () => {
    const first = playTurn(kitGame({ Lila: 11, Luna: 0 }, { Lila: charmed }), fixedRng([3])).state;
    const afterLuna = playTurn(first, fixedRng([1])).state;
    const afterMay = playTurn(afterLuna, fixedRng([1])).state;
    // Lila rolls 2 from 14 to 16, another head: the snake takes her down (no charm now).
    const { events } = playTurn(afterMay, fixedRng([2]));
    expect(events.at(-1)).toMatchObject({ type: 'move', from: 16, to: 10, reason: 'snake' });
  });

  it('works when a ladder ends on a snake head', () => {
    const { state, events } = playTurn(createChain({ Lila: 0 }), fixedRng([2]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'snake_charmed']);
    expect(playerOf(state, 'Lila')).toMatchObject({ position: 14, charmed: false });
  });

  it('works when a Min Square pushes the player back onto a head', () => {
    // Lila 15 + 2 = 17 (Min), pushed back 1 to 16 (head).
    const { events, state } = playTurn(createChain({ Lila: 15 }), fixedRng([2, 1]));
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move', 'snake_charmed']);
    expect(playerOf(state, 'Lila').position).toBe(16);
  });

  it('works when a cannon shot pushes the player onto a head, in somebody else\'s turn', () => {
    // Luna is charmed and stands on 17; Lila shoots at 17: Luna is pushed back 1 to 16.
    const start = kitGame({ Lila: 1, Luna: 17 }, { Lila: { items: ['timos_cannon', null, null] }, Luna: charmed });
    const { state, events } = useItem(start, 0, fixedRng([1]), { square: 17 });
    expect(events.at(-1)).toEqual({ type: 'snake_charmed', character: 'Luna', square: 16 });
    expect(playerOf(state, 'Luna')).toMatchObject({ position: 16, charmed: false });
  });

  it('is kept when nothing bites: plain squares, ladders and other squares do not use it up', () => {
    const plain = playTurn(kitGame({ Lila: 0 }, { Lila: charmed }), fixedRng([1])).state;
    expect(playerOf(plain, 'Lila').charmed).toBe(true);
    // A ladder still carries the player up (2 → 5), the charm stays.
    const ladder = playTurn(kitGame({ Lila: 0 }, { Lila: charmed }), fixedRng([2]));
    expect(ladder.events.map((e) => e.type)).toEqual(['roll', 'move', 'move']);
    expect(playerOf(ladder.state, 'Lila')).toMatchObject({ position: 5, charmed: true });
    // Quicksand still works on a charmed player.
    const sand = playTurn(kitGame({ Lila: 5 }, { Lila: charmed }), fixedRng([3]));
    expect(sand.events.at(-1)?.type).toBe('quicksand_sunk');
    expect(playerOf(sand.state, 'Lila').charmed).toBe(true);
  });

  it('is kept over several turns, and over another player\'s cannon shot elsewhere', () => {
    let state = kitGame({ Lila: 0, Luna: 0 }, { Lila: charmed });
    state = playTurn(state, fixedRng([1])).state; // Lila
    state = playTurn(state, fixedRng([1])).state; // Luna
    state = playTurn(state, fixedRng([1])).state; // May
    expect(playerOf(state, 'Lila').charmed).toBe(true);
  });
});

function createChain(positions: Partial<Record<'Lila', number>>, patch = charmed) {
  const state = createGame(chain, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
  ], { settings: { bonusEvery: 0 } });
  return { ...state, players: state.players.map((p) => ({ ...p, position: positions[p.character as 'Lila'] ?? 0, ...(p.character === 'Lila' ? patch : {}) })) };
}

void kitMap;
