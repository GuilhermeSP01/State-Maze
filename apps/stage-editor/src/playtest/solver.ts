import { createGameState, floorState, planMove, type Direction, type GameState } from '@state-maze/game-core';
import type { StageDefinition } from '@state-maze/stages';

export const directions = ['up', 'down', 'left', 'right'] as const satisfies readonly Direction[];

export type SearchLimits = { maxStates: number; maxMilliseconds: number; maxSolutions: number };
type BudgetLimit = 'states' | 'time';
type Solutions = readonly [readonly Direction[], ...ReadonlyArray<readonly Direction[]>];
export type SearchProgress = {
  explored: number;
  discovered: number;
  depth: number;
  solutions: Solutions | null;
};
export type SearchResult =
  | { status: 'solved'; solutions: Solutions; alternatives: 'exhausted' | BudgetLimit | 'cap' | 'cancelled' }
  | { status: 'unsolvable' }
  | { status: 'inconclusive'; reason: BudgetLimit };

export type SolverMessage =
  | { type: 'progress'; progress: SearchProgress }
  | { type: 'result'; result: SearchResult };

type Node = {
  state: GameState;
  key: string;
  depth: number;
  parent: Node | null;
  move?: Direction;
};

function floorKey(map: GameState['map']): string {
  return map.map(row => row.map(tile => floorState(tile) ?? '-').join('')).join('/');
}

function stateKey({ player, map, screenId, screens, doorGroups }: GameState): string {
  const floors = screens?.map(screen => floorKey(screen.map)) ?? [floorKey(map)];
  const openGroups = Object.keys(doorGroups).filter(group => doorGroups[group]).sort();
  return JSON.stringify([screenId, player.row, player.column, floors, openGroups]);
}

function solution(node: Node, lastMove: Direction): Direction[] {
  const moves = [lastMove];
  for (let current: Node | null = node; current?.move !== undefined; current = current.parent) {
    moves.push(current.move);
  }
  return moves.reverse();
}

function hasAncestor(node: Node, key: string): boolean {
  for (let current: Node | null = node; current !== null; current = current.parent) {
    if (current.key === key) return true;
  }
  return false;
}

export function solveStage(
  stage: StageDefinition,
  limits: SearchLimits,
  onProgress?: (progress: SearchProgress) => void,
): SearchResult {
  const deadline = performance.now() + limits.maxMilliseconds;
  const state = createGameState(stage);
  const root: Node = { state, key: stateKey(state), depth: 0, parent: null };
  let discovered = 0;
  let explored = 0;
  let solutions: Solutions | null = null;

  function report(depth: number) {
    onProgress?.({ explored, discovered, depth, solutions });
  }

  function search(alternatives: boolean): BudgetLimit | 'complete' | 'cap' {
    if (discovered >= limits.maxStates) return 'states';
    const nodes = [root];
    const visited = new Set([root.key]);
    discovered++;
    let stateLimitReached = false;

    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      if (index % 256 === 0) report(node.depth);

      for (const direction of directions) {
        if (performance.now() >= deadline) return 'time';
        const next = planMove(node.state, direction);
        if (next.path.length === 0) continue;

        // A completed state is terminal, even when its board and position match the initial state.
        if (next.state.completed) {
          const moves = solution(node, direction);
          if (solutions === null) {
            solutions = [moves];
            report(node.depth + 1);
            return 'complete';
          }
          const minimum = solutions[0];
          // The second BFS visits each command sequence once, including the original minimum.
          if (moves.length === minimum.length && moves.every((move, i) => move === minimum[i])) continue;
          solutions = [...solutions, moves];
          report(node.depth + 1);
          if (solutions.length >= limits.maxSolutions) return 'cap';
          continue;
        }

        const key = stateKey(next.state);
        // Global deduplication preserves shortest distances. Alternatives may merge
        // into the same state through different prefixes, so only reject path cycles.
        if (alternatives ? hasAncestor(node, key) : visited.has(key)) continue;
        if (discovered >= limits.maxStates) {
          stateLimitReached = true;
          continue;
        }
        if (!alternatives) visited.add(key);
        nodes.push({ state: next.state, key, depth: node.depth + 1, parent: node, move: direction });
        discovered++;
      }

      explored++;
      // Wins from the current layer still precede every win in a pruned layer.
      if (stateLimitReached && nodes[index + 1]?.depth !== node.depth) return 'states';
    }

    return 'complete';
  }

  const minimum = search(false);
  if (minimum === 'states' || minimum === 'time') return { status: 'inconclusive', reason: minimum };
  if (solutions === null) return { status: 'unsolvable' };

  const alternatives = limits.maxSolutions <= 1 ? 'cap' : search(true);
  return {
    status: 'solved',
    solutions,
    alternatives: alternatives === 'complete' ? 'exhausted' : alternatives,
  };
}
