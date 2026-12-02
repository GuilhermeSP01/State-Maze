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
  | { readonly kind: 'corner'; readonly corner: WallCorner; readonly floor: SpecialFloor }
  | { readonly kind: 'exit'; readonly direction: Direction; readonly target: ScreenPosition };

/** 0: floor off; 1: floor on; 2: wall. */
export type Tile = 0 | 1 | 2 | SpecialTile;

/** true means open. Unlisted groups start closed. */
export type DoorGroups = Readonly<Record<string, boolean>>;

/** Zero-based coordinates in the map. */
export type Position = {
  readonly row: number;
  readonly column: number;
};

export type ScreenPosition = Position & { readonly screenId: string };

export type ScreenDefinition = {
  readonly id: string;
  readonly map: readonly (readonly Tile[])[];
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
type StageMetadata = {
  readonly id: string;
  readonly worldId: string;
  readonly number: number;
  readonly doorGroups?: DoorGroups;
  /** Inclusive move limits. Gold must be at most silver when both are set. */
  readonly medalThresholds?: {
    readonly gold?: number;
    readonly silver?: number;
  };
};

export type SingleScreenStage = StageMetadata & {
  readonly schemaVersion: 2;
  readonly map: readonly (readonly Tile[])[];
  readonly playerStart: Position;
};

export type MultiScreenStage = StageMetadata & {
  readonly schemaVersion: 3;
  readonly screens: readonly ScreenDefinition[];
  readonly playerStart: ScreenPosition;
};

export type StageDefinition = SingleScreenStage | MultiScreenStage;
