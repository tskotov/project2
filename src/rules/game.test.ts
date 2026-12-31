import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, playTurn, ranking } from './game.js';
import { parseMap } from './map.js';
import { fixedRng, seededRng } from './rng.js';
import { CHARACTERS, type Character, type GameEvent, type GameState, type MapDef, type PlayerKind } from './types.js';

const starter = parseMap(readFileSync(new URL('../../maps/starter-42.yaml', import.meta.url), 'utf8'));

/** A small hand-made map. Not validated, so tests can build odd cases. */
function smallMap(parts: Partial<MapDef> = {}): MapDef {
  return {
    id: 'small',
    name: 'Small',
    squares: 20,
    layout: { type: 'zigzag', columns: 5 },
    ladders: [],
    snakes: [],
    special: [],
    items: [],
    ...parts,
  };
}

function twoPlayers(map: MapDef): GameState {
  return createGame(map, [
    { character: 'Lila', kind: 'human' },
    { character: 'Luna', kind: 'ai' },
  ]);
}

/** Same game, but with the players at the given positions. */
function at(state: GameState, ...positions: number[]): GameState {
  return { ...state, players: state.players.map((p, i) => ({ ...p, position: positions[i] ?? p.position })) };
}

function moves(events: readonly GameEvent[]): string[] {
  return events.flatMap((e) => (e.type === 'move' ? [`${e.from}→${e.to} (${e.reason})`] : []));
}

describe('createGame', () => {
  it('puts players in the fixed character order, whoever is human or AI', () => {
    const kinds: Record<string, PlayerKind> = { Jake: 'human', Lila: 'ai', Zoro: 'ai' };
    const state = createGame(
      starter,
      (['Zoro', 'Jake', 'Lila'] as Character[]).map((c) => ({ character: c, kind: kinds[c] as PlayerKind })),
    );
    expect(state.players.map((p) => p.character)).toEqual(['Lila', 'Jake', 'Zoro']);
    expect(state.players.every((p) => p.position === 0 && p.place === null)).toBe(true);
    expect(currentPlayer(state).character).toBe('Lila');
    expect(state.over).toBe(false);
  });

  it('needs 2 to 6 players with different characters', () => {
    expect(() => createGame(starter, [{ character: 'Lila', kind: 'human' }])).toThrow(/2 to 6/);
    expect(() =>
      createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Lila', kind: 'ai' },
      ]),
    ).toThrow(/more than once/);
  });
});

describe('movement', () => {
  it('moves the current player by the roll and passes the turn', () => {
    const { state, events } = playTurn(twoPlayers(starter), fixedRng([4]));
    expect(state.players[0]?.position).toBe(4);
    expect(state.players[1]?.position).toBe(0);
    expect(currentPlayer(state).character).toBe('Luna');
    expect(events).toEqual([
      { type: 'roll', character: 'Lila', value: 4, sides: 6 },
      { type: 'move', character: 'Lila', from: 0, to: 4, reason: 'dice' },
    ]);
  });

  it('alternates turns between players', () => {
    let state = twoPlayers(starter);
    state = playTurn(state, fixedRng([2])).state;
    state = playTurn(state, fixedRng([5])).state;
    expect(state.players.map((p) => p.position)).toEqual([2, 5]);
    expect(currentPlayer(state).character).toBe('Lila');
  });

  it('does not change the state it was given', () => {
    const before = twoPlayers(starter);
    playTurn(before, fixedRng([4]));
    expect(before.players[0]?.position).toBe(0);
    expect(before.current).toBe(0);
  });
});

describe('ladders and snakes', () => {
  it('climbs a ladder', () => {
    const { state, events } = playTurn(twoPlayers(starter), fixedRng([3]));
    expect(state.players[0]?.position).toBe(15);
    expect(moves(events)).toEqual(['0→3 (dice)', '3→15 (ladder)']);
  });

  it('slides down a snake', () => {
    const { state, events } = playTurn(at(twoPlayers(starter), 17), fixedRng([3]));
    expect(state.players[0]?.position).toBe(6);
    expect(moves(events)).toEqual(['17→20 (dice)', '20→6 (snake)']);
  });

  it('finishes when a ladder reaches the last square', () => {
    const map = smallMap({ ladders: [{ from: 5, to: 20 }] });
    const { state, events } = playTurn(twoPlayers(map), fixedRng([5]));
    expect(state.players[0]?.place).toBe(1);
    expect(events.some((e) => e.type === 'finish')).toBe(true);
  });
});

describe('Min Square', () => {
  const map = smallMap({ special: [{ square: 5, type: 'min' }] });

  it('moves the player back 1 to 3 squares', () => {
    for (const back of [1, 2, 3]) {
      const { state, events } = playTurn(twoPlayers(map), fixedRng([5, back]));
      expect(state.players[0]?.position).toBe(5 - back);
      expect(moves(events)).toEqual(['0→5 (dice)', `5→${5 - back} (min)`]);
    }
  });

  it('does not trigger when the player only passes over it', () => {
    const { state } = playTurn(at(twoPlayers(map), 3), fixedRng([4]));
    expect(state.players[0]?.position).toBe(7);
  });

  it('never moves below the start', () => {
    const near = smallMap({ special: [{ square: 2, type: 'min' }] });
    const { state } = playTurn(twoPlayers(near), fixedRng([2, 3]));
    expect(state.players[0]?.position).toBe(0);
  });
});

describe('13 Womp Womp', () => {
  it('sends the player to the start', () => {
    const { state, events } = playTurn(at(twoPlayers(starter), 10), fixedRng([3]));
    expect(state.players[0]?.position).toBe(0);
    expect(moves(events)).toEqual(['10→13 (dice)', '13→0 (womp_womp)']);
  });
});

describe('special squares outside the MVP', () => {
  it('have no effect yet', () => {
    const map = smallMap({ special: [{ square: 4, type: 'helper' }] });
    const { state } = playTurn(twoPlayers(map), fixedRng([4]));
    expect(state.players[0]?.position).toBe(4);
  });
});

describe('chain effects', () => {
  it('triggers the next special square when an effect lands on one', () => {
    const map = smallMap({
      special: [
        { square: 6, type: 'min' },
        { square: 4, type: 'womp_womp' },
      ],
    });
    const { state, events } = playTurn(twoPlayers(map), fixedRng([6, 2]));
    expect(state.players[0]?.position).toBe(0);
    expect(moves(events)).toEqual(['0→6 (dice)', '6→4 (min)', '4→0 (womp_womp)']);
  });

  it('chains a ladder into a special square', () => {
    const map = smallMap({
      ladders: [{ from: 2, to: 8 }],
      special: [{ square: 8, type: 'womp_womp' }],
    });
    const { state } = playTurn(twoPlayers(map), fixedRng([2]));
    expect(state.players[0]?.position).toBe(0);
  });

  it('stops after 10 effects, tells the players, and passes the turn', () => {
    // Min Squares on 3..13: from 13 the player steps back one square at a time.
    const special = Array.from({ length: 11 }, (_, i) => ({ square: 3 + i, type: 'min' as const }));
    const map = smallMap({ special });
    const start = at(twoPlayers(map), 12);

    const { state, events } = playTurn(start, fixedRng([1, ...Array(10).fill(1)]));

    expect(events.filter((e) => e.type === 'move' && e.reason === 'min')).toHaveLength(10);
    expect(events.at(-1)).toEqual({ type: 'chain_limit', character: 'Lila', position: 3 });
    expect(state.players[0]?.position).toBe(3);
    expect(currentPlayer(state).character).toBe('Luna');
  });

  it('does not report the limit when the 10th effect ends the chain', () => {
    // Min Squares on 4..13: ten effects, ending on square 3, which has no effect.
    const special = Array.from({ length: 10 }, (_, i) => ({ square: 4 + i, type: 'min' as const }));
    const map = smallMap({ special });
    const { events } = playTurn(at(twoPlayers(map), 12), fixedRng([1, ...Array(10).fill(1)]));
    expect(events.some((e) => e.type === 'chain_limit')).toBe(false);
  });
});

describe('finishing', () => {
  it('finishes with an exact roll', () => {
    const { state, events } = playTurn(at(twoPlayers(starter), 39), fixedRng([3]));
    expect(state.players[0]?.position).toBe(42);
    expect(events).toContainEqual({ type: 'finish', character: 'Lila', place: 1 });
  });

  it('finishes when the roll is bigger than needed', () => {
    const { state } = playTurn(at(twoPlayers(starter), 41), fixedRng([6]));
    expect(state.players[0]?.position).toBe(42);
    expect(state.players[0]?.place).toBe(1);
  });

  it('does not finish one square short', () => {
    const { state } = playTurn(at(twoPlayers(starter), 36), fixedRng([5]));
    expect(state.players[0]?.position).toBe(41);
    expect(state.players[0]?.place).toBeNull();
  });
});

describe('game end and ranking', () => {
  it('ends a 2-player game as soon as one player finishes', () => {
    const { state, events } = playTurn(at(twoPlayers(starter), 40, 10), fixedRng([6]));
    expect(state.over).toBe(true);
    expect(state.players.map((p) => p.place)).toEqual([1, 2]);
    expect(ranking(state)).toEqual(['Lila', 'Luna']);
    expect(events.at(-1)).toEqual({ type: 'game_over', ranking: ['Lila', 'Luna'] });
  });

  it('can be won by the second player', () => {
    const start = { ...at(twoPlayers(starter), 10, 40), current: 1 };
    const { state } = playTurn(start, fixedRng([6]));
    expect(ranking(state)).toEqual(['Luna', 'Lila']);
  });

  it('refuses to play once the game is over', () => {
    const { state } = playTurn(at(twoPlayers(starter), 40, 10), fixedRng([6]));
    expect(() => playTurn(state, fixedRng([1]))).toThrow(/over/);
  });

  describe('with 3 players', () => {
    const three = (): GameState =>
      createGame(starter, [
        { character: 'Lila', kind: 'human' },
        { character: 'Luna', kind: 'ai' },
        { character: 'May', kind: 'ai' },
      ]);

    it('keeps playing after the first finish, and skips finished players', () => {
      const first = playTurn(at(three(), 40, 10, 10), fixedRng([6]));
      expect(first.state.over).toBe(false);
      expect(first.state.players[0]?.place).toBe(1);
      expect(currentPlayer(first.state).character).toBe('Luna');

      const second = playTurn(first.state, fixedRng([1]));
      const third = playTurn(second.state, fixedRng([1]));
      // Lila has finished, so the turn goes straight back to Luna.
      expect(currentPlayer(third.state).character).toBe('Luna');
    });

    it('ends when two players have finished, and the last one takes 3rd place', () => {
      const first = playTurn(at(three(), 40, 40, 10), fixedRng([6]));
      const second = playTurn(first.state, fixedRng([6]));
      expect(second.state.over).toBe(true);
      expect(ranking(second.state)).toEqual(['Lila', 'Luna', 'May']);
      expect(second.state.players[2]?.place).toBe(3);
    });
  });
});

describe('whole game simulation', () => {
  it('always ends with a full ranking, for many random games', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let state = twoPlayers(starter);
      let turns = 0;
      while (!state.over) {
        state = playTurn(state, rng).state;
        turns += 1;
        expect(turns).toBeLessThan(5000);
      }
      expect(ranking(state)).toHaveLength(2);
      expect(state.players.every((p) => p.position >= 0 && p.position <= 42)).toBe(true);
    }
  }, 30_000);

  it('works with 3 to 6 players, humans and AI mixed', () => {
    const kinds: PlayerKind[] = ['human', 'ai', 'human', 'ai', 'human', 'human'];
    for (let count = 3; count <= 6; count++) {
      for (let seed = 1; seed <= 50; seed++) {
        const rng = seededRng(seed);
        let state = createGame(
          starter,
          CHARACTERS.slice(0, count).map((character, i) => ({ character, kind: kinds[i] as PlayerKind })),
        );
        let turns = 0;
        while (!state.over) {
          state = playTurn(state, rng).state;
          turns += 1;
          expect(turns).toBeLessThan(10_000);
        }
        expect(ranking(state)).toHaveLength(count);
        expect(state.players.map((p) => p.place).sort()).toEqual(
          Array.from({ length: count }, (_, i) => i + 1),
        );
      }
    }
  }, 30_000);
});
