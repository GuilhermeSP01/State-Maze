import { createGameState, planMove } from '@state-maze/game-core';
import type { MultiScreenStage, Position, ScreenDefinition, SingleScreenStage } from '@state-maze/stages';
import { describe, expect, it, vi } from 'vitest';
import { solveStage } from './solver';

const limits = { maxStates: 100, maxMilliseconds: 5_000, maxSolutions: 8 };

function stage(
  map: SingleScreenStage['map'],
  playerStart: Position = { row: 0, column: 0 },
): SingleScreenStage {
  return {
    schemaVersion: 2,
    id: 'b3ebb2de-b5d9-4915-ac03-c8d09b1afa85',
    worldId: 'dddff172-232d-4459-a1c8-3aa6d31d3c72',
    number: 1,
    map,
    playerStart,
  };
}

function multiStage(screens: readonly ScreenDefinition[]): MultiScreenStage {
  return {
    schemaVersion: 3,
    id: 'b3ebb2de-b5d9-4915-ac03-c8d09b1afa85',
    worldId: 'dddff172-232d-4459-a1c8-3aa6d31d3c72',
    number: 1,
    screens,
    playerStart: { screenId: 'A', row: 0, column: 0 },
  };
}

describe('solveStage', () => {
  it('counts a slide across multiple cells as one move and reports progress', () => {
    const progress = vi.fn();
    expect(solveStage(stage([[1, 0, 0]]), limits, progress)).toEqual({
      status: 'solved', solutions: [['right']], alternatives: 'exhausted',
    });
    expect(progress).toHaveBeenCalledWith({ explored: 0, discovered: 1, depth: 0, solutions: null });
  });

  it('tracks the changing map and wins only after a valid slide, even when the initial map is lit', () => {
    const level = stage([[1, 1]]);
    const initial = createGameState(level);
    expect(initial.completed).toBe(false);

    const result = solveStage(level, limits);
    expect(result).toEqual({ status: 'solved', solutions: [['right', 'left', 'right', 'left']], alternatives: 'exhausted' });
    if (result.status !== 'solved') throw new Error('Expected a solution');

    let state = initial;
    const moves = result.solutions[0];
    moves.forEach((direction, index) => {
      const next = planMove(state, direction);
      expect(next.path.length).toBeGreaterThan(0);
      expect(next.state.completed).toBe(index === moves.length - 1);
      state = next.state;
    });
    expect(state.map).toEqual(initial.map);
    expect(state.player).toEqual(initial.player);
  });

  it('explores all reachable states before reporting an unsolvable stage', () => {
    const level = stage([[1, 0, 2, 0]]);
    expect(solveStage(level, limits)).toEqual({ status: 'unsolvable' });
    expect(solveStage(level, { ...limits, maxStates: 1 })).toEqual({
      status: 'inconclusive', reason: 'states',
    });
    expect(solveStage(level, { ...limits, maxMilliseconds: 0 })).toEqual({
      status: 'inconclusive', reason: 'time',
    });
  });

  it('keeps equal maps with different player positions distinct to find the shortest solution', () => {
    const level = stage([[0, 0, 2], [0, 0, 0]]);
    const result = solveStage(level, limits);
    expect(result.status).toBe('solved');
    if (result.status !== 'solved') throw new Error('Expected a solution');
    expect(result.solutions[0]).toEqual(['right', 'left', 'down', 'right']);
  });

  it('can prove a win at the current depth even if the state limit prunes the next layer', () => {
    const level = stage([[1, 1, 0]], { row: 0, column: 1 });
    expect(solveStage(level, { ...limits, maxStates: 1 })).toEqual({
      status: 'solved', solutions: [['right']], alternatives: 'states',
    });
  });

  it('keeps distinct minimum sequences even when they merge into the same game state', () => {
    const result = solveStage(stage([[0, 0], [0, 0]]), { ...limits, maxSolutions: 4 });
    expect(result).toEqual({
      status: 'solved',
      alternatives: 'cap',
      solutions: [
        ['down', 'up', 'right', 'down'],
        ['down', 'right', 'up', 'left'],
        ['right', 'down', 'left', 'up'],
        ['right', 'left', 'down', 'right'],
      ],
    });
  });

  it('finds longer alternatives to a single minimum and replays them without repeated states', () => {
    const level = stage([[0, 0], [1, 1]]);
    const result = solveStage(level, limits);
    expect(result.status).toBe('solved');
    if (result.status !== 'solved') throw new Error('Expected solutions');
    expect(result.solutions[0]).toEqual(['right', 'left']);
    expect(result.solutions[1]).toEqual(['down', 'up', 'down', 'right', 'up', 'down']);
    expect(new Set(result.solutions.map((moves) => moves.join(','))).size).toBe(result.solutions.length);

    for (const moves of result.solutions) {
      let state = createGameState(level);
      const visited = new Set([JSON.stringify(state)]);
      moves.forEach((direction, index) => {
        const next = planMove(state, direction);
        expect(next.path.length).toBeGreaterThan(0);
        expect(next.state.completed).toBe(index === moves.length - 1);
        const key = JSON.stringify(next.state);
        expect(visited.has(key)).toBe(false);
        visited.add(key);
        state = next.state;
      });
    }
  });

  it('keeps the proven minimum when the alternatives run out of time', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    try {
      const result = solveStage(stage([[0, 0], [1, 1]]), limits, ({ solutions }) => {
        if (solutions) clock.mockReturnValue(limits.maxMilliseconds);
      });
      expect(result).toEqual({
        status: 'solved',
        solutions: [['right', 'left']],
        alternatives: 'time',
      });
    } finally {
      clock.mockRestore();
    }
  });

  it('does not report a win when all directions from a lit initial board are blocked', () => {
    expect(solveStage(stage([[1]]), limits)).toEqual({ status: 'unsolvable' });
  });
});

it('distinguishes visits to the same board and position with different open doors', () => {
  const definition = stage([
    [2, { kind: 'switch', group: 'A' }, 2, 2],
    [2, { kind: 'neutral' }, { kind: 'door', group: 'A' }, 0],
  ], { row: 1, column: 1 });
  expect(solveStage(definition, limits)).toEqual({
    status: 'solved', solutions: [['up', 'down', 'right']], alternatives: 'exhausted',
  });
});

describe('multi-screen solving', () => {
  const neutral = { kind: 'neutral' } as const;
  const leave = { kind: 'exit', direction: 'right', target: { screenId: 'B', row: 0, column: 0 } } as const;

  it('distinguishes identical positions and floor states on different screens', () => {
    const level = multiStage([
      { id: 'A', map: [[neutral, leave]] },
      { id: 'B', map: [[neutral, 0]] },
    ]);
    expect(solveStage(level, limits)).toEqual({
      status: 'solved', solutions: [['right', 'right']], alternatives: 'exhausted',
    });
  });

  it('distinguishes states whose floors changed only on an inactive screen', () => {
    const level = multiStage([
      { id: 'A', map: [[neutral, leave], [0, 2]] },
      {
        id: 'B',
        map: [[neutral], [0], [{ kind: 'exit', direction: 'down', target: { screenId: 'A', row: 0, column: 0 } }]],
      },
    ]);
    const result = solveStage(level, limits);
    expect(result.status).toBe('solved');
    if (result.status !== 'solved') throw new Error('Expected a solution');
    expect(result.solutions[0]).toEqual(['right', 'down', 'down']);
  });
});
