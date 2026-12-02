import { isDoorGroups, isStartTile, isTile, portalGroups, validateScreens } from '@state-maze/stages/tiles';
import type {
  Direction, DoorGroups, Position, ScreenDefinition, ScreenPosition, SpecialTile, StageDefinition, Tile, WorldDefinition,
} from '@state-maze/stages';

type DraftMetadata = {
  id: string;
  worldId: string | null;
  number: number | null;
  doorGroups?: DoorGroups;
  medalThresholds?: StageDefinition['medalThresholds'];
};

type SingleScreenDraft = DraftMetadata & {
  map: ScreenDefinition['map'];
  playerStart: Position | null;
};

type MultiScreenDraft = DraftMetadata & {
  screens: readonly ScreenDefinition[];
  playerStart: ScreenPosition | null;
};

export type Draft = SingleScreenDraft | MultiScreenDraft;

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
  exit: 'Saída',
};

export const directionNames = {
  up: 'Cima', right: 'Direita', down: 'Baixo', left: 'Esquerda',
} satisfies Record<Direction, string>;

export const oppositeDirection = {
  up: 'down', right: 'left', down: 'up', left: 'right',
} satisfies Record<Direction, Direction>;

export function isOnEdge(map: ScreenDefinition['map'], { row, column }: Position, direction: Direction): boolean {
  switch (direction) {
    case 'up': return row === 0;
    case 'right': return column === (map[0]?.length ?? 0) - 1;
    case 'down': return row === map.length - 1;
    case 'left': return column === 0;
  }
}

export function resizeMap(map: ScreenDefinition['map'], rows: number, columns: number): Tile[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => map[row]?.[column] ?? 0),
  );
}

export function newDraft(): SingleScreenDraft {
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
  return draft;
}

export function addScreen(draft: Draft): MultiScreenDraft {
  const { id, worldId, number, doorGroups, medalThresholds } = draft;
  const firstId = 'tela-1';
  const screens = 'screens' in draft ? draft.screens : [{ id: firstId, map: draft.map }];
  const playerStart = 'screens' in draft
    ? draft.playerStart
    : draft.playerStart && { ...draft.playerStart, screenId: firstId };
  const ids = new Set(screens.map(screen => screen.id));
  let index = screens.length + 1;
  while (ids.has(`tela-${index}`)) index++;
  return {
    id, worldId, number, doorGroups, medalThresholds, playerStart,
    screens: [...screens, { id: `tela-${index}`, map: resizeMap([], 6, 8) }],
  };
}

export function mapWidth(map: ScreenDefinition['map']): number {
  return map.reduce((width, row) => Math.max(width, row.length), 0);
}

export function playtestError(draft: Draft): string | null {
  const { doorGroups } = draft;
  if ('screens' in draft) {
    if (doorGroups !== undefined && !isDoorGroups(doorGroups)) {
      return 'A configuração inicial das portas é inválida.';
    }
    for (const { id, map } of draft.screens) {
      if (map.some(row => row.some(tile => !isTile(tile)))) {
        return `A grade da tela ${id} contém peças inválidas. Substitua-as usando a paleta.`;
      }
    }
    return validateScreens(draft.screens, draft.playerStart);
  }

  const { map, playerStart } = draft;
  const width = map[0]?.length ?? 0;
  if (!width || map.some(row => row.length !== width)) {
    return 'A grade precisa ser retangular e ter pelo menos uma célula.';
  }
  if (map.some(row => row.some(tile => !isTile(tile)))) {
    return 'A grade contém peças inválidas. Substitua-as usando a paleta.';
  }
  if (map.some(row => row.some(tile => typeof tile === 'object' && tile.kind === 'exit'))) {
    return 'Adicione outra tela à fase para usar saídas.';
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
  worldId: string,
  number: number,
): StageDefinition | null {
  if (!draft.playerStart) return null;
  const { id, doorGroups, medalThresholds } = draft;
  const metadata = {
    id, worldId, number,
    ...(doorGroups && { doorGroups }),
    ...(medalThresholds && { medalThresholds }),
  };
  if ('screens' in draft) {
    return { ...metadata, schemaVersion: 3, screens: draft.screens, playerStart: draft.playerStart };
  }
  return { ...metadata, schemaVersion: 2, map: draft.map, playerStart: draft.playerStart };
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
