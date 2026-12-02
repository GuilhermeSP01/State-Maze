export type Direction = 'up' | 'down' | 'left' | 'right';
export type WallCorner = 'nw' | 'ne' | 'sw' | 'se';

export type SpecialFloor = 'neutral' | 0 | 1;

export type SpecialTile =
  | { readonly kind: 'neutral' }
  | { readonly kind: 'brake'; readonly floor?: SpecialFloor }
  | { readonly kind: 'switch'; readonly group: string; readonly floor?: SpecialFloor }
  | { readonly kind: 'portal' | 'door'; readonly group: string }
  | { readonly kind: 'deflector'; readonly orientation: '/' | '\\' }
  | { readonly kind: 'oneWay'; readonly direction: Direction }
  | { readonly kind: 'corner'; readonly corner: WallCorner; readonly floor: SpecialFloor };

/** 0: floor off; 1: floor on; 2: wall. */
export type Tile = 0 | 1 | 2 | SpecialTile;

/** true means open. Unlisted groups start closed. */
export type DoorGroups = Readonly<Record<string, boolean>>;

/** Zero-based coordinates in the map. */
export type Position = {
  readonly row: number;
  readonly column: number;
};

/** Titles keyed by language code, with English as the fallback. */
export type LocalizedTitle = Readonly<Record<string, string>> & {
  readonly en: string;
};

export type WorldDefinition = {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly title: LocalizedTitle;
};

/** Initial stage data. IDs are UUIDs; stage numbers are local to each world. */
export type StageDefinition = {
  readonly schemaVersion: 2;
  readonly id: string;
  readonly worldId: string;
  readonly number: number;
  readonly map: readonly (readonly Tile[])[];
  readonly playerStart: Position;
  readonly doorGroups?: DoorGroups;
  /** Inclusive move limits. Gold must be at most silver when both are set. */
  readonly medalThresholds?: {
    readonly gold?: number;
    readonly silver?: number;
  };
};
