import type { Position, StageDefinition, Tile, WorldDefinition } from '@state-maze/stages';

export type Draft = {
  id: string;
  worldId: string | null;
  number: number | null;
  map: Tile[][];
  playerStart: Position | null;
};

export type Catalog = {
  worlds: WorldDefinition[];
  stages: StageDefinition[];
  drafts: Draft[];
};

export const tileNames: Record<Tile, string> = {
  0: 'Piso apagado',
  1: 'Piso aceso',
  2: 'Parede',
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
  const { id, worldId, number, map, playerStart } = stage;
  return { id, worldId, number, map: map.map(row => [...row]), playerStart };
}

export function mapWidth(map: Tile[][]): number {
  return map.reduce((width, row) => Math.max(width, row.length), 0);
}

export function isFloor(tile: Tile | undefined): boolean {
  return tile === 0 || tile === 1;
}

export function playtestError({ map, playerStart }: Draft): string | null {
  const width = map[0]?.length ?? 0;
  if (!width || map.some(row => row.length !== width)) {
    return 'A grade precisa ser retangular e ter pelo menos uma célula.';
  }
  if (map.some(row => row.some(tile => !isFloor(tile) && tile !== 2))) {
    return 'A grade contém peças inválidas. Substitua-as usando a paleta.';
  }
  if (!playerStart) return 'Marque a posição inicial em um piso.';
  const { row, column } = playerStart;
  if (
    !Number.isInteger(row) || !Number.isInteger(column) ||
    !isFloor(map[row]?.[column])
  ) {
    return 'A posição inicial precisa estar em um piso dentro da grade.';
  }
  return null;
}

export function validNumber(number: number | null): number is number {
  return number !== null && Number.isSafeInteger(number) && number > 0;
}

export function makeStage(
  draft: Draft,
  playerStart: Position,
  worldId: string,
  number: number,
): StageDefinition {
  return { schemaVersion: 2, id: draft.id, map: draft.map, playerStart, worldId, number };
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
