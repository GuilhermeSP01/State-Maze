import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isUuid, RequestError, validateDraft, validateStage, validateWorld } from './validation.mjs';

async function checkDirectory(directory) {
  if (await realpath(directory) !== directory) {
    throw new Error(`Diretório de dados redirecionado: ${directory}`);
  }
}

async function readDefinitions(directory, validate, { optional = false } = {}) {
  let entries;
  try {
    await checkDirectory(directory);
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (optional && error.code === 'ENOENT') return [];
    throw error;
  }

  const definitions = [];
  const ids = new Set();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.name.endsWith('.json')) continue;
    const id = entry.name.slice(0, -5);
    if (!entry.isFile() || !isUuid(id) || ids.has(id.toLowerCase())) {
      throw new Error(`Arquivo de dados inválido ou duplicado: ${join(directory, entry.name)}`);
    }
    const file = await open(join(directory, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const value = JSON.parse(await file.readFile('utf8'));
      validate(value, id);
      definitions.push(value);
      ids.add(id.toLowerCase());
    } catch (error) {
      throw new Error(`Falha ao ler ${join(directory, entry.name)}`, { cause: error });
    } finally {
      await file.close();
    }
  }
  return definitions;
}

async function writeDefinition(directory, definition, { createOnly = false } = {}) {
  await checkDirectory(directory);
  const temporary = join(directory, `.${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx');
  try {
    try {
      await file.writeFile(`${JSON.stringify(definition, null, 2)}\n`);
      await file.sync();
    } finally {
      await file.close();
    }
    const destination = join(directory, `${definition.id}.json`);
    if (createOnly) {
      try {
        // Publish the complete file atomically without replacing an existing entry.
        await link(temporary, destination);
      } catch (error) {
        if (error.code === 'EEXIST') {
          throw new RequestError(409, 'Já existe um mundo com esse identificador.');
        }
        throw error;
      }
    } else {
      await rename(temporary, destination);
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

function checkId(definitions, id) {
  if (definitions.some((entry) => entry.id !== id && entry.id.toLowerCase() === id.toLowerCase())) {
    throw new RequestError(409, 'O identificador já existe com outra combinação de maiúsculas e minúsculas.');
  }
}

export function createStorage({ stagesDirectory, draftsDirectory }) {
  const worldsDirectory = resolve(stagesDirectory, 'worlds');
  const mapsDirectory = resolve(stagesDirectory, 'maps');
  draftsDirectory = resolve(draftsDirectory);
  let pendingWrite = Promise.resolve();

  function serializeWrite(write) {
    const result = pendingWrite.then(write);
    pendingWrite = result.catch(() => {});
    return result;
  }

  const readWorlds = () => readDefinitions(worldsDirectory, validateWorld);
  const readStages = () => readDefinitions(mapsDirectory, validateStage);
  const readDrafts = () => readDefinitions(draftsDirectory, validateDraft, { optional: true });

  return {
    async catalog() {
      const [worlds, stages, drafts] = await Promise.all([readWorlds(), readStages(), readDrafts()]);
      return { worlds, stages, drafts };
    },

    saveDraft(draft) {
      return serializeWrite(async () => {
        await mkdir(draftsDirectory, { recursive: true });
        checkId(await readDrafts(), draft.id);
        await writeDefinition(draftsDirectory, draft);
        return draft;
      });
    },

    createWorld(world) {
      return serializeWrite(async () => {
        const worlds = await readWorlds();
        if (worlds.some(({ id }) => id.toLowerCase() === world.id.toLowerCase())) {
          throw new RequestError(409, 'Já existe um mundo com esse identificador.');
        }
        await writeDefinition(worldsDirectory, world, { createOnly: true });
        return world;
      });
    },

    publishStage(stage) {
      return serializeWrite(async () => {
        const [worlds, stages] = await Promise.all([readWorlds(), readStages()]);
        if (!worlds.some((world) => world.id === stage.worldId)) {
          throw new RequestError(400, 'O mundo informado não existe.');
        }
        checkId(stages, stage.id);
        if (stages.some((entry) =>
          entry.id !== stage.id && entry.worldId === stage.worldId && entry.number === stage.number)) {
          throw new RequestError(409, 'Já existe uma fase com esse número neste mundo.');
        }
        await writeDefinition(mapsDirectory, stage);
        return stage;
      });
    },
  };
}
