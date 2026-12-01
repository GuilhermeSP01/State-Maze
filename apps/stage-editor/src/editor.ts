import { isDoorGroups, isStartTile, isTile, portalGroups } from '@state-maze/stages/tiles';
import type { DoorGroups, SpecialTile, Position, StageDefinition, Tile, WorldDefinition } from '@state-maze/stages';

export type Draft = {
  id: string;
  worldId: string | null;
  number: number | null;
  map: Tile[][];
  playerStart: Position | null;
  doorGroups?: DoorGroups;
  medalThresholds?: StageDefinition['medalThresholds'];
};

export type Catalog = {
  worlds: WorldDefinition[];
  stages: StageDefinition[];
  drafts: Draft[];
};

export const tileNames: Record<0 | 1 | 2, string> = {
  0: 'Piso apagado',
  1: 'Piso aceso',
  2: 'Parede',
};

export const specialNames: Record<SpecialTile['kind'], string> = {
  neutral: 'Piso neutro',
  brake: 'Freio',
  portal: 'Portal',
  deflector: 'Defletor',
  corner: 'Canto diagonal',
  oneWay: 'Mão única',
  switch: 'Interruptor',
  door: 'Porta',
};

export function resizeMap(map: Tile[][], rows: number, columns: number): Tile[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => map[row]?.[column] ?? 0),
  );
}

export function newDraft(): Draft {
  return {
    id: crypto.randomUUID(),
    worldId: null,
    number: null,
    map: resizeMap([], 6, 8),
    playerStart: null,
  };
}

export function toDraft(stage: StageDefinition): Draft {
  const { schemaVersion: _schemaVersion, ...draft } = stage;
  return { ...draft, map: stage.map.map(row => [...row]) };
}

export function mapWidth(map: Tile[][]): number {
  return map.reduce((width, row) => Math.max(width, row.length), 0);
}

export function playtestError({ map, playerStart, doorGroups }: Draft): string | null {
  const width = map[0]?.length ?? 0;
  if (!width || map.some(row => row.length !== width)) {
    return 'A grade precisa ser retangular e ter pelo menos uma célula.';
  }
  if (map.some(row => row.some(tile => !isTile(tile)))) {
    return 'A grade contém peças inválidas. Substitua-as usando a paleta.';
  }
  if (doorGroups !== undefined && !isDoorGroups(doorGroups)) {
    return 'A configuração inicial das portas é inválida.';
  }
  const unpaired = [...portalGroups(map)].filter(([, positions]) => positions.length !== 2);
  if (unpaired.length) {
    return `Cada grupo de portais precisa de duas peças. Confira: ${unpaired.map(([group]) => group).join(', ')}.`;
  }
  if (!playerStart) return 'Marque a posição inicial em um piso.';
  const { row, column } = playerStart;
  if (
    !Number.isInteger(row) || !Number.isInteger(column) ||
    !isStartTile(map[row]?.[column])
  ) {
    return 'A posição inicial precisa estar em um piso dentro da grade.';
  }
  return null;
}

export function validNumber(number: number | null): number is number {
  return number !== null && Number.isSafeInteger(number) && number > 0;
}

export function medalThresholdsError({ medalThresholds }: Draft): string | null {
  const { gold, silver } = medalThresholds ?? {};
  if ([gold, silver].some(limit => limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0))) {
    return 'Os limites de medalha devem ser números inteiros não negativos.';
  }
  if (gold !== undefined && silver !== undefined && gold > silver) {
    return 'O limite de ouro deve ser menor ou igual ao de prata.';
  }
  return null;
}

export function makeStage(
  draft: Draft,
  playerStart: Position,
  worldId: string,
  number: number,
): StageDefinition {
  const { id, map, doorGroups, medalThresholds } = draft;
  return {
    schemaVersion: 2, id, map, playerStart, worldId, number,
    ...(doorGroups && { doorGroups }),
    ...(medalThresholds && { medalThresholds }),
  };
}

export function worldTitle(world: WorldDefinition): string {
  return world.title['pt-BR'] ?? world.title.pt ?? world.title.en;
}

async function request<T>(path: string, fallback: string, body?: Draft | StageDefinition): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/editor/' + path, body === undefined ? undefined : {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Não foi possível conectar ao serviço do editor.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    if (response.status === 409) {
      throw new Error('Já existe uma fase com esse número no mundo selecionado.');
    }
    throw new Error(typeof data?.error === 'string' && data.error ? data.error : fallback);
  }
  return data as T;
}

export const loadCatalog = () => request<Catalog>('catalog', 'Não foi possível carregar o catálogo.');
export const saveDraft = (draft: Draft) =>
  request<Draft>('drafts/' + encodeURIComponent(draft.id), 'Não foi possível salvar o rascunho.', draft);
export const publishStage = (stage: StageDefinition) =>
  request<StageDefinition>('stages/' + encodeURIComponent(stage.id), 'Não foi possível publicar a fase.', stage);
