// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { MultiScreenStage, SingleScreenStage, StageDefinition } from '@state-maze/stages';
import tutorialStage from '../../../../packages/stages/maps/e48f718a-6381-455c-9434-cdf69d72ba46.json';
import firstStage from '../../../../packages/stages/maps/88d74bf2-d913-4fbd-8244-8a0234d6318c.json';
import { useAnimatedGame } from './useAnimatedGame';

const stage = tutorialStage as SingleScreenStage;
const multiScreenStage: MultiScreenStage = {
  id: stage.id,
  worldId: stage.worldId,
  number: stage.number,
  schemaVersion: 3,
  playerStart: { screenId: 'origin', row: 1, column: 0 },
  screens: [
    {
      id: 'origin',
      map: [
        [2, 2, 2, 2],
        [1, 0, { kind: 'exit', direction: 'right', target: { screenId: 'destination', row: 0, column: 0 } }, 2],
      ],
    },
    {
      id: 'destination',
      map: [[1], [0], [2]],
    },
  ],
};
let session: ReturnType<typeof useAnimatedGame>;
let root: Root;
let container: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let timestamp: number;

function Harness({ enabled, definition }: { enabled: boolean; definition: StageDefinition }) {
  session = useAnimatedGame(definition, enabled);
  return null;
}

async function render(enabled = true, definition: StageDefinition = stage) {
  await act(() => root.render(<Harness enabled={enabled} definition={definition} />));
}

async function advance(milliseconds: number) {
  await act(() => {
    timestamp += milliseconds;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(timestamp));
  });
}

async function finishMove() {
  await advance(1000);
}

beforeEach(async () => {
  frames = new Map();
  nextFrame = 0;
  timestamp = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => timestamp);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await render();
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('animated movement', () => {
  it('moves on the first frame and toggles a tile on arrival', async () => {
    await act(() => session.move('right'));
    await advance(16);
    expect(session.visualPosition?.column).toBeCloseTo(1 + 16 / 65);
    expect(session.game?.player).toEqual(stage.playerStart);
    expect(session.game?.map[1][2]).toBe(1);

    await advance(49);
    expect(session.visualPosition).toEqual({ row: 1, column: 2 });
    expect(session.game?.map[1][2]).toBe(0);
  });

  it('executes a buffered direction after the current move finishes', async () => {
    await act(() => { session.move('right'); session.move('down'); });
    expect(session.reaction).toMatchObject({ phase: 'slide', direction: 'right', gaze: 'down' });
    await advance(260);
    expect(session.game?.player).toEqual({ row: 1, column: 5 });
    expect(session.isAnimating).toBe(true);
    expect(session.moveCount).toBe(1);
    await advance(16);
    expect(session.visualPosition?.row).toBeCloseTo(1 + 16 / 65);
    await advance(114);
    expect(session.reaction.phase).toBe('impact');
    expect(session.game?.player).toEqual({ row: 3, column: 5 });
    expect(session.moveCount).toBe(2);
    expect(session.isAnimating).toBe(false);
  });

  it('keeps only the latest requested direction', async () => {
    await act(() => {
      session.move('right');
      session.move('down');
      session.move('left');
    });
    await finishMove();
    await finishMove();
    expect(session.game?.player).toEqual({ row: 1, column: 1 });
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });

  it('discards a buffered move blocked at the destination', async () => {
    await act(() => { session.move('right'); session.move('up'); });
    await finishMove();
    expect(session.game?.player).toEqual({ row: 1, column: 5 });
    expect(session.moveCount).toBe(1);
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });

  it('clears buffered input when the menu opens and ignores input while open', async () => {
    await act(() => { session.move('right'); session.move('down'); });
    await render(false);
    await act(() => session.move('left'));
    await finishMove();
    await render(true);
    await finishMove();
    expect(session.game?.player).toEqual({ row: 1, column: 5 });
    expect(session.isAnimating).toBe(false);
  });

  it('cancels the animation and buffered direction on restart', async () => {
    await act(() => session.move('down'));
    await finishMove();
    expect(session.moveCount).toBe(1);
    await act(() => { session.move('right'); session.move('down'); });
    await advance(150);
    await act(() => session.restart());
    await finishMove();
    expect(session.game?.map).toEqual(stage.map);
    expect(session.moveCount).toBe(0);
    expect(session.game?.player).toEqual(stage.playerStart);
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });

  it('discards buffered input when the completed move wins the stage', async () => {
    await render(true, firstStage as StageDefinition);
    await act(() => { session.move('right'); session.move('left'); });
    await advance(65);
    expect(session.game?.completed).toBe(false);
    expect(session.moveCount).toBe(0);
    await advance(65);
    expect(session.game?.completed).toBe(true);
    expect(session.moveCount).toBe(1);
    expect(session.reaction.phase).toBe('win');
    expect(session.game?.player).toEqual({ row: 1, column: 3 });
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });

  it('clears animation and buffered input when changing stages', async () => {
    await act(() => { session.move('right'); session.move('down'); });
    await render(true, firstStage as StageDefinition);
    await finishMove();
    expect(session.game?.map).toEqual(firstStage.map);
    expect(session.game?.player).toEqual(firstStage.playerStart);
    expect(frames.size).toBe(0);
  });

  it('replays feedback for repeated blocked commands with reduced motion', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const initial = session.game;
    await act(() => session.move('up'));
    expect(session.reaction).toMatchObject({ phase: 'blocked', direction: 'up' });
    const firstAttempt = session.reaction.sequence;
    await act(() => session.move('up'));
    expect(session.reaction.sequence).toBeGreaterThan(firstAttempt);
    expect(session.game).toBe(initial);
    expect(frames.size).toBe(0);
  });

  it('updates instantly with reduced motion without scheduling animation frames', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    await act(() => session.move('right'));
    expect(session.game?.player).toEqual({ row: 1, column: 5 });
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });
});

describe('screen transitions', () => {
  beforeEach(async () => {
    await render(true, multiScreenStage);
  });

  it('slides to the exit, transitions between separate boards and then runs the buffered move', async () => {
    await act(() => session.move('right'));
    await advance(65);
    expect(session.game?.screenId).toBe('origin');
    expect(session.game?.map[1][1]).toBe(1);
    expect(session.visualPosition).toEqual({ row: 1, column: 1 });
    expect(session.transition).toBeUndefined();

    await advance(65);
    expect(session.game?.screenId).toBe('origin');
    expect(session.visualPosition).toEqual({ row: 1, column: 2 });
    expect(session.transition).toMatchObject({
      direction: 'right',
      progress: 0,
      game: { screenId: 'destination', map: [[0], [0], [2]] },
      visualPosition: { row: 0, column: 0 },
    });
    await act(() => session.move('down'));
    await advance(120);
    expect(session.transition?.progress).toBe(0.5);
    expect(session.isAnimating).toBe(true);
    expect(session.moveCount).toBe(0);

    await advance(120);
    expect(session.game?.screenId).toBe('destination');
    expect(session.visualPosition).toEqual({ row: 0, column: 0 });
    expect(session.transition).toBeUndefined();
    expect(session.moveCount).toBe(1);
    expect(session.isAnimating).toBe(true);

    await advance(65);
    expect(session.visualPosition).toEqual({ row: 1, column: 0 });
    expect(session.moveCount).toBe(2);
    expect(session.isAnimating).toBe(false);
  });

  it('clears the screen transition and buffered input on restart', async () => {
    await act(() => { session.move('right'); session.move('down'); });
    await advance(130);
    await advance(120);
    expect(session.transition).toBeDefined();

    await act(() => session.restart());
    expect(frames.size).toBe(0);
    expect(session.transition).toBeUndefined();
    expect(session.game?.screenId).toBe('origin');
    expect(session.game?.map).toEqual(multiScreenStage.screens[0].map);
    expect(session.visualPosition).toEqual({ row: 1, column: 0 });
    expect(session.moveCount).toBe(0);
    expect(session.isAnimating).toBe(false);
  });

  it('lands on the destination in one move with reduced motion', async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    await act(() => session.move('right'));
    expect(session.game?.screenId).toBe('destination');
    expect(session.visualPosition).toEqual({ row: 0, column: 0 });
    expect(session.transition).toBeUndefined();
    expect(session.moveCount).toBe(1);
    expect(session.isAnimating).toBe(false);
    expect(frames.size).toBe(0);
  });
});

it('animates switch effects, portal jumps and deflections in travel order', async () => {
  const portal = { kind: 'portal', group: 'A' } as const;
  await render(true, {
    ...stage,
    playerStart: { row: 1, column: 0 },
    doorGroups: { A: false },
    map: [
      [2, 2, 0, 2],
      [1, { kind: 'switch', group: 'A' }, { kind: 'door', group: 'A' }, portal],
      [portal, { kind: 'neutral' }, { kind: 'deflector', orientation: '/' }, 2],
    ],
  });
  await act(() => session.move('right'));
  await advance(65);
  expect(session.game?.doorGroups.A).toBe(true);
  await advance(65 * 2 + 30);
  expect(session.visualPosition).toEqual({ row: 1, column: 3 });
  await advance(35);
  expect(session.visualPosition).toEqual({ row: 2, column: 0 });
  await finishMove();
  expect(session.reaction.direction).toBe('up');
  expect(session.game?.player).toEqual({ row: 0, column: 2 });
  await act(() => session.restart());
  expect(session.game?.doorGroups.A).toBe(false);
});

it('keeps the player within the open half of a corner when its exit is blocked', async () => {
  await render(true, {
    ...stage,
    playerStart: { row: 0, column: 0 },
    map: [
      [1, { kind: 'corner', corner: 'ne', floor: 0 }, 2],
      [0, 2, 2],
    ],
  });
  await act(() => session.move('right'));
  await advance(65);
  expect(session.game?.player).toEqual({ row: 0, column: 1 });
  expect(session.game?.map[0][1]).toEqual({ kind: 'corner', corner: 'ne', floor: 1 });
  expect(session.visualPosition?.row).toBeGreaterThan(0);
  expect(session.visualPosition?.column).toBeLessThan(1);
  const rest = session.visualPosition;

  await act(() => session.move('left'));
  expect(session.visualPosition).toEqual(rest);
  await finishMove();
  expect(session.visualPosition).toEqual({ row: 0, column: 0 });
});
