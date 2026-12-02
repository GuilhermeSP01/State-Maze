import type { StageDefinition } from '@state-maze/stages';

const files = import.meta.glob<StageDefinition>(
  '../../../../packages/stages/maps/*.json',
  { import: 'default' },
);

const loaders = new Map(
  Object.entries(files).map(([path, load]) => [
    path.slice(path.lastIndexOf('/') + 1, -5),
    load,
  ]),
);

export async function loadStage(stageId: string): Promise<StageDefinition | null> {
  const load = loaders.get(stageId);
  return load ? load() : null;
}

type StageSummary = Pick<StageDefinition, 'id' | 'worldId' | 'number'>;
let catalog: Promise<StageSummary[]> | undefined;

export function listStages(): Promise<StageSummary[]> {
  catalog ??= Promise.all([...loaders.values()].map((load) => load()))
    .then(stages => stages.map(({ id, worldId, number }) => ({ id, worldId, number })))
    .catch(error => {
      catalog = undefined;
      throw error;
    });
  return catalog;
}

export function getWorldStages(stages: Awaited<ReturnType<typeof listStages>>, worldId: string) {
  return stages.filter((stage) => stage.worldId === worldId).sort((a, b) => a.number - b.number);
}
