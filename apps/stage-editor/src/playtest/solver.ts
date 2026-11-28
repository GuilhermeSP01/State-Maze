import { createGameState, planMove, type Direction, type GameState } from '@state-maze/game-core';
import type { StageDefinition } from '@state-maze/stages';

export const directions = ['up', 'down', 'left', 'right'] as const satisfies readonly Direction[];

export type SearchLimits = { maxStates: number; maxMilliseconds: number };
export type SearchProgress = { explored: number; discovered: number; depth: number };
export type SearchResult =
  | { status: 'solved'; moves: Direction[] }
  | { status: 'unsolvable' }
  | { status: 'inconclusive'; reason: 'states' | 'time' };

export type SolverMessage =
  | { type: 'progress'; progress: SearchProgress }
  | { type: 'result'; result: SearchResult };

type Node = {
  state: GameState;
  depth: number;
  parent: number;
  move?: Direction;
};

function stateKey({ player, map }: GameState): string {
  return `${player.row},${player.column}:${map.map((row) => row.join('')).join('/')}`;
}

function solution(nodes: readonly Node[], index: number, lastMove: Direction): Direction[] {
  const moves = [lastMove];
  let node = nodes[index];
  while (node.move !== undefined) {
    moves.push(node.move);
    node = nodes[node.parent];
  }
  return moves.reverse();
}

export function solveStage(
  stage: StageDefinition,
  limits: SearchLimits,
  onProgress?: (progress: SearchProgress) => void,
): SearchResult {
  const deadline = performance.now() + limits.maxMilliseconds;
  const initial = createGameState(stage);
  const nodes: Node[] = [{ state: initial, depth: 0, parent: -1 }];
  const visited = new Set([stateKey(initial)]);
  let stateLimitReached = false;

  for (let index = 0; index < nodes.length; index++) {
    const { state, depth } = nodes[index];
    if (index % 256 === 0) {
      onProgress?.({ explored: index, discovered: nodes.length, depth });
    }

    for (const direction of directions) {
      if (performance.now() >= deadline) return { status: 'inconclusive', reason: 'time' };
      const next = planMove(state, direction);
      if (next.path.length === 0) continue;
      // Test victory before deduplication, including returns to the initial board.
      if (next.state.completed) {
        return { status: 'solved', moves: solution(nodes, index, direction) };
      }
      const key = stateKey(next.state);
      if (visited.has(key)) continue;
      if (nodes.length >= limits.maxStates) {
        stateLimitReached = true;
        continue;
      }
      visited.add(key);
      nodes.push({ state: next.state, depth: depth + 1, parent: index, move: direction });
    }

    // Finish the current layer so wins at this depth can still be proven optimal.
    if (stateLimitReached && nodes[index + 1]?.depth !== depth) {
      return { status: 'inconclusive', reason: 'states' };
    }
  }

  return { status: 'unsolvable' };
}
