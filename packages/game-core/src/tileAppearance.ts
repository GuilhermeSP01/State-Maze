import type { Direction, DoorGroups, SpecialTile } from '@state-maze/stages';
import { isDoorOpen } from './index';

export const arrows: Record<Direction, string> = { up: '↑', down: '↓', left: '←', right: '→' };

export function tileMark(tile: SpecialTile, doors: DoorGroups = {}) {
  switch (tile.kind) {
    case 'neutral': return '·';
    case 'brake': return '■';
    case 'deflector': return tile.orientation;
    case 'oneWay': return arrows[tile.direction];
    case 'portal': return '◎';
    case 'switch': return '↻';
    case 'door': return isDoorOpen(doors, tile.group) ? '▯' : '▣';
  }
}

export function groupColor(group: string): string {
  let hue = 0;
  for (const character of group) hue = (hue * 31 + character.charCodeAt(0)) % 360;
  return `hsl(${(hue * 137) % 360} 75% 78%)`;
}
