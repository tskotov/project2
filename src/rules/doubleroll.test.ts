import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn, rollTwice } from './game.js';
import { ITEMS, canUseItem, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { ITEM_IDS, type GameState, type Stash } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

const DOUBLE: Stash = ['double_roll', null, null];
const noRng = fixedRng([]);

/** Lila (holding a Double Roll) and Luna, both at the start. */
function game(): GameState {
  const state = createGame(starter, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
  ]);
  return { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, items: DOUBLE } : p)) };
}

/** The state after Lila used the Double Roll. */
const used = (): GameState => useItem(game(), 0, noRng).state;

describe('the Double Roll item', () => {
  it('is a before-roll item without a target, and one of the items of the game', () => {
    expect(ITEMS.double_roll).toEqual({ id: 'double_roll', timing: 'before_roll', targeting: 'none' });
    expect(ITEM_IDS).toContain('double_roll');
  });

  it('uses the slot and the one item of the turn, and says that the player rolls twice', () => {
    const { state, events } = useItem(game(), 0, noRng);
    expect(events).toEqual([{ type: 'item_used', character: 'Lila', item: 'double_roll', slot: 0 }]);
    expect(state.players[0]?.items).toEqual([null, null, null]);
    expect(state.turn).toEqual({ itemUsed: true, diceSides: 6, doubleRoll: true, rolls: null });
    expect(canUseItem(state, 0)).toBe(false);
  });

  it('a normal turn has no Double Roll', () => {
    expect(game().turn).toEqual({ itemUsed: false, diceSides: 6, doubleRoll: false, rolls: null });
  });
});

describe('rolling twice', () => {
  it('rolls two dice and keeps both in the turn, without moving anybody', () => {
    const { state, events } = rollTwice(used(), fixedRng([2, 5]));
    expect(events).toEqual([{ type: 'double_roll', character: 'Lila', values: [2, 5], sides: 6 }]);
    expect(state.turn.rolls).toEqual([2, 5]);
    expect(state.players.map((p) => p.position)).toEqual([0, 0]);
    expect(state.current).toBe(0);
  });

  it('needs a Double Roll to have been used', () => {
    expect(() => rollTwice(game(), fixedRng([1, 1]))).toThrow(/has not been used/);
  });

  it('cannot be done twice in a turn', () => {
    const rolled = rollTwice(used(), fixedRng([2, 5])).state;
    expect(() => rollTwice(rolled, fixedRng([1, 1]))).toThrow(/already rolled/);
  });

  it('rolls dice of the right size', () => {
    expect(() => rollTwice(used(), fixedRng([7, 1]))).toThrow(/outside/);
  });
});

describe('choosing a roll', () => {
  const rolled = (): GameState => rollTwice(used(), fixedRng([2, 5])).state;

  it('plays the first roll when the player keeps it', () => {
    const { state, events } = playTurn(rolled(), noRng, 0);
    expect(events[0]).toEqual({ type: 'roll', character: 'Lila', value: 2, sides: 6, from: [2, 5] });
    expect(state.players[0]?.position).toBe(2);
  });

  it('plays the second roll when the player keeps it', () => {
    const { state, events } = playTurn(rolled(), noRng, 1);
    expect(events[0]).toEqual({ type: 'roll', character: 'Lila', value: 5, sides: 6, from: [2, 5] });
    expect(state.players[0]?.position).toBe(5);
  });

  it('does not roll anything more: the chosen roll is the roll', () => {
    // An rng with no values would throw if the turn asked it for a die.
    expect(() => playTurn(rolled(), noRng, 1)).not.toThrow();
  });

  it('keeps the higher roll when nobody chose', () => {
    expect(playTurn(rolled(), noRng).state.players[0]?.position).toBe(5);
    const other = rollTwice(used(), fixedRng([6, 3])).state;
    expect(playTurn(other, noRng).state.players[0]?.position).toBe(6);
  });

  it('keeps the first when both rolls are the same', () => {
    const same = rollTwice(used(), fixedRng([4, 4])).state;
    expect(playTurn(same, noRng).state.players[0]?.position).toBe(4);
  });

  it('rejects a roll that is not there', () => {
    expect(() => playTurn(rolled(), noRng, 2)).toThrow(/no roll number 3/);
    expect(() => playTurn(rolled(), noRng, -1)).toThrow(/no roll number 0/);
  });

  it('rejects choosing when there was no Double Roll', () => {
    expect(() => playTurn(game(), fixedRng([3]), 0)).toThrow(/no Double Roll/);
    expect(() => playTurn(used(), fixedRng([3, 4]), 0)).toThrow(/no Double Roll/);
  });

  it('the chosen roll moves the player like any other roll: ladders, snakes and the finish still work', () => {
    // 2 → the ladder from 3? no: roll 3 climbs the ladder 3 → 15.
    const ladder = rollTwice(used(), fixedRng([3, 1])).state;
    const { events } = playTurn(ladder, noRng, 0);
    expect(events.map((e) => e.type)).toEqual(['roll', 'move', 'move']);
    expect(events.at(-1)).toMatchObject({ type: 'move', from: 3, to: 15, reason: 'ladder' });
  });

  it('is gone for the next turn: the next player rolls one die as usual', () => {
    const { state } = playTurn(rolled(), noRng, 0);
    expect(state.current).toBe(1);
    expect(state.turn).toEqual({ itemUsed: false, diceSides: 6, doubleRoll: false, rolls: null });
    const luna = playTurn(state, fixedRng([4]));
    expect(luna.events[0]).toEqual({ type: 'roll', character: 'Luna', value: 4, sides: 6 });
  });
});

describe('a Double Roll nobody rolled (the computer, or a caller that skips rollTwice)', () => {
  it('rolls twice and keeps the higher roll', () => {
    const { state, events } = playTurn(used(), fixedRng([2, 6]));
    expect(events.slice(0, 2)).toEqual([
      { type: 'double_roll', character: 'Lila', values: [2, 6], sides: 6 },
      { type: 'roll', character: 'Lila', value: 6, sides: 6, from: [2, 6] },
    ]);
    expect(state.players[0]?.position).toBe(6);
  });
});

describe('simulation with Double Rolls', () => {
  it('games where players roll twice and choose at random always end with a full ranking', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let state = createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'human' },
      ]);
      state = { ...state, players: state.players.map((p) => ({ ...p, items: ['double_roll', 'double_roll', 'double_roll'] })) };
      let turns = 0;
      while (!state.over) {
        let keep: number | undefined;
        if (canUseItem(state, 0) && rng.int(0, 1) === 1) {
          state = useItem(state, 0, rng).state;
          state = rollTwice(state, rng).state;
          keep = rng.int(0, 1);
        }
        state = playTurn(state, rng, keep).state;
        expect(++turns).toBeLessThan(5000);
      }
      expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3]);
    }
  }, 30_000);
});
