import { createGameState, planMove, type Direction } from '@state-maze/game-core';
import type { Position, StageDefinition, Tile } from '@state-maze/stages';

export type GeneratedStage = { map: Tile[][]; playerStart: Position };

export type GenerationResult =
  | { status: 'generated'; stage: GeneratedStage; witness: Direction[] }
  | { status: 'exhausted' };

const maxAttempts = 24;
const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];
const reverse: Record<Direction, Direction> = {
  up: 'down', down: 'up', left: 'right', right: 'left',
};

function connectedFloorCount(map: Tile[][], start: Position): number {
  const width = map[0].length;
  const visited = new Set([start.row * width + start.column]);
  const queue = [start];

  for (let index = 0; index < queue.length; index++) {
    const { row, column } = queue[index];
    const neighbors: Position[] = [
      { row: row - 1, column }, { row: row + 1, column },
      { row, column: column - 1 }, { row, column: column + 1 },
    ];
    for (const next of neighbors) {
      if (map[next.row]?.[next.column] !== 1) continue;
      const key = next.row * width + next.column;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push(next);
    }
  }

  return queue.length;
}

function isVerified(stage: StageDefinition, witness: Direction[]): boolean {
  let state = createGameState(stage);
  for (const direction of witness) {
    const move = planMove(state, direction);
    if (move.path.length === 0) return false;
    state = move.state;
  }
  return state.completed;
}

/** random supplies samples in [0, 1), like Math.random. */
export function generateStage(random: () => number = Math.random): GenerationResult {
  const integer = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rows = integer(5, 9);
    const columns = integer(5, 10);
    const playerStart = { row: integer(0, rows - 1), column: integer(0, columns - 1) };
    const wallChance = 0.12 + random() * 0.12;
    const solvedMap: Tile[][] = Array.from({ length: rows }, () =>
      Array.from({ length: columns }, () => random() < wallChance ? 2 : 1),
    );
    solvedMap[playerStart.row][playerStart.column] = 1;

    const floors = solvedMap.flat().filter(tile => tile === 1).length;
    if (floors < 12 || floors === rows * columns || connectedFloorCount(solvedMap, playerStart) !== floors) {
      continue;
    }

    const map = solvedMap.map(row => [...row]);
    const witness: Direction[] = [];
    const targetMoves = integer(6, 14);
    let player = playerStart;
    let previous: Direction | undefined;

    // Slides depend only on walls. Undo their combined toggles on the solved board.
    while (witness.length < targetMoves) {
      const slides = directions
        .filter(direction => previous === undefined || direction !== reverse[previous])
        .map(direction => ({ direction, ...planMove({ map: solvedMap, player, completed: false, doorGroups: {} }, direction) }))
        .filter(slide => slide.path.length > 0);
      if (slides.length === 0) break;

      const slide = slides[integer(0, slides.length - 1)];
      for (const { row, column } of slide.path) {
        map[row][column] = map[row][column] === 0 ? 1 : 0;
      }
      witness.push(slide.direction);
      previous = slide.direction;
      player = slide.state.player;
    }

    const stage = { map, playerStart };
    if (witness.length < 6 || map.flat().filter(tile => tile === 0).length < 4) continue;

    // Catalog metadata is irrelevant to movement and is assigned by the editor.
    const stageForReplay: StageDefinition = {
      ...stage,
      schemaVersion: 2,
      id: '00000000-0000-4000-8000-000000000001',
      worldId: '00000000-0000-4000-8000-000000000002',
      number: 1,
    };
    if (isVerified(stageForReplay, witness)) return { status: 'generated', stage, witness };
  }

  return { status: 'exhausted' };
}
