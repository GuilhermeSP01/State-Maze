import type { SingleScreenStage, SpecialTile } from '@state-maze/stages';
import { describe, expect, it } from 'vitest';
import { addScreen, makeStage, playtestError, toDraft, type Draft } from './editor';

const stage = {
  schemaVersion: 2,
  id: '00000000-0000-4000-8000-000000000001',
  worldId: '00000000-0000-4000-8000-000000000002',
  number: 3,
  map: [[0, 2], [0, 1]],
  playerStart: { row: 0, column: 0 },
  doorGroups: { A: true },
  medalThresholds: { gold: 3, silver: 6 },
} satisfies SingleScreenStage;

describe('editor stage layouts', () => {
  it('keeps existing single-screen stages in v2 until another screen is added', () => {
    const draft = toDraft(stage);
    expect(draft).not.toHaveProperty('schemaVersion');
    expect(playtestError(draft)).toBeNull();
    expect(makeStage(draft, stage.worldId, stage.number)).toEqual(stage);

    const multi = addScreen(draft);
    expect(multi).not.toHaveProperty('map');
    expect(multi.screens.map(screen => screen.id)).toEqual(['tela-1', 'tela-2']);
    expect(multi.screens[0].map).toEqual(stage.map);
    expect(multi.playerStart).toEqual({ ...stage.playerStart, screenId: 'tela-1' });
    expect(playtestError(multi)).toBeNull();

    const v3 = makeStage(multi, stage.worldId, stage.number);
    expect(v3).toMatchObject({
      schemaVersion: 3, doorGroups: stage.doorGroups, medalThresholds: stage.medalThresholds,
    });
    expect(v3 && toDraft(v3)).toEqual(multi);
  });

  it('adds a distinct screen without changing the existing maps or starting screen', () => {
    const draft = addScreen(toDraft(stage));
    const imported = {
      ...draft,
      screens: [{ id: 'tela-3', map: stage.map }, draft.screens[1]],
      playerStart: { ...stage.playerStart, screenId: 'tela-3' },
    };
    const next = addScreen(imported);
    expect(next.screens.map(screen => screen.id)).toEqual(['tela-3', 'tela-2', 'tela-4']);
    expect(next.screens.slice(0, 2)).toEqual(imported.screens);
    expect(next.playerStart).toEqual(imported.playerStart);
  });

  it('accepts the draft shape while blocking playtests with unresolved or obstructed exits', () => {
    const exit: SpecialTile = { kind: 'exit', direction: 'right', target: { screenId: '', row: 0, column: 0 } };
    const draft: Draft = {
      id: stage.id,
      worldId: null,
      number: null,
      screens: [{ id: 'A', map: [[0, exit]] }, { id: 'B', map: [[0]] }],
      playerStart: { screenId: 'A', row: 0, column: 0 },
    };
    expect(playtestError(draft)).toMatch(/outra tela/);

    const connected: Draft = {
      ...draft,
      screens: [
        { id: 'A', map: [[0, { ...exit, target: { screenId: 'B', row: 0, column: 0 } }]] },
        draft.screens[1],
      ],
    };
    expect(playtestError(connected)).toBeNull();
    expect(playtestError({
      ...connected, screens: [connected.screens[0], { id: 'B', map: [[2]] }],
    })).toMatch(/borda oposta/);
  });
});
