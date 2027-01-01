import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, playTurn } from './game.js';
import { canUseItem, giveItem, nextFreeSlot, stashOf, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { STASH_SIZE, type GameState, type ItemId, type Stash } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

/** Both players start with one Lucky Eight (chosen before the game). */
const twoPlayers = (): GameState =>
  createGame(
    starter,
    [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ],
    { startItems: { Lila: ['lucky_eight'], Luna: ['lucky_eight'] } },
  );

/** Same game, but Lila holds exactly this stash. */
function withStash(state: GameState, items: Stash, who = 0): GameState {
  return { ...state, players: state.players.map((p, i) => (i === who ? { ...p, items } : p)) };
}

const A: ItemId = 'lucky_eight';
/** Lucky Eight needs no randomness. */
const noRng = fixedRng([]);

describe('starting stash', () => {
  it('is empty: nobody gets a free item, players choose their own before the game', () => {
    const state = createGame(starter, [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ]);
    for (const player of state.players) {
      expect(player.items).toEqual([null, null, null]);
      expect(player.items).toHaveLength(STASH_SIZE);
    }
  });

  it('holds the chosen items in the first slots', () => {
    const state = twoPlayers();
    for (const player of state.players) expect(player.items).toEqual(['lucky_eight', null, null]);
  });

  it('is not shared between players', () => {
    const state = twoPlayers();
    expect(state.players[0]?.items).not.toBe(state.players[1]?.items);
    expect(stashOf()).not.toBe(stashOf());
  });
});

describe('using an item', () => {
  it('Lucky Eight: the roll this turn is a D8', () => {
    const { state, events } = useItem(twoPlayers(), 0, noRng);
    expect(events).toEqual([{ type: 'item_used', character: 'Lila', item: 'lucky_eight', slot: 0 }]);
    expect(state.turn).toEqual({ itemUsed: true, diceSides: 8, doubleRoll: false, rolls: null });

    const turn = playTurn(state, fixedRng([8]));
    expect(turn.events[0]).toEqual({ type: 'roll', character: 'Lila', value: 8, sides: 8 });
    expect(turn.state.players[0]?.position).toBe(8);
  });

  it('without an item the die is still a D6', () => {
    expect(() => playTurn(twoPlayers(), fixedRng([7]))).toThrow(/outside/);
    const turn = playTurn(twoPlayers(), fixedRng([6]));
    expect(turn.events[0]).toMatchObject({ type: 'roll', sides: 6 });
  });

  it('frees the slot and leaves the other items where they are', () => {
    const state = withStash(twoPlayers(), [A, A, A]);
    const used = useItem(state, 1, noRng).state;
    expect(used.players[0]?.items).toEqual([A, null, A]);
    expect(used.players[1]?.items).toEqual(['lucky_eight', null, null]);
  });

  it('allows only one item per turn', () => {
    const state = withStash(twoPlayers(), [A, A, null]);
    const used = useItem(state, 0, noRng).state;
    expect(canUseItem(used, 1)).toBe(false);
    expect(() => useItem(used, 1, noRng)).toThrow(/one item can be used per turn/);
  });

  it('cannot use an empty or missing slot', () => {
    const state = twoPlayers();
    expect(canUseItem(state, 1)).toBe(false);
    expect(canUseItem(state, 7)).toBe(false);
    expect(() => useItem(state, 1, noRng)).toThrow(/no item in slot 2/);
    expect(() => useItem(state, 7, noRng)).toThrow(/no item/);
  });

  it('uses the current player\'s items, not another player\'s', () => {
    const state = withStash(twoPlayers(), [null, null, null], 0);
    expect(canUseItem(state, 0)).toBe(false); // Lila is up and has nothing; Luna has an item
  });

  it('the effect lasts one turn only: the next player rolls a D6 and can use an item again', () => {
    const used = useItem(twoPlayers(), 0, noRng).state;
    const after = playTurn(used, fixedRng([8])).state;
    expect(currentPlayer(after).character).toBe('Luna');
    expect(after.turn).toEqual({ itemUsed: false, diceSides: 6, doubleRoll: false, rolls: null });
    expect(canUseItem(after, 0)).toBe(true);
    expect(() => playTurn(after, fixedRng([8]))).toThrow(/outside/);
  });

  it('a D8 roll reaching the last square finishes the game as usual', () => {
    const near = { ...twoPlayers(), players: twoPlayers().players.map((p, i) => (i === 0 ? { ...p, position: 38 } : p)) };
    const { state } = playTurn(useItem(near, 0, noRng).state, fixedRng([8]));
    expect(state.players[0]?.place).toBe(1);
    expect(state.over).toBe(true);
  });

  it('refuses when the game is over', () => {
    expect(() => useItem({ ...twoPlayers(), over: true }, 0, noRng)).toThrow(/over/);
  });
});

describe('picking up items', () => {
  it('goes to the next free slot', () => {
    const state = withStash(twoPlayers(), [A, null, null]);
    const { state: next, events } = giveItem(state, 'Lila', A);
    expect(next.players[0]?.items).toEqual([A, A, null]);
    expect(events).toEqual([{ type: 'item_picked', character: 'Lila', item: A, slot: 1 }]);
  });

  it('fills a gap left by a used item, not the end of the stash', () => {
    const state = withStash(twoPlayers(), [A, null, A]);
    expect(nextFreeSlot(state.players[0]?.items ?? [])).toBe(1);
    expect(giveItem(state, 'Lila', A).state.players[0]?.items).toEqual([A, A, A]);
  });

  it('works for any player, and a player starting with nothing gets slot 1', () => {
    const state = withStash(twoPlayers(), [null, null, null], 1);
    const { state: next, events } = giveItem(state, 'Luna', A);
    expect(next.players[1]?.items).toEqual([A, null, null]);
    expect(events[0]).toMatchObject({ slot: 0 });
  });

  describe('with a full stash', () => {
    const full = (): GameState => withStash(twoPlayers(), [A, A, A]);

    it('drops the new item by default', () => {
      const before = full();
      const { state, events } = giveItem(before, 'Lila', A);
      expect(state).toBe(before);
      expect(state.players[0]?.items).toEqual([A, A, A]);
      expect(events).toEqual([{ type: 'item_dropped', character: 'Lila', item: A }]);
    });

    it('can replace an item the player holds', () => {
      const { state, events } = giveItem(full(), 'Lila', A, { replace: 1 });
      expect(state.players[0]?.items).toEqual([A, A, A]);
      expect(events).toEqual([{ type: 'item_replaced', character: 'Lila', item: A, slot: 1, dropped: A }]);
    });

    it('cannot replace an empty or missing slot', () => {
      expect(() => giveItem(full(), 'Lila', A, { replace: 5 })).toThrow(/no item in slot 6/);
    });
  });

  it('rejects a character that is not playing', () => {
    expect(() => giveItem(twoPlayers(), 'Zoro', A)).toThrow(/not playing/);
  });
});

describe('simulation with items', () => {
  it('games with a mix of D6 and D8 turns always end with a full ranking', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let state = createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'human' },
      ]);
      let turns = 0;
      while (!state.over) {
        if (canUseItem(state, 0) && rng.int(0, 1) === 1) state = useItem(state, 0, noRng).state;
        state = playTurn(state, rng).state;
        expect(++turns).toBeLessThan(5000);
      }
      expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3]);
    }
  }, 30_000);
});
