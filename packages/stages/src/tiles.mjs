const oppositeDirections = new Map([
  ['up', 'down'],
  ['down', 'up'],
  ['left', 'right'],
  ['right', 'left'],
]);

export function isGroup(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(value);
}

export function isDoorGroups(value) {
  return isRecord(value) && Object.entries(value).every(
    ([group, open]) => isGroup(group) && typeof open === 'boolean',
  );
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isExitTarget(value) {
  return isRecord(value) && Object.keys(value).length === 3
    && Object.hasOwn(value, 'screenId') && (value.screenId === '' || isGroup(value.screenId))
    && Object.hasOwn(value, 'row') && Number.isSafeInteger(value.row) && value.row >= 0
    && Object.hasOwn(value, 'column') && Number.isSafeInteger(value.column) && value.column >= 0;
}

export function isTile(tile) {
  if (tile === 0 || tile === 1 || tile === 2) return true;
  if (!isRecord(tile) || !Object.hasOwn(tile, 'kind')) return false;
  const fields = Object.keys(tile).length;
  const hasFloor = Object.hasOwn(tile, 'floor');
  const validFloor = hasFloor && ['neutral', 0, 1].includes(tile.floor);
  switch (tile.kind) {
    case 'neutral':
      return fields === 1;
    case 'brake':
      return hasFloor ? fields === 2 && validFloor : fields === 1;
    case 'switch':
      return fields === (hasFloor ? 3 : 2) && Object.hasOwn(tile, 'group') && isGroup(tile.group)
        && (!hasFloor || validFloor);
    case 'portal':
    case 'door':
      return fields === 2 && Object.hasOwn(tile, 'group') && isGroup(tile.group);
    case 'deflector':
      return fields === 2 && Object.hasOwn(tile, 'orientation') && ['/', '\\'].includes(tile.orientation);
    case 'oneWay':
      return fields === 2 && Object.hasOwn(tile, 'direction') && oppositeDirections.has(tile.direction);
    case 'exit':
      return fields === 3 && Object.hasOwn(tile, 'direction') && oppositeDirections.has(tile.direction)
        && Object.hasOwn(tile, 'target') && isExitTarget(tile.target);
    case 'corner':
      return fields === 3 && Object.hasOwn(tile, 'corner') && ['nw', 'ne', 'sw', 'se'].includes(tile.corner)
        && validFloor;
    default:
      return false;
  }
}

export function isStartTile(tile) {
  return tile === 0 || tile === 1 || tile?.kind === 'neutral';
}

export function portalGroups(map) {
  const groups = new Map();
  map.forEach((line, row) => line.forEach((tile, column) => {
    if (tile?.kind !== 'portal') return;
    const positions = groups.get(tile.group) ?? [];
    positions.push({ row, column });
    groups.set(tile.group, positions);
  }));
  return groups;
}

function isOnEdge(map, row, column, direction) {
  switch (direction) {
    case 'up': return row === 0;
    case 'down': return row === map.length - 1;
    case 'left': return column === 0;
    case 'right': return column === map[0].length - 1;
    default: return false;
  }
}

export function validateScreens(screens, playerStart) {
  if (screens.length === 0) return 'A fase deve ter pelo menos uma tela.';

  const maps = new Map();
  for (const { id, map } of screens) {
    if (!isGroup(id)) {
      return 'O identificador de cada tela deve ter de 1 a 24 letras, números, hífens ou sublinhados.';
    }
    if (maps.has(id)) return `O identificador de tela ${id} está duplicado.`;
    const width = map[0]?.length;
    if (!width || map.some((row) => row.length !== width)) {
      return `O mapa da tela ${id} deve ser retangular e ter pelo menos uma célula.`;
    }
    maps.set(id, map);
  }

  const startMap = playerStart && maps.get(playerStart.screenId);
  if (!startMap || !isStartTile(startMap[playerStart.row]?.[playerStart.column])) {
    return 'A posição inicial deve estar em um piso comum ou neutro dentro de uma tela da fase.';
  }

  for (const [id, map] of maps) {
    for (const [group, positions] of portalGroups(map)) {
      if (positions.length !== 2) {
        return `O grupo de portais ${group} na tela ${id} precisa ter exatamente duas peças.`;
      }
    }
    for (const [row, line] of map.entries()) {
      for (const [column, tile] of line.entries()) {
        if (tile?.kind !== 'exit') continue;
        if (!isOnEdge(map, row, column, tile.direction)) {
          return `A saída na tela ${id} deve estar na borda indicada pela direção.`;
        }

        const { screenId, row: targetRow, column: targetColumn } = tile.target;
        const targetMap = maps.get(screenId);
        if (!targetMap || screenId === id) {
          return `A saída na tela ${id} deve apontar para outra tela da fase.`;
        }
        if (!isStartTile(targetMap[targetRow]?.[targetColumn])
          || !isOnEdge(targetMap, targetRow, targetColumn, oppositeDirections.get(tile.direction))) {
          return `A saída na tela ${id} deve chegar a um piso comum ou neutro na borda oposta da tela ${screenId}.`;
        }
      }
    }
  }

  return null;
}
