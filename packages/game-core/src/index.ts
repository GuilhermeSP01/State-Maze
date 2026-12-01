import type { Direction, DoorGroups, Position, StageDefinition, Tile, WallCorner } from '@state-maze/stages';
import { portalGroups } from '@state-maze/stages/tiles';

export type { Direction } from '@state-maze/stages';

export type GameState = {
  readonly map: readonly (readonly Tile[])[];
  readonly player: Position;
  readonly completed: boolean;
  readonly doorGroups: DoorGroups;
};

const offsets: Record<Direction, Position> = {
  up: { row: -1, column: 0 },
  down: { row: 1, column: 0 },
  left: { row: 0, column: -1 },
  right: { row: 0, column: 1 },
};

const reflections = {
  '/': { up: 'right', right: 'up', down: 'left', left: 'down' },
  '\\': { up: 'left', left: 'up', down: 'right', right: 'down' },
} as const;

// Keys are travel directions on entry, values are travel directions on exit.
const cornerTurns: Record<WallCorner, Partial<Record<Direction, Direction>>> = {
  nw: { left: 'down', up: 'right' },
  ne: { right: 'down', up: 'left' },
  sw: { left: 'up', down: 'right' },
  se: { right: 'up', down: 'left' },
};

export function floorState(tile: Tile): 0 | 1 | undefined {
  if (tile === 0 || tile === 1) return tile;
  if (typeof tile === 'object' && tile.kind === 'corner' && tile.floor !== 'neutral') return tile.floor;
  return undefined;
}

export function isDoorOpen(groups: DoorGroups, group: string): boolean {
  return Object.hasOwn(groups, group) && groups[group];
}

export function createGameState(stage: StageDefinition): GameState {
  return {
    map: stage.map.map((row) => [...row]),
    player: { ...stage.playerStart },
    completed: false,
    doorGroups: { ...stage.doorGroups },
  };
}

type MoveStep = {
  readonly direction: Direction;
  readonly doorGroups: DoorGroups;
  readonly floor?: Tile;
  readonly teleport?: true;
};

export type MovePlan = {
  readonly state: GameState;
  /** Visited cells, including each portal exit, in travel order. */
  readonly path: readonly Position[];
} & (
  | { readonly steps?: never; readonly finalDirection?: never }
  | {
    /** Effects at each corresponding path position. */
    readonly steps: readonly MoveStep[];
    readonly finalDirection: Direction;
  }
);

export function movePlayer(state: GameState, direction: Direction): GameState {
  return planMove(state, direction).state;
}

export function planMove(state: GameState, direction: Direction): MovePlan {
  const blocked = { state, path: [] };
  if (state.completed) return blocked;

  let { row, column } = state.player;
  const startingTile = state.map[row]?.[column];
  if (typeof startingTile === 'object' && startingTile.kind === 'corner' &&
    !Object.values(cornerTurns[startingTile.corner]).includes(direction)) return blocked;
  let doorGroups = state.doorGroups;
  let portals: ReturnType<typeof portalGroups> | undefined;
  let map: Tile[][] | undefined;
  const path: Position[] = [];
  const steps: MoveStep[] = [];
  const seen = new Set<string>();

  while (true) {
    const offset = offsets[direction];
    const nextRow = row + offset.row;
    const nextColumn = column + offset.column;
    const tile = (map ?? state.map)[nextRow]?.[nextColumn];
    if (tile === undefined || tile === 2) break;
    let turn: Direction | undefined;
    if (typeof tile === 'object') {
      if (tile.kind === 'corner') {
        turn = cornerTurns[tile.corner][direction];
        if (turn === undefined) break;
      }
      if (tile.kind === 'oneWay' && direction !== tile.direction) break;
      if (tile.kind === 'door' && !isDoorOpen(doorGroups, tile.group)) break;
      if (tile.kind === 'switch') {
        doorGroups = { ...doorGroups, [tile.group]: !isDoorOpen(doorGroups, tile.group) };
      }
    }

    row = nextRow;
    column = nextColumn;
    let floor: Tile | undefined;
    const currentFloor = floorState(tile);
    if (currentFloor !== undefined) {
      map ??= state.map.map((tiles) => [...tiles]);
      const toggled = currentFloor === 0 ? 1 : 0;
      floor = typeof tile === 'object' && tile.kind === 'corner' ? { ...tile, floor: toggled } : toggled;
      map[row][column] = floor;
    }
    path.push({ row, column });
    steps.push({ direction, doorGroups, floor });

    if (typeof tile !== 'object') continue;
    if (tile.kind === 'brake') break;
    if (tile.kind === 'deflector') {
      direction = reflections[tile.orientation][direction];
    } else if (turn !== undefined) {
      direction = turn;
    } else if (tile.kind === 'portal') {
      portals ??= portalGroups(state.map);
      const pair = portals.get(tile.group);
      if (pair?.length === 2) {
        const [first, second] = pair;
        const exit = first.row === row && first.column === column ? second : first;
        ({ row, column } = exit);
        path.push(exit);
        steps.push({ direction, doorGroups, teleport: true });
      }
    } else {
      continue;
    }

    // A loop must pass a portal or deflector. Floor states never affect routing.
    const openGroups = Object.keys(doorGroups).filter(group => doorGroups[group]).sort();
    const key = JSON.stringify([row, column, direction, openGroups]);
    if (seen.has(key)) return blocked;
    seen.add(key);
  }

  if (!path.length) return blocked;
  const resultMap = map ?? state.map;
  return {
    path,
    steps,
    finalDirection: direction,
    state: {
      map: resultMap,
      player: { row, column },
      doorGroups,
      completed: resultMap.every(tiles => tiles.every(tile => floorState(tile) !== 0)),
    },
  };
}
