import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateScreens } from '@state-maze/stages/tiles';
import { createEditorServer } from './index.mjs';

const world = {
  schemaVersion: 1,
  id: '2af1c8bc-7332-4a4b-b74f-24f53be7fd3f',
  title: { en: 'Test world', 'pt-BR': 'Mundo de teste' },
};
const otherWorld = { ...world, id: 'b192b1f0-89a1-463a-b3fd-02f61817cba9' };
const newWorld = { ...world, id: 'c1af65b5-c69b-46a3-b380-d6b94256fed0' };
const existingStage = {
  schemaVersion: 2,
  id: '88d74bf2-d913-4fbd-8244-8a0234d6318c',
  worldId: world.id,
  number: 1,
  map: [[0, 2], [1, 0]],
  playerStart: { row: 0, column: 0 },
};
const newStage = { ...existingStage, id: '890573bc-397d-49a1-b5ec-972b8cd0116c', number: 2 };
const rivalStage = { ...newStage, id: 'e48f718a-6381-455c-9434-cdf69d72ba46' };
const draft = { id: existingStage.id, worldId: null, number: null, map: [], playerStart: null };
const exit = { kind: 'exit', direction: 'right', target: { screenId: 'hall', row: 1, column: 0 } };
const portal = { kind: 'portal', group: 'blue' };
const multiStage = {
  schemaVersion: 3,
  id: newStage.id,
  worldId: world.id,
  number: newStage.number,
  screens: [
    { id: 'entry', map: [[0, exit], [portal, portal]] },
    { id: 'hall', map: [[2, 1], [{ kind: 'neutral' }, 0], [portal, portal]] },
  ],
  playerStart: { screenId: 'entry', row: 0, column: 0 },
  doorGroups: { A: true },
  medalThresholds: { gold: 2, silver: 4 },
};

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'stage-editor-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const draftsDirectory = join(root, 'drafts');
  const maps = join(root, 'maps');
  const worlds = join(root, 'worlds');
  await Promise.all([mkdir(maps), mkdir(worlds)]);
  await Promise.all([
    writeFile(join(worlds, `${world.id}.json`), JSON.stringify(world)),
    writeFile(join(worlds, `${otherWorld.id}.json`), JSON.stringify(otherWorld)),
    writeFile(join(maps, `${existingStage.id}.json`), JSON.stringify(existingStage)),
  ]);

  async function start() {
    const server = createEditorServer({ stagesDirectory: root, draftsDirectory });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const close = () => new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
    t.after(() => server.listening && close());
    const base = `http://127.0.0.1:${server.address().port}/api/editor`;

    async function request(path, options) {
      const response = await fetch(`${base}/${path}`, options);
      return { status: response.status, body: await response.json() };
    }

    const putRaw = (path, body) => request(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return {
      catalog: () => request('catalog'),
      put: (path, value) => putRaw(path, JSON.stringify(value)),
      putRaw,
      close,
    };
  }
  return { root, draftsDirectory, maps, worlds, start };
}

function expectError(response, status) {
  assert.equal(response.status, status);
  assert.deepEqual(Object.keys(response.body), ['error']);
  assert.equal(typeof response.body.error, 'string');
}

test('lists game data and persists drafts independently of publication after restart', async (t) => {
  const { maps, start } = await setup(t);
  const server = await start();
  assert.deepEqual(await server.catalog(), {
    status: 200,
    body: { worlds: [world, otherWorld], stages: [existingStage], drafts: [] },
  });
  const draftWithMedals = { ...draft, medalThresholds: { silver: 8 } };
  assert.deepEqual(await server.put(`drafts/${draft.id}`, draftWithMedals), { status: 200, body: draftWithMedals });

  const changed = { ...existingStage, playerStart: { row: 1, column: 0 }, medalThresholds: { gold: 4, silver: 4 } };
  assert.deepEqual(await server.put(`stages/${changed.id}`, changed), { status: 200, body: changed });
  assert.deepEqual(await server.put(`stages/${newStage.id}`, newStage), { status: 200, body: newStage });
  assert.deepEqual(JSON.parse(await readFile(join(maps, `${changed.id}.json`), 'utf8')), changed);
  await server.close();

  const restarted = await start();
  assert.deepEqual(await restarted.catalog(), {
    status: 200,
    body: { worlds: [world, otherWorld], stages: [changed, newStage], drafts: [draftWithMedals] },
  });
  const updatedDraft = { ...draft, map: [[2]], playerStart: { row: 0, column: 0 } };
  assert.deepEqual(await restarted.put(`drafts/${draft.id}`, updatedDraft), {
    status: 200, body: updatedDraft,
  });
  assert.deepEqual((await restarted.catalog()).body.drafts, [updatedDraft]);
});

test('rejects invalid payloads, positions, maps, worlds and paths without writing', async (t) => {
  const { maps, start } = await setup(t);
  const server = await start();
  const stagePath = `stages/${newStage.id}`;
  for (const patch of [
    { id: existingStage.id }, { schemaVersion: 1 }, { extra: true }, { number: 0 },
    { number: 1.5 }, { worldId: rivalStage.id }, { map: [] }, { map: [[0], [0, 0]] },
    { map: [[3]] }, { map: [[2]] }, { playerStart: { row: 0, column: 2 } },
    { playerStart: null }, { playerStart: { row: -1, column: 0 } },
  ]) {
    expectError(await server.put(stagePath, { ...newStage, ...patch }), 400);
  }
  expectError(await server.put(stagePath, draft), 400);
  for (const medalThresholds of [null, [], { bronze: 10 }, { gold: -1 }, { gold: 1.5 },
    { silver: '8' }, { silver: Number.MAX_SAFE_INTEGER + 1 }, { gold: 5, silver: 4 }]) {
    expectError(await server.put(stagePath, { ...newStage, medalThresholds }), 400);
    expectError(await server.put(`drafts/${draft.id}`, { ...draft, medalThresholds }), 400);
  }
  expectError(await server.put(`drafts/${draft.id}`, { ...draft, map: [[false]] }), 400);
  expectError(await server.putRaw(stagePath, '{'), 400);
  expectError(await server.putRaw(stagePath, ' '.repeat(1024 * 1024 + 1)), 413);
  expectError(await server.put('stages/..%2Fworlds%2Ftarget', newStage), 400);
  expectError(await server.put('unknown/path', newStage), 404);
  assert.deepEqual(await readdir(maps), [`${existingStage.id}.json`]);
  assert.deepEqual((await server.catalog()).body.drafts, []);
});

test('serializes competing publications and allows the same number in another world', async (t) => {
  const { maps, start } = await setup(t);
  const server = await start();
  const contenders = [newStage, rivalStage];
  const results = await Promise.all(contenders.map((stage) => server.put(`stages/${stage.id}`, stage)));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  const winner = results.find((result) => result.status === 200).body;
  const loser = contenders.find((stage) => stage.id !== winner.id);
  expectError(results.find((result) => result.status === 409), 409);
  const moved = { ...loser, worldId: otherWorld.id };
  assert.deepEqual(await server.put(`stages/${moved.id}`, moved), { status: 200, body: moved });
  assert.deepEqual((await readdir(maps)).sort(), [existingStage, winner, moved].map(({ id }) => `${id}.json`).sort());
});

test('creates a localized world, persists it across restart and accepts publication in it', async (t) => {
  const { worlds, start } = await setup(t);
  const server = await start();
  assert.deepEqual(await server.put(`worlds/${newWorld.id}`, newWorld), {
    status: 201, body: newWorld,
  });
  assert.deepEqual((await server.catalog()).body.worlds, [world, otherWorld, newWorld]);
  assert.deepEqual(JSON.parse(await readFile(join(worlds, `${newWorld.id}.json`), 'utf8')), newWorld);
  const stage = { ...newStage, worldId: newWorld.id, number: existingStage.number };
  assert.deepEqual(await server.put(`stages/${stage.id}`, stage), { status: 200, body: stage });
  await server.close();

  const restarted = await start();
  assert.deepEqual(await restarted.catalog(), {
    status: 200,
    body: { worlds: [world, otherWorld, newWorld], stages: [existingStage, stage], drafts: [] },
  });
});

test('rejects invalid world definitions without writing', async (t) => {
  const { worlds, start } = await setup(t);
  const server = await start();
  for (const patch of [
    { id: world.id }, { schemaVersion: 2 }, { extra: true }, { title: [] },
    { title: { 'pt-BR': 'Sem inglês' } }, { title: { en: '' } },
    { title: { en: 'English', 'pt-BR': '' } }, { title: { en: 'English', 'pt-BR': 2 } },
  ]) {
    expectError(await server.put(`worlds/${newWorld.id}`, { ...newWorld, ...patch }), 400);
  }
  expectError(await server.put('worlds/..%2Fmaps%2Ftarget', newWorld), 400);
  assert.deepEqual((await readdir(worlds)).sort(), [world, otherWorld].map(({ id }) => `${id}.json`));
});

test('rejects duplicate UUIDs without overwriting, including concurrent creates', async (t) => {
  const { worlds, start } = await setup(t);
  const server = await start();
  for (const id of [world.id, world.id.toUpperCase()]) {
    expectError(await server.put(`worlds/${id}`, { ...newWorld, id }), 409);
  }
  assert.equal(await readFile(join(worlds, `${world.id}.json`), 'utf8'), JSON.stringify(world));

  const contenders = [
    { ...newWorld, title: { en: 'First title' } },
    { ...newWorld, title: { en: 'Second title' } },
  ];
  const results = await Promise.all(contenders.map(value => server.put(`worlds/${value.id}`, value)));
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
  const winner = results.find(({ status }) => status === 201).body;
  assert.deepEqual((await server.catalog()).body.worlds, [world, otherWorld, winner]);
  assert.deepEqual((await readdir(worlds)).sort(), [world, otherWorld, winner].map(({ id }) => `${id}.json`));
});

test('returns a storage error for corrupt data and refuses a symlinked draft directory', async (t) => {
  const { draftsDirectory, maps, root, start } = await setup(t);
  const server = await start();
  const invalidFile = join(maps, `${newStage.id}.json`);
  await writeFile(invalidFile, '{');
  expectError(await server.catalog(), 500);
  expectError(await server.put(`stages/${newStage.id}`, newStage), 500);
  assert.equal(await readFile(invalidFile, 'utf8'), '{');
  await rm(invalidFile);

  const target = join(root, 'outside-drafts');
  await mkdir(target);
  await symlink(target, draftsDirectory, 'dir');
  expectError(await server.put(`drafts/${draft.id}`, draft), 500);
  assert.deepEqual(await readdir(target), []);
});

test('round-trips special tiles, initial doors and medal limits while allowing incomplete portal drafts', async (t) => {
  const { start } = await setup(t);
  const server = await start();
  const portal = { kind: 'portal', group: 'blue' };
  const edited = {
    ...draft,
    map: [[
      { kind: 'neutral' }, portal, { kind: 'switch', group: 'A', floor: 0 }, { kind: 'door', group: 'A' },
      { kind: 'corner', corner: 'nw', floor: 1 }, { kind: 'corner', corner: 'se', floor: 'neutral' },
    ]],
    playerStart: { row: 0, column: 0 },
    doorGroups: { A: true },
    medalThresholds: { gold: 2, silver: 4 },
  };
  assert.deepEqual(await server.put(`drafts/${edited.id}`, edited), { status: 200, body: edited });
  assert.deepEqual((await server.catalog()).body.drafts, [edited]);

  const { map, playerStart, doorGroups, medalThresholds } = edited;
  const candidate = { ...newStage, map, playerStart, doorGroups, medalThresholds };
  const path = `stages/${candidate.id}`;
  expectError(await server.put(path, candidate), 400);
  for (const invalid of [
    { kind: 'deflector', orientation: '-' },
    { kind: 'corner', corner: 'north', floor: 0 },
    { kind: 'corner', corner: 'ne', floor: 2 },
    { kind: 'oneWay', direction: 'northeast' },
    { kind: 'switch', group: '' },
    { kind: 'switch', group: 'A', floor: null },
    { kind: 'brake', floor: 2 },
    { kind: 'neutral', extra: true },
  ]) {
    expectError(await server.put(`drafts/${edited.id}`, { ...edited, map: [[invalid]] }), 400);
  }
  expectError(await server.put(`drafts/${edited.id}`, { ...edited, doorGroups: { A: 'open' } }), 400);
  const paired = { ...candidate, map: [[...edited.map[0], portal, { kind: 'brake', floor: 1 }]] };
  assert.deepEqual(await server.put(path, paired), { status: 200, body: paired });
  assert.deepEqual((await server.catalog()).body.stages.find(stage => stage.id === paired.id), paired);
});

test('persists unfinished multi-screen drafts and publishes v3 alongside v2 stages', async (t) => {
  const { draftsDirectory, maps, start } = await setup(t);
  const server = await start();
  const multiDraft = {
    id: multiStage.id,
    worldId: null,
    number: null,
    screens: [
      { id: 'entry', map: [[0, { ...exit, target: { screenId: '', row: 0, column: 0 } }], [portal]] },
      { id: 'hall', map: [] },
    ],
    playerStart: null,
  };
  assert.deepEqual(await server.put(`drafts/${draft.id}`, draft), { status: 200, body: draft });
  assert.deepEqual(await server.put(`drafts/${multiDraft.id}`, multiDraft), { status: 200, body: multiDraft });
  assert.deepEqual(await server.put(`stages/${multiStage.id}`, multiStage), { status: 200, body: multiStage });
  assert.deepEqual(JSON.parse(await readFile(join(draftsDirectory, `${multiDraft.id}.json`), 'utf8')), multiDraft);
  assert.deepEqual(JSON.parse(await readFile(join(maps, `${multiStage.id}.json`), 'utf8')), multiStage);
  await server.close();

  const restarted = await start();
  assert.deepEqual(await restarted.catalog(), {
    status: 200,
    body: { worlds: [world, otherWorld], stages: [existingStage, multiStage], drafts: [draft, multiDraft] },
  });
});

test('rejects malformed layouts and exit tiles in legacy stages and drafts', async (t) => {
  const { start } = await setup(t);
  const server = await start();
  const { schemaVersion: _version, ...multiDraft } = multiStage;
  const draftPath = `drafts/${multiDraft.id}`;
  const stagePath = `stages/${multiStage.id}`;
  expectError(await server.put(stagePath, { ...newStage, map: [[0, exit]] }), 400);
  expectError(await server.put(`drafts/${draft.id}`, { ...draft, map: [[0, exit]] }), 400);
  expectError(await server.put(draftPath, multiStage), 400);
  expectError(await server.put(stagePath, multiDraft), 400);
  for (const patch of [
    { map: [[0]] },
    { playerStart: { row: 0, column: 0 } },
    { screens: [{ id: '', map: [[0]] }] },
    { screens: [{ id: 'a'.repeat(25), map: [[0]] }] },
    { screens: [{ id: 'invalid/id', map: [[0]] }] },
    { screens: [{ id: 'entry', map: [[0]], extra: true }] },
    { screens: [multiStage.screens[0], { ...multiStage.screens[1], id: 'entry' }] },
    ...[
      { ...exit, direction: 'northeast' },
      { ...exit, target: { ...exit.target, row: -1 } },
      { ...exit, target: { ...exit.target, screenId: 'invalid/id' } },
      { ...exit, target: { ...exit.target, extra: true } },
      { ...exit, extra: true },
    ].map((tile) => ({ screens: [{ id: 'entry', map: [[0, tile]] }] })),
  ]) {
    expectError(await server.put(draftPath, { ...multiDraft, ...patch }), 400);
    expectError(await server.put(stagePath, { ...multiStage, ...patch }), 400);
  }
  assert.deepEqual((await server.catalog()).body, {
    worlds: [world, otherWorld], stages: [existingStage], drafts: [],
  });
});

test('rejects invalid multi-screen starts, maps, links and portal pairs at publication', async (t) => {
  const { start } = await setup(t);
  const server = await start();
  const [entry, hall] = multiStage.screens;
  const withExit = (tile) => [{ ...entry, map: [[0, tile], entry.map[1]] }, hall];
  for (const [patch, errorPattern] of [
    [{ screens: [] }, /pelo menos uma tela/],
    [{ screens: [entry, { ...hall, map: [[0], [0, 0]] }] }, /retangular/],
    [{ playerStart: { ...multiStage.playerStart, screenId: 'missing' } }, /posição inicial/],
    [{ playerStart: { ...multiStage.playerStart, column: 1 } }, /posição inicial/],
    [{ screens: [{ ...entry, map: [[0, exit], [portal, 0]] }, { ...hall, map: [[portal], [0]] }] }, /portais blue/],
    [{ screens: withExit({ ...exit, direction: 'left' }) }, /borda indicada/],
    ...['', 'missing', 'entry'].map((screenId) => [
      { screens: withExit({ ...exit, target: { ...exit.target, screenId } }) },
      /outra tela/,
    ]),
    ...[{ row: 0, column: 0 }, { column: 1 }, { row: 3 }].map((coordinates) => [
      { screens: withExit({ ...exit, target: { ...exit.target, ...coordinates } }) },
      /borda oposta/,
    ]),
  ]) {
    const stage = { ...multiStage, ...patch };
    const response = await server.put(`stages/${stage.id}`, stage);
    expectError(response, 400);
    assert.match(response.body.error, errorPattern);
    assert.equal(response.body.error, validateScreens(stage.screens, stage.playerStart));
  }
  assert.deepEqual((await server.catalog()).body.stages, [existingStage]);
});
