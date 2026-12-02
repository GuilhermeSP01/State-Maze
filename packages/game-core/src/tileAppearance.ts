import type { Direction, DoorGroups, SpecialTile } from '@state-maze/stages';
import { isDoorOpen } from './index';

export const arrows: Record<Direction, string> = { up: '↑', down: '↓', left: '←', right: '→' };

export const cornerMarks = { nw: '◤', ne: '◥', se: '◢', sw: '◣' } as const;

export function tileAppearance(tile: SpecialTile, doors: DoorGroups = {}) {
  return {
    'data-kind': tile.kind,
    'data-corner': tile.kind === 'corner' ? tile.corner : undefined,
    'data-floor': tile.kind === 'corner' || tile.kind === 'brake' || tile.kind === 'switch' ? (tile.floor ?? 'neutral') : undefined,
    'data-direction': tile.kind === 'oneWay' || tile.kind === 'exit' ? tile.direction : undefined,
    'data-open': tile.kind === 'door' || tile.kind === 'switch' ? String(isDoorOpen(doors, tile.group)) : undefined,
  };
}

export function tileMark(tile: SpecialTile, doors: DoorGroups = {}) {
  switch (tile.kind) {
    case 'neutral': return '·';
    case 'brake': return '■';
    case 'deflector': return tile.orientation;
    case 'corner': return cornerMarks[tile.corner];
    case 'oneWay':
    case 'exit': return arrows[tile.direction];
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
