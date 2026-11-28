export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function isUuid(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    && value.length === 36;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasFields(value, fields) {
  return isRecord(value)
    && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field));
}

function isPosition(value) {
  return hasFields(value, ['row', 'column'])
    && Number.isSafeInteger(value.row) && value.row >= 0
    && Number.isSafeInteger(value.column) && value.column >= 0;
}

function isMap(value) {
  return Array.isArray(value) && value.every((row) =>
    Array.isArray(row) && row.every((tile) => tile === 0 || tile === 1 || tile === 2));
}

function isStageNumber(value) {
  return Number.isSafeInteger(value) && value > 0;
}

const draftFields = ['id', 'worldId', 'number', 'map', 'playerStart'];

export function validateDraft(value, id) {
  if (!hasFields(value, draftFields) || value.id !== id
    || (value.worldId !== null && !isUuid(value.worldId))
    || (value.number !== null && !isStageNumber(value.number))
    || !isMap(value.map)
    || (value.playerStart !== null && !isPosition(value.playerStart))) {
    throw new RequestError(400, 'Rascunho inválido ou identificador diferente do informado na URL.');
  }
}

// Keep these field checks aligned with packages/stages/stage.schema.json.
export function validateStage(value, id) {
  if (!hasFields(value, ['schemaVersion', ...draftFields]) || value.schemaVersion !== 2
    || value.id !== id || !isUuid(value.worldId) || !isStageNumber(value.number)
    || !isMap(value.map) || !isPosition(value.playerStart)) {
    throw new RequestError(400, 'Fase inválida ou identificador diferente do informado na URL.');
  }

  const width = value.map[0]?.length;
  if (!width || value.map.some((row) => row.length !== width)) {
    throw new RequestError(400, 'O mapa deve ser retangular e ter pelo menos uma célula.');
  }

  const { row, column } = value.playerStart;
  const tile = value.map[row]?.[column];
  if (tile !== 0 && tile !== 1) {
    throw new RequestError(400, 'A posição inicial deve estar em um piso dentro do mapa.');
  }
}

// Keep these field checks aligned with packages/stages/world.schema.json.
export function validateWorld(value, id) {
  if (!hasFields(value, ['schemaVersion', 'id', 'title']) || value.schemaVersion !== 1
    || value.id !== id || !isUuid(value.id) || !isRecord(value.title) || !Object.hasOwn(value.title, 'en')
    || !Object.values(value.title).every((title) => typeof title === 'string' && title.length > 0)) {
    throw new RequestError(400, 'Definição de mundo inválida ou identificador diferente do informado na URL.');
  }
}
