import { describe, expect, it } from 'vitest';
import type {
  MultiScreenStage, Position, ScreenDefinition, ScreenPosition, SingleScreenStage, Tile,
} from '@state-maze/stages';
import { createGameState, movePlayer, planMove } from './index';
import type { Direction } from './index';

function stage(map: Tile[][], playerStart: Position): SingleScreenStage {
  return {
    schemaVersion: 2,
    id: '88d74bf2-d913-4fbd-8244-8a0234d6318c',
    worldId: '2af1c8bc-7332-4a4b-b74f-24f53be7fd3f',
    number: 1,
    map,
    playerStart,
  };
}

describe('sliding movement', () => {
  it('creates an independent map and player position for each attempt', () => {
    const definition = stage([[1, 0, 0]], { row: 0, column: 0 });
    const first = createGameState(definition);
    const second = createGameState(definition);
    expect(first.map).toEqual(definition.map);
    expect(first.map[0]).not.toBe(definition.map[0]);
    expect(first.map[0]).not.toBe(second.map[0]);
    expect(first.player).not.toBe(definition.playerStart);
    expect(first).toEqual({ map: definition.map, player: definition.playerStart, completed: false, doorGroups: {} });
  });

  it('slides to the wall, toggles entered tiles, and preserves the origin', () => {
    const definition = stage([[2, 1, 0, 1, 2, 0]], { row: 0, column: 1 });
    const initial = createGameState(definition);
    Object.freeze(initial.map[0]);
    Object.freeze(initial.player);
    const result = movePlayer(initial, 'right');
    expect(result.player).toEqual({ row: 0, column: 3 });
    expect(result.map).toEqual([[2, 1, 1, 0, 2, 0]]);
    expect(initial.map).toEqual([[2, 1, 0, 1, 2, 0]]);
    expect(definition.map).toEqual(initial.map);
  });

  it('toggles visited floors again on the return path', () => {
    const initial = createGameState(stage([[2, 1, 0, 0, 2], [2, 2, 2, 2, 0]], { row: 0, column: 1 }));
    const right = movePlayer(initial, 'right');
    const left = movePlayer(right, 'left');
    expect(left.map).toEqual([[2, 0, 0, 1, 2], [2, 2, 2, 2, 0]]);
    expect(left.player).toEqual({ row: 0, column: 1 });
    expect(right.map).toEqual([[2, 1, 1, 1, 2], [2, 2, 2, 2, 0]]);
  });

  it.each<[Direction, Position]>([
    ['up', { row: 0, column: 1 }],
    ['down', { row: 2, column: 1 }],
    ['left', { row: 1, column: 0 }],
    ['right', { row: 1, column: 2 }],
  ])('stops at map boundaries when moving %s', (direction, destination) => {
    const initial = createGameState(stage(
      [[0, 0, 0], [0, 0, 0], [0, 0, 0]], { row: 1, column: 1 },
    ));
    const result = movePlayer(initial, direction);
    expect(result.player).toEqual(destination);
    expect(result.map[destination.row][destination.column]).toBe(1);
    expect(result.map[1][1]).toBe(0);
  });

  it('does nothing when a wall or map boundary is adjacent', () => {
    const initial = createGameState(stage([[1, 2]], { row: 0, column: 0 }));
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      expect(movePlayer(initial, direction)).toBe(initial);
    }
  });
});

describe('stage completion', () => {
  it('completes the first corridor after the full slide and blocks later moves', () => {
    const initial = createGameState(stage([[2, 1, 0, 0, 2]], { row: 0, column: 1 }));
    const result = movePlayer(initial, 'right');
    expect(result.map).toEqual([[2, 1, 1, 1, 2]]);
    expect(result.player).toEqual({ row: 0, column: 3 });
    expect(result.completed).toBe(true);
    expect(initial.completed).toBe(false);
    expect(movePlayer(result, 'left')).toBe(result);
  });

  it('does not finish at an intermediate winning position during a slide', () => {
    const initial = createGameState(stage([[2, 1, 0, 1, 2]], { row: 0, column: 1 }));
    const result = movePlayer(initial, 'right');
    expect(result.map).toEqual([[2, 1, 1, 0, 2]]);
    expect(result.player).toEqual({ row: 0, column: 3 });
    expect(result.completed).toBe(false);
  });

  it('requires the unchanged starting tile to be on as well', () => {
    const initial = createGameState(stage([[2, 0, 0, 2]], { row: 0, column: 1 }));
    expect(movePlayer(initial, 'right').completed).toBe(false);
  });

  it('does not check victory on load or on a blocked command', () => {
    const initial = createGameState(stage([[2, 1, 2]], { row: 0, column: 1 }));
    expect(initial.completed).toBe(false);
    expect(movePlayer(initial, 'right')).toBe(initial);
  });

  it('starts a fresh attempt from the original definition after completion', () => {
    const definition = stage([[1, 0, 0]], { row: 0, column: 0 });
    const completed = movePlayer(createGameState(definition), 'right');
    const restarted = createGameState(definition);
    expect(completed.completed).toBe(true);
    expect(restarted.completed).toBe(false);
    expect(restarted.map).toEqual([[1, 0, 0]]);
    expect(restarted.player).toEqual({ row: 0, column: 0 });
  });
});

describe('movement paths', () => {
  it.each<[Direction, Position[]]>([
    ['up', [{ row: 1, column: 2 }, { row: 0, column: 2 }]],
    ['down', [{ row: 3, column: 2 }, { row: 4, column: 2 }]],
    ['left', [{ row: 2, column: 1 }, { row: 2, column: 0 }]],
    ['right', [{ row: 2, column: 3 }, { row: 2, column: 4 }]],
  ])('lists each entered cell in order when moving %s', (direction, path) => {
    const initial = createGameState(stage(
      Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]), { row: 2, column: 2 },
    ));
    const plan = planMove(initial, direction);
    expect(plan.path).toEqual(path);
    expect(plan.state.player).toEqual(path.at(-1));
    expect(initial.map.every((row) => row.every((tile) => tile === 0))).toBe(true);
  });

  it('excludes the wall and every cell behind it', () => {
    const initial = createGameState(stage([[1, 0, 2, 0]], { row: 0, column: 0 }));
    expect(planMove(initial, 'right').path).toEqual([{ row: 0, column: 1 }]);
  });

  it('returns an empty path for blocked moves and completed stages', () => {
    const initial = createGameState(stage([[1, 0, 0]], { row: 0, column: 0 }));
    expect(planMove(initial, 'left')).toEqual({ state: initial, path: [] });
    const completed = movePlayer(initial, 'right');
    expect(planMove(completed, 'left')).toEqual({ state: completed, path: [] });
  });
});

describe('special tiles', () => {
  const neutral = { kind: 'neutral' } as const;
  const brake = { kind: 'brake' } as const;
  const portal = (group: string) => ({ kind: 'portal', group } as const);
  const toggle = { kind: 'switch', group: 'A' } as const;
  const door = { kind: 'door', group: 'A' } as const;

  it('toggles stateful switches and brakes while keeping their movement effects', () => {
    const definition = stage([[1, { ...toggle, floor: 0 }, door, { ...brake, floor: 0 }, 1]], { row: 0, column: 0 });
    const initial = createGameState(definition);
    const plan = planMove(initial, 'right');
    expect(plan.state.player.column).toBe(3);
    expect(plan.state.doorGroups.A).toBe(true);
    expect(plan.state.map[0]).toEqual([1, { ...toggle, floor: 1 }, door, { ...brake, floor: 1 }, 1]);
    expect(plan.state.completed).toBe(true);
    expect(initial.map).toEqual(definition.map);
  });

  it('counts stateful special floors toward victory and leaves explicitly neutral floors alone', () => {
    const state = createGameState(stage([[neutral, { ...toggle, floor: 1 }, { ...brake, floor: 'neutral' }]], { row: 0, column: 0 }));
    const outward = planMove(state, 'right').state;
    expect(outward.completed).toBe(false);
    expect(outward.map[0]).toEqual([neutral, { ...toggle, floor: 0 }, { ...brake, floor: 'neutral' }]);
    expect(planMove(outward, 'left').state.completed).toBe(true);
  });
  const slash = { kind: 'deflector', orientation: '/' } as const;
  const backslash = { kind: 'deflector', orientation: '\\' } as const;

  it.each([
    ['nw', 'left', 'down', 'right'],
    ['ne', 'right', 'down', 'left'],
    ['sw', 'left', 'up', 'right'],
    ['se', 'right', 'up', 'left'],
  ] as const)('turns along the floor of a %s corner and blocks the wall side',
    (corner, enter, exit, wallEntry) => {
      const starts = {
        left: { row: 1, column: 2 }, right: { row: 1, column: 0 },
        up: { row: 2, column: 1 }, down: { row: 0, column: 1 },
      };
      const map: Tile[][] = [
        [2, neutral, 2],
        [neutral, { kind: 'corner', corner, floor: 0 }, neutral],
        [2, neutral, 2],
      ];
      const initial = createGameState(stage(map, starts[enter]));
      const plan = planMove(initial, enter);
      expect(plan.finalDirection).toBe(exit);
      expect(plan.path).toHaveLength(2);
      expect(plan.state.map[1][1]).toEqual({ kind: 'corner', corner, floor: 1 });
      expect(plan.steps?.[0].floor).toEqual(plan.state.map[1][1]);
      expect(plan.state.completed).toBe(true);
      const blocked = createGameState(stage(map, starts[wallEntry]));
      expect(planMove(blocked, wallEntry).state).toBe(blocked);
    });

  it('stops on the floor half when the exit is blocked and can leave through an open edge', () => {
    const corner = { kind: 'corner', corner: 'ne', floor: 'neutral' } as const;
    const initial = createGameState(stage([[neutral, corner, 0]], { row: 0, column: 0 }));
    const stopped = planMove(initial, 'right').state;
    expect(stopped.player).toEqual({ row: 0, column: 1 });
    expect(stopped.map[0][1]).toBe(corner);
    expect(planMove(stopped, 'right').state).toBe(stopped);
    expect(planMove(stopped, 'left').state.player).toEqual(initial.player);
  });

  it('leaves neutral and brake tiles unchanged and ends the slide at the brake', () => {
    const initial = createGameState(stage([[1, neutral, 0, brake, 1]], { row: 0, column: 0 }));
    const plan = planMove(initial, 'right');
    expect(plan.state.player.column).toBe(3);
    expect(plan.state.map[0]).toEqual([1, neutral, 1, brake, 1]);
    expect(plan.state.completed).toBe(true);
  });

  it('uses the matching portal in both directions without immediately returning', () => {
    const initial = createGameState(stage([
      [1, portal('A'), 2, portal('B')],
      [portal('B'), 2, portal('A'), brake],
      [0, 2, 2, 2],
    ], { row: 0, column: 0 }));
    const outward = planMove(initial, 'right');
    expect(outward.path).toEqual([{ row: 0, column: 1 }, { row: 1, column: 2 }, { row: 1, column: 3 }]);
    expect(outward.steps?.[1].teleport).toBe(true);
    expect(planMove(outward.state, 'left').state.player).toEqual(initial.player);
  });

  it('checks one-way entry against the current direction and stops on a blocked deflector', () => {
    const up = { kind: 'oneWay', direction: 'up' } as const;
    const map: Tile[][] = [[0, up, 2], [1, slash, 2]];
    const initial = createGameState(stage(map, { row: 1, column: 0 }));
    expect(planMove(initial, 'right').state.player).toEqual({ row: 0, column: 1 });
    const blocked = createGameState(stage([[up, 2], [1, slash]], initial.player));
    expect(planMove(blocked, 'right').state.player).toEqual({ row: 1, column: 1 });
    expect(planMove(createGameState(stage([[1, up]], { row: 0, column: 0 })), 'right').path).toEqual([]);
  });

  it('uses the configured door state, toggles it before the next cell and restores it on restart', () => {
    const definition = { ...stage([[1, toggle, door, brake, 0]], { row: 0, column: 0 }), doorGroups: { A: true } };
    const initial = createGameState(definition);
    const closed = planMove(initial, 'right').state;
    expect(closed.player.column).toBe(1);
    expect(closed.doorGroups.A).toBe(false);
    expect(planMove(closed, 'right').state).toBe(closed);
    const left = planMove(closed, 'left').state;
    const reopened = planMove(left, 'right').state;
    expect(reopened.player.column).toBe(3);
    expect(reopened.doorGroups.A).toBe(true);
    expect(createGameState(definition).doorGroups.A).toBe(true);
  });

  function circuit(bottom: Tile): SingleScreenStage {
    return stage([
      [slash, toggle, 0, backslash],
      [neutral, 2, 2, neutral],
      [backslash, neutral, bottom, slash],
    ], { row: 0, column: 0 });
  }

  it('continues through a repeated route when the changed door state can end the slide', () => {
    const plan = planMove(createGameState(circuit(door)), 'right');
    expect(plan.steps?.filter(step => step.floor !== undefined).map(step => step.floor)).toEqual([1, 0]);
    expect(plan.state.player).toEqual({ row: 2, column: 3 });
    expect(plan.state.doorGroups.A).toBe(false);
    expect(plan.state.map[0][2]).toBe(0);
  });

  it('discards looping commands with all their floor and switch effects', () => {
    const initial = createGameState(circuit(neutral));
    expect(planMove(initial, 'right')).toEqual({ state: initial, path: [] });
    expect(initial.map[0][2]).toBe(0);
    expect(initial.doorGroups).toEqual({});
  });

  it('discards a portal that sends the player back into its entrance indefinitely', () => {
    const initial = createGameState(stage([[portal('A'), 0, portal('A')]], { row: 0, column: 1 }));
    expect(planMove(initial, 'right')).toEqual({ state: initial, path: [] });
  });
});

describe('multi-screen movement', () => {
  const neutral = { kind: 'neutral' } as const;
  const exit = (direction: Direction, screenId: string, row: number, column: number) => ({
    kind: 'exit', direction, target: { screenId, row, column },
  } as const);

  function multiStage(
    screens: readonly ScreenDefinition[],
    playerStart: ScreenPosition = { screenId: 'A', row: 0, column: 0 },
  ): MultiScreenStage {
    return {
      schemaVersion: 3,
      id: '88d74bf2-d913-4fbd-8244-8a0234d6318c',
      worldId: '2af1c8bc-7332-4a4b-b74f-24f53be7fd3f',
      number: 1,
      screens,
      playerStart,
    };
  }

  it('keeps floors and doors across round trips, and requires all screens for victory', () => {
    const leave = exit('right', 'B', 0, 0);
    const returnToOrigin = exit('left', 'A', 1, 3);
    const toggle = { kind: 'switch', group: 'gate' } as const;
    const door = { kind: 'door', group: 'gate' } as const;
    const definition = multiStage([
      { id: 'B', map: [[0, door, 2], [returnToOrigin, neutral, 2]] },
      { id: 'A', map: [[neutral, 0, toggle, leave], [2, 2, 0, neutral]] },
    ]);
    const initial = createGameState(definition);
    expect(initial.map).toBe(initial.screens?.[1].map);
    expect(initial.screens?.[0].map[0]).not.toBe(definition.screens[0].map[0]);

    const plan = planMove(initial, 'right');
    expect(plan.transition).toEqual({ direction: 'right' });
    expect(plan.finalDirection).toBe('right');
    expect(plan.path).toEqual([{ row: 0, column: 1 }, { row: 0, column: 2 }, { row: 0, column: 3 }]);
    expect(plan.steps?.map(step => step.floor)).toEqual([1, undefined, undefined]);
    const arrived = plan.state;
    expect(arrived.screenId).toBe('B');
    expect(arrived.player).toEqual({ row: 0, column: 0 });
    expect(arrived.map).toBe(arrived.screens?.[0].map);
    expect(arrived.map[0]).toEqual([1, door, 2]);
    expect(arrived.screens?.[1].map[0]).toEqual([neutral, 1, toggle, leave]);
    expect(arrived.doorGroups.gate).toBe(true);
    expect(arrived.completed).toBe(false);

    const throughDoor = movePlayer(arrived, 'right');
    expect(throughDoor.player).toEqual({ row: 0, column: 1 });
    const returned = movePlayer(movePlayer(throughDoor, 'down'), 'left');
    expect(returned.screenId).toBe('A');
    expect(returned.player).toEqual({ row: 1, column: 3 });
    expect(returned.map).toBe(arrived.screens?.[1].map);
    expect(returned.map[1][3]).toBe(neutral);
    expect(returned.screens?.[0].map[0][0]).toBe(1);
    expect(movePlayer(returned, 'left').completed).toBe(true);
    expect(initial.screens).toEqual(definition.screens);
    expect(initial.doorGroups).toEqual({});
  });

  it('uses the current direction after a turn and toggles a lit arrival floor off', () => {
    const initial = createGameState(multiStage([
      { id: 'A', map: [[2, exit('up', 'B', 1, 1)], [neutral, { kind: 'deflector', orientation: '/' }]] },
      { id: 'B', map: [[2, 1], [2, 1]] },
    ], { screenId: 'A', row: 1, column: 0 }));
    const plan = planMove(initial, 'right');
    expect(plan.transition).toEqual({ direction: 'up' });
    expect(plan.path).toEqual([{ row: 1, column: 1 }, { row: 0, column: 1 }]);
    expect(plan.state.player).toEqual({ row: 1, column: 1 });
    expect(plan.state.map).toEqual([[2, 1], [2, 0]]);
    expect(plan.state.completed).toBe(false);
  });

  it('blocks entry across an exit arrow', () => {
    const initial = createGameState(multiStage([
      { id: 'A', map: [[2, exit('right', 'B', 0, 0)], [2, neutral]] },
      { id: 'B', map: [[0]] },
    ], { screenId: 'A', row: 1, column: 1 }));
    expect(planMove(initial, 'up')).toEqual({ state: initial, path: [] });
  });

  it.each([
    exit('right', 'missing', 0, 0),
    exit('right', 'B', 2, 0),
    exit('right', 'B', 0, 0),
    exit('right', 'B', 0, 1),
    exit('right', 'B', 1, 0),
    exit('right', 'A', 0, 0),
  ])('treats an exit with invalid target $target as a barrier', invalidExit => {
    const initial = createGameState(multiStage([
      { id: 'A', map: [[neutral, 0, invalidExit]] },
      { id: 'B', map: [[2, 0], [{ kind: 'brake' }, 0]] },
    ]));
    const plan = planMove(initial, 'right');
    expect(plan.path).toEqual([{ row: 0, column: 1 }]);
    expect(plan.transition).toBeUndefined();
    expect(plan.state.screenId).toBe('A');
    expect(plan.state.map[0][1]).toBe(1);
    expect(planMove(plan.state, 'right').state).toBe(plan.state);
  });

  it('pairs portals only within the active screen', () => {
    const portal = { kind: 'portal', group: 'P' } as const;
    const initial = createGameState(multiStage([
      { id: 'A', map: [[neutral, portal, 2, 2], [2, 2, portal, { kind: 'brake' }]] },
      { id: 'B', map: [[portal, 0, portal]] },
    ]));
    const plan = planMove(initial, 'right');
    expect(plan.path).toEqual([{ row: 0, column: 1 }, { row: 1, column: 2 }, { row: 1, column: 3 }]);
    expect(plan.steps?.[1].teleport).toBe(true);
    expect(plan.state.screenId).toBe('A');
    expect(plan.state.completed).toBe(false);
  });
});
