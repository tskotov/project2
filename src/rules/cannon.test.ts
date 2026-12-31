import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, playTurn } from './game.js';
import { ITEMS, canUseItem, cannonTargets, useItem } from './items.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import type { Character, GameState, MapDef, Stash } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

const CANNON: Stash = ['timos_cannon', null, null];

/** Lila, Luna and May, each at the given square. Lila (the current player) holds a cannon. */
function game(positions: Partial<Record<Character, number>>, map: MapDef = starter): GameState {
  const state = createGame(map, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
    { character: 'May', kind: 'human' },
  ]);
  return {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      position: positions[p.character] ?? 0,
      items: p.character === 'Lila' ? CANNON : p.items,
    })),
  };
}

const where = (state: GameState): Record<string, number> =>
  Object.fromEntries(state.players.map((p) => [p.character, p.position]));

describe("Timo's Cannon: choosing a target", () => {
  it('is a before-roll item that needs a square', () => {
    expect(ITEMS.timos_cannon).toEqual({ id: 'timos_cannon', timing: 'before_roll', targeting: 'occupied_square' });
  });

  it('lists the squares with a player on them, without the start', () => {
    expect(cannonTargets(game({}))).toEqual([]);
    expect(cannonTargets(game({ Lila: 10, Luna: 10, May: 4 }))).toEqual([4, 10]);
    expect(cannonTargets(game({ Lila: 7, Luna: 0 }))).toEqual([7]);
  });

  it('cannot be used while nobody is on a square', () => {
    expect(canUseItem(game({}), 0)).toBe(false);
    expect(() => useItem(game({}), 0, fixedRng([1]), { square: 1 })).toThrow(/at least one player/);
    expect(canUseItem(game({ Luna: 5 }), 0)).toBe(true);
  });

  it('does not list finished players', () => {
    const state = game({ Lila: 5, Luna: 42, May: 42 });
    const finished = { ...state, players: state.players.map((p) => (p.position === 42 ? { ...p, place: 1 } : p)) };
    expect(cannonTargets(finished)).toEqual([5]);
  });

  it('rejects the start, an empty square, and a missing target', () => {
    const state = game({ Lila: 5, Luna: 9 });
    const message = /at least one player/;
    expect(() => useItem(state, 0, fixedRng([1]), { square: 0 })).toThrow(message);
    expect(() => useItem(state, 0, fixedRng([1]), { square: 6 })).toThrow(message);
    expect(() => useItem(state, 0, fixedRng([1]), { square: 99 })).toThrow(message);
    expect(() => useItem(state, 0, fixedRng([1]))).toThrow(message);
  });

  it('does not change the game when the target is rejected', () => {
    const state = game({ Lila: 5 });
    expect(() => useItem(state, 0, fixedRng([1]), { square: 6 })).toThrow();
    expect(state.players[0]?.items).toEqual(CANNON);
    expect(state.turn.itemUsed).toBe(false);
  });
});

describe("Timo's Cannon: the shot", () => {
  it('pushes everybody on the square back, and nobody else', () => {
    const { state, events } = useItem(game({ Lila: 10, Luna: 10, May: 12 }), 0, fixedRng([2]), { square: 10 });
    expect(where(state)).toEqual({ Lila: 8, Luna: 8, May: 12 });
    expect(events).toEqual([
      { type: 'item_used', character: 'Lila', item: 'timos_cannon', slot: 0 },
      { type: 'cannon_fired', character: 'Lila', square: 10, steps: 2, blocked: [] },
      { type: 'move', character: 'Lila', from: 10, to: 8, reason: 'cannon' },
      { type: 'move', character: 'Luna', from: 10, to: 8, reason: 'cannon' },
    ]);
  });

  it('can hit just another player', () => {
    const { state } = useItem(game({ Lila: 10, Luna: 14 }), 0, fixedRng([3]), { square: 14 });
    expect(where(state)).toEqual({ Lila: 10, Luna: 11, May: 0 });
  });

  it('can hit its own square, with nobody else on it', () => {
    const { state } = useItem(game({ Lila: 11 }), 0, fixedRng([1]), { square: 11 });
    expect(where(state)).toEqual({ Lila: 10, Luna: 0, May: 0 });
  });

  it('pushes back 1, 2 or 3 squares (the rng decides)', () => {
    for (const steps of [1, 2, 3]) {
      const { state } = useItem(game({ Lila: 25 }), 0, fixedRng([steps]), { square: 25 });
      expect(state.players[0]?.position).toBe(25 - steps);
    }
    expect(() => useItem(game({ Lila: 25 }), 0, fixedRng([4]), { square: 25 })).toThrow();
  });

  it('never pushes a player below the start', () => {
    const { state, events } = useItem(game({ Lila: 2, Luna: 1 }), 0, fixedRng([3]), { square: 2 });
    expect(where(state)).toEqual({ Lila: 0, Luna: 1, May: 0 });
    expect(events.at(-1)).toEqual({ type: 'move', character: 'Lila', from: 2, to: 0, reason: 'cannon' });
  });

  it('frees the slot, uses up the one item of the turn, and keeps the turn', () => {
    const { state } = useItem(game({ Lila: 11 }), 0, fixedRng([1]), { square: 11 });
    expect(state.players[0]?.items).toEqual([null, null, null]);
    expect(state.turn).toEqual({ itemUsed: true, diceSides: 6, doubleRoll: false, rolls: null });
    expect(state.current).toBe(0);
    expect(canUseItem(state, 0)).toBe(false);

    // The player still rolls, from their new square.
    const turn = playTurn(state, fixedRng([4]));
    expect(turn.events[0]).toMatchObject({ type: 'roll', character: 'Lila', value: 4 });
    expect(turn.state.players[0]?.position).toBe(14);
  });

  it('uses the injected rng only once for a clean hit', () => {
    const rng = fixedRng([2]);
    useItem(game({ Lila: 10, Luna: 10 }), 0, rng, { square: 10 });
    expect(() => rng.int(1, 3)).toThrow(); // nothing left: the shot used exactly one value
  });
});

describe("Timo's Cannon: where players land", () => {
  const shot = (positions: Partial<Record<Character, number>>, square: number, rolls: number[]) =>
    useItem(game(positions), 0, fixedRng(rolls), { square });

  it('climbs a ladder', () => {
    // The ladder starts on 3 (to 15).
    const { state, events } = shot({ Luna: 5, Lila: 30 }, 5, [2]);
    expect(state.players[1]?.position).toBe(15);
    expect(events.slice(2)).toEqual([
      { type: 'move', character: 'Luna', from: 5, to: 3, reason: 'cannon' },
      { type: 'move', character: 'Luna', from: 3, to: 15, reason: 'ladder' },
    ]);
  });

  it('is bitten by a snake', () => {
    // The snake head is on 20 (to 6).
    const { state } = shot({ Luna: 22 }, 22, [2]);
    expect(state.players[1]?.position).toBe(6);
  });

  it('goes back to the start on 13 Womp Womp', () => {
    const { state, events } = shot({ Luna: 15 }, 15, [2]);
    expect(state.players[1]?.position).toBe(0);
    expect(events.at(-1)).toEqual({ type: 'move', character: 'Luna', from: 13, to: 0, reason: 'womp_womp' });
  });

  it('Min Square pushes back again, using the rng after the shot', () => {
    // 20 - 2 = 18 is a Min Square; it rolls a 3 → 15.
    const { state } = shot({ Luna: 20 }, 20, [2, 3]);
    expect(state.players[1]?.position).toBe(15);
  });

  it('lets every player hit land on their own, in turn order', () => {
    // Lila and Luna on 5: both climb the ladder from 3.
    const { events } = shot({ Lila: 5, Luna: 5 }, 5, [2]);
    expect(events.filter((e) => e.type === 'move').map((e) => `${(e as { character: string }).character}:${(e as { to: number }).to}`)).toEqual([
      'Lila:3',
      'Lila:15',
      'Luna:3',
      'Luna:15',
    ]);
  });
});

describe("Timo's Cannon: finishing and the end of the game", () => {
  const ladderMap: MapDef = {
    id: 'finish',
    name: 'Finish',
    squares: 20,
    layout: { type: 'zigzag', columns: 5 },
    ladders: [{ from: 8, to: 19 }, { from: 9, to: 20 }],
    snakes: [],
    special: [],
    items: [],
  };

  it('a player pushed onto a ladder to the last square finishes', () => {
    const { state, events } = useItem(game({ Luna: 10, Lila: 4 }, ladderMap), 0, fixedRng([1]), { square: 10 });
    expect(state.players[1]).toMatchObject({ position: 20, place: 1 });
    expect(events.map((e) => e.type)).toEqual(['item_used', 'cannon_fired', 'move', 'move', 'finish']);
    expect(events.at(-1)).toEqual({ type: 'finish', character: 'Luna', place: 1 });
    expect(state.over).toBe(false);
    expect(state.current).toBe(0);
  });

  it('the shooter can finish themselves: the turn passes to the next player', () => {
    const { state, events } = useItem(game({ Lila: 10, Luna: 3 }, ladderMap), 0, fixedRng([1]), { square: 10 });
    expect(events.at(-1)).toEqual({ type: 'finish', character: 'Lila', place: 1 });
    expect(state.over).toBe(false);
    expect(state.current).toBe(1);
    expect(state.turn).toEqual({ itemUsed: false, diceSides: 6, doubleRoll: false, rolls: null });
  });

  it('ends the game when only one player is left, and ranks them last', () => {
    const state = createGame(ladderMap, [
      { character: 'Lila', kind: 'human' },
      { character: 'Luna', kind: 'ai' },
    ]);
    const ready: GameState = {
      ...state,
      players: state.players.map((p) => ({ ...p, position: 10, items: p.character === 'Lila' ? CANNON : p.items })),
    };
    const { state: after, events } = useItem(ready, 0, fixedRng([1]), { square: 10 });
    expect(after.over).toBe(true);
    expect(after.players.map((p) => p.place)).toEqual([1, 2]);
    expect(events.at(-1)).toEqual({ type: 'game_over', ranking: ['Lila', 'Luna'] });
    expect(() => playTurn(after, fixedRng([1]))).toThrow(/over/);
  });
});

describe("Timo's Cannon: simulation", () => {
  it('games where players shoot at random squares always end with a full ranking', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let state = createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'human' },
        { character: 'Jake', kind: 'ai' },
      ]);
      state = { ...state, players: state.players.map((p) => ({ ...p, items: ['timos_cannon', 'timos_cannon', null] })) };
      let turns = 0;
      while (!state.over) {
        const targets = cannonTargets(state);
        if (canUseItem(state, 0) && targets.length > 0 && rng.int(0, 1) === 1) {
          const square = targets[rng.int(0, targets.length - 1)];
          state = useItem(state, 0, rng, { square }).state;
          for (const p of state.players) {
            expect(p.position).toBeGreaterThanOrEqual(0);
            expect(p.position).toBeLessThanOrEqual(starter.squares);
          }
          if (state.over) break;
        }
        state = playTurn(state, rng).state;
        expect(++turns).toBeLessThan(5000);
      }
      expect(state.players.map((p) => p.place).sort()).toEqual([1, 2, 3, 4]);
    }
  }, 30_000);
});
