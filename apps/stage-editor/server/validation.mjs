import { isDoorGroups, isGroup, isStartTile, isTile, portalGroups, validateScreens } from '@state-maze/stages/tiles';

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

function hasFields(value, fields, optional = []) {
  return isRecord(value)
    && fields.every((field) => Object.hasOwn(value, field))
    && Object.keys(value).every((field) => fields.includes(field) || optional.includes(field));
}

function hasCoordinates(value) {
  return Number.isSafeInteger(value.row) && value.row >= 0
    && Number.isSafeInteger(value.column) && value.column >= 0;
}

function isPosition(value) {
  return hasFields(value, ['row', 'column']) && hasCoordinates(value);
}

function isScreenPosition(value) {
  return hasFields(value, ['screenId', 'row', 'column']) && isGroup(value.screenId) && hasCoordinates(value);
}

function isMap(value, validateTile = isTile) {
  return Array.isArray(value) && value.every((row) =>
    Array.isArray(row) && row.every(validateTile));
}

function isSingleScreenMap(value) {
  return isMap(value, (tile) => isTile(tile) && tile?.kind !== 'exit');
}

function isScreens(value) {
  return Array.isArray(value) && value.every((screen) =>
    hasFields(screen, ['id', 'map']) && isGroup(screen.id) && isMap(screen.map));
}

function hasStageLayout(value, multiScreen, allowMissingStart) {
  const validLayout = multiScreen ? isScreens(value.screens) : isSingleScreenMap(value.map);
  const isPlayerStart = multiScreen ? isScreenPosition : isPosition;
  return validLayout && ((allowMissingStart && value.playerStart === null) || isPlayerStart(value.playerStart));
}

function isStageNumber(value) {
  return Number.isSafeInteger(value) && value > 0;
}

const stageFields = ['id', 'worldId', 'number', 'playerStart'];
const optionalStageFields = ['doorGroups', 'medalThresholds'];

function validInitialDoors(value) {
  return !Object.hasOwn(value, 'doorGroups') || isDoorGroups(value.doorGroups);
}

function validateMedalThresholds(value) {
  if (!Object.hasOwn(value, 'medalThresholds')) return;
  const limits = value.medalThresholds;
  if (!hasFields(limits, [], ['gold', 'silver'])
    || !Object.values(limits).every(limit => Number.isSafeInteger(limit) && limit >= 0)) {
    throw new RequestError(400, 'Os limites de medalha devem ser números inteiros não negativos.');
  }
  if (limits.gold !== undefined && limits.silver !== undefined && limits.gold > limits.silver) {
    throw new RequestError(400, 'O limite de ouro deve ser menor ou igual ao de prata.');
  }
}

export function validateDraft(value, id) {
  const multiScreen = isRecord(value) && Object.hasOwn(value, 'screens');
  const layoutField = multiScreen ? 'screens' : 'map';
  if (!hasFields(value, [...stageFields, layoutField], optionalStageFields) || value.id !== id
    || (value.worldId !== null && !isUuid(value.worldId))
    || (value.number !== null && !isStageNumber(value.number))
    || !validInitialDoors(value) || !hasStageLayout(value, multiScreen, true)) {
    throw new RequestError(400, 'Rascunho inválido ou identificador diferente do informado na URL.');
  }

  if (multiScreen && new Set(value.screens.map(({ id }) => id)).size !== value.screens.length) {
    throw new RequestError(400, 'O rascunho contém identificadores de tela duplicados.');
  }
  validateMedalThresholds(value);
}

// Keep these field checks aligned with packages/stages/stage.schema.json.
export function validateStage(value, id) {
  const multiScreen = value?.schemaVersion === 3;
  const layoutField = multiScreen ? 'screens' : 'map';
  if (!hasFields(value, ['schemaVersion', ...stageFields, layoutField], optionalStageFields)
    || (!multiScreen && value.schemaVersion !== 2)
    || value.id !== id || !isUuid(value.worldId) || !isStageNumber(value.number)
    || !validInitialDoors(value) || !hasStageLayout(value, multiScreen, false)) {
    throw new RequestError(400, 'Fase inválida ou identificador diferente do informado na URL.');
  }

  validateMedalThresholds(value);

  if (multiScreen) {
    const error = validateScreens(value.screens, value.playerStart);
    if (error) throw new RequestError(400, error);
    return;
  }

  const width = value.map[0]?.length;
  if (!width || value.map.some((row) => row.length !== width)) {
    throw new RequestError(400, 'O mapa deve ser retangular e ter pelo menos uma célula.');
  }

  const { row, column } = value.playerStart;
  const tile = value.map[row]?.[column];
  if (!isStartTile(tile)) {
    throw new RequestError(400, 'A posição inicial deve estar em um piso comum ou neutro dentro do mapa.');
  }
  for (const [group, positions] of portalGroups(value.map)) {
    if (positions.length !== 2) {
      throw new RequestError(400, `O grupo de portais ${group} precisa ter exatamente duas peças.`);
    }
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
