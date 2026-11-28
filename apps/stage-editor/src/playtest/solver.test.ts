import { createGameState, planMove } from '@state-maze/game-core';
import type { Position, StageDefinition } from '@state-maze/stages';
import { describe, expect, it, vi } from 'vitest';
import { solveStage } from './solver';

const limits = { maxStates: 100, maxMilliseconds: 5_000 };

function stage(
  map: StageDefinition['map'],
  playerStart: Position = { row: 0, column: 0 },
): StageDefinition {
  return {
    schemaVersion: 2,
    id: 'b3ebb2de-b5d9-4915-ac03-c8d09b1afa85',
    worldId: 'dddff172-232d-4459-a1c8-3aa6d31d3c72',
    number: 1,
    map,
    playerStart,
  };
}

describe('solveStage', () => {
  it('counts a slide across multiple cells as one move and reports progress', () => {
    const progress = vi.fn();
    expect(solveStage(stage([[1, 0, 0]]), limits, progress)).toEqual({
      status: 'solved', moves: ['right'],
    });
    expect(progress).toHaveBeenCalledWith({ explored: 0, discovered: 1, depth: 0 });
  });

  it('tracks the changing map and wins only after a valid slide, even when the initial map is lit', () => {
    const level = stage([[1, 1]]);
    const initial = createGameState(level);
    expect(initial.completed).toBe(false);

    const result = solveStage(level, limits);
    expect(result).toEqual({ status: 'solved', moves: ['right', 'left', 'right', 'left'] });
    if (result.status !== 'solved') throw new Error('Expected a solution');

    let state = initial;
    result.moves.forEach((direction, index) => {
      const next = planMove(state, direction);
      expect(next.path.length).toBeGreaterThan(0);
      expect(next.state.completed).toBe(index === result.moves.length - 1);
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
    expect(solveStage(level, limits)).toEqual({
      status: 'solved', moves: ['right', 'left', 'down', 'right'],
    });
  });

  it('can prove a win at the current depth even if the state limit prunes the next layer', () => {
    const level = stage([[1, 1, 0]], { row: 0, column: 1 });
    expect(solveStage(level, { ...limits, maxStates: 1 })).toEqual({
      status: 'solved', moves: ['right'],
    });
  });

  it('does not report a win when all directions from a lit initial board are blocked', () => {
    expect(solveStage(stage([[1]]), limits)).toEqual({ status: 'unsolvable' });
  });
});
