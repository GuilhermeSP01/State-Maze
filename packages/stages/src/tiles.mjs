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
      return fields === 2 && Object.hasOwn(tile, 'direction') && ['up', 'down', 'left', 'right'].includes(tile.direction);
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
