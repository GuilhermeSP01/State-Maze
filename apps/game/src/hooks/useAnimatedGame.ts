import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createGameState, planMove } from '@state-maze/game-core';
import type { Direction, GameState } from '@state-maze/game-core';
import type { Position, StageDefinition, Tile } from '@state-maze/stages';

const millisecondsPerTile = 65;

function restingPosition(position: Position, map: GameState['map']): Position {
  const tile = map[position.row][position.column];
  if (typeof tile !== 'object' || tile.kind !== 'corner') return position;
  // Center the player within the open half, clear of both the bevel and the board edge.
  return {
    row: position.row + (tile.corner[0] === 'n' ? 0.21 : -0.21),
    column: position.column + (tile.corner[1] === 'w' ? 0.21 : -0.21),
  };
}

export type PlayerReaction = {
  phase: 'idle' | 'slide' | 'impact' | 'blocked' | 'win';
  direction: Direction;
  gaze: Direction;
  sequence: number;
};

const idle: PlayerReaction = { phase: 'idle', direction: 'down', gaze: 'down', sequence: 0 };

type View = {
  game: GameState | null;
  visualPosition: Position | null;
  isAnimating: boolean;
  moveCount: number;
};

export function useAnimatedGame(stage: StageDefinition | null, enabled = true) {
  const [view, setView] = useState<View>({ game: null, visualPosition: null, isAnimating: false, moveCount: 0 });
  const [reaction, setReaction] = useState(idle);
  const currentGame = useRef<GameState | null>(null);
  const frame = useRef<number | null>(null);
  const moving = useRef(false);
  const pendingDirection = useRef<Direction | null>(null);
  const inputEnabled = useRef(enabled);

  useLayoutEffect(() => {
    inputEnabled.current = enabled;
    if (!enabled && pendingDirection.current) {
      pendingDirection.current = null;
      setReaction(previous => ({ ...previous, gaze: previous.direction }));
    }
  }, [enabled]);

  const cancel = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    moving.current = false;
    pendingDirection.current = null;
  }, []);

  const restart = useCallback(() => {
    cancel();
    setReaction(idle);
    const game = stage ? createGameState(stage) : null;
    currentGame.current = game;
    setView({ game, visualPosition: game && restingPosition(game.player, game.map), isAnimating: false, moveCount: 0 });
  }, [stage, cancel]);

  useEffect(() => {
    restart();
    return cancel;
  }, [restart, cancel]);

  const move = useCallback(function requestMove(direction: Direction): void {
    const initial = currentGame.current;
    if (!initial || !inputEnabled.current || initial.completed) return;
    if (moving.current) {
      pendingDirection.current = direction;
      setReaction(previous => ({ ...previous, gaze: direction }));
      return;
    }
    const started = performance.now();
    const plan = planMove(initial, direction);
    setReaction(previous => ({
      phase: plan.path.length ? 'slide' : 'blocked',
      direction,
      gaze: direction,
      sequence: previous.sequence + 1,
    }));
    if (!plan.steps) return;
    const { steps, finalDirection } = plan;
    const initialDoors = initial.doorGroups;

    function land() {
      setReaction(previous => ({
        ...previous,
        phase: plan.state.completed ? 'win' : 'impact',
        direction: finalDirection,
        gaze: finalDirection,
      }));
      currentGame.current = plan.state;
      setView(previous => ({
        game: plan.state,
        visualPosition: restingPosition(plan.state.player, plan.state.map),
        isAnimating: false,
        moveCount: previous.moveCount + 1,
      }));
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      land();
      return;
    }

    moving.current = true;
    setView(previous => ({
      ...previous,
      game: initial,
      visualPosition: restingPosition(initial.player, initial.map),
      isAnimating: true,
    }));
    let arrived = 0;
    let map = initial.map;
    const origin = initial.player;
    let travel = direction;

    function tick(timestamp: number) {
      const elapsed = Math.max(0, timestamp - started);
      const progress = Math.min(elapsed / millisecondsPerTile, plan.path.length);
      const reached = Math.floor(progress);

      if (reached > arrived) {
        let updated: Tile[][] | undefined;
        for (let index = arrived; index < reached; index++) {
          const floor = steps[index].floor;
          if (floor === undefined) continue;
          const cell = plan.path[index];
          updated ??= map.map(row => [...row]);
          updated[cell.row][cell.column] = floor;
        }
        map = updated ?? map;
        arrived = reached;
      }

      if (reached === plan.path.length) {
        frame.current = null;
        moving.current = false;
        land();
        const buffered = pendingDirection.current;
        pendingDirection.current = null;
        if (buffered && !plan.state.completed && inputEnabled.current) requestMove(buffered);
        return;
      }

      const previous = reached === 0 ? origin : plan.path[reached - 1];
      const next = plan.path[reached];
      const step = steps[reached];
      if (step.direction !== travel) {
        travel = step.direction;
        setReaction(current => ({ ...current, direction: travel, gaze: pendingDirection.current ?? travel }));
      }
      const fraction = step.teleport ? 0 : progress - reached;
      const from = restingPosition(previous, map);
      const to = restingPosition(next, map);
      setView(view => ({
        ...view,
        game: { map, player: previous, completed: false, doorGroups: steps[reached - 1]?.doorGroups ?? initialDoors },
        visualPosition: {
          row: from.row + (to.row - from.row) * fraction,
          column: from.column + (to.column - from.column) * fraction,
        },
        isAnimating: true,
      }));
      frame.current = requestAnimationFrame(tick);
    }

    frame.current = requestAnimationFrame(tick);
  }, []);

  return { ...view, reaction, move, restart };
}
