import type { DoorGroups, Position, Tile } from './types';

export function isGroup(value: unknown): value is string;
export function isDoorGroups(value: unknown): value is DoorGroups;
export function isTile(value: unknown): value is Tile;
export function isStartTile(tile: Tile | undefined): boolean;
export function portalGroups(map: readonly (readonly Tile[])[]): Map<string, Position[]>;
