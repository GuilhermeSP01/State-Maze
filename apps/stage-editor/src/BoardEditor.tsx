import { useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import type { SpecialFloor, SpecialTile, Tile } from '@state-maze/stages';
import { isGroup, isStartTile, isTile, portalGroups } from '@state-maze/stages/tiles';
import { isDoorOpen } from '@state-maze/game-core';
import { groupColor, tileAppearance, tileMark } from '@state-maze/game-core/tileAppearance';
import { mapWidth, resizeMap, specialNames, tileNames, type Draft } from './editor';

type GroupBrush = 'portal' | 'switch' | 'door';
type Brush = Tile | 'start' | 'corner' | 'brake' | GroupBrush;
type CornerTile = Extract<SpecialTile, { kind: 'corner' }>;
const tiles = [0, 1, 2] as const;
const specialBrushes: SpecialTile[] = [
  { kind: 'neutral' },
  { kind: 'deflector', orientation: '/' }, { kind: 'deflector', orientation: '\\' },
  { kind: 'oneWay', direction: 'up' }, { kind: 'oneWay', direction: 'right' },
  { kind: 'oneWay', direction: 'down' }, { kind: 'oneWay', direction: 'left' },
];
const groupBrushes: GroupBrush[] = ['portal', 'switch', 'door'];
const cornerNames = {
  nw: 'Superior esquerdo',
  ne: 'Superior direito',
  se: 'Inferior direito',
  sw: 'Inferior esquerdo',
} satisfies Record<CornerTile['corner'], string>;
const floorNames = { neutral: 'Neutro', 0: 'Apagado', 1: 'Aceso' } satisfies Record<SpecialFloor, string>;

export function tileDescription(tile: Tile, doors: Draft['doorGroups'] = {}) {
  if (typeof tile === 'number') return tileNames[tile];
  const label = specialNames[tile.kind];
  if (tile.kind === 'door') return `${label} ${tile.group}, ${isDoorOpen(doors, tile.group) ? 'aberta' : 'fechada'}`;
  if (tile.kind === 'brake' || tile.kind === 'switch') {
    const name = tile.kind === 'switch' ? `${label} ${tile.group}` : label;
    return `${name}, piso ${floorNames[tile.floor ?? 'neutral'].toLowerCase()}`;
  }
  if ('group' in tile) return `${label} ${tile.group}`;
  if (tile.kind === 'corner') return `${label}, parede no canto ${cornerNames[tile.corner].toLowerCase()}, piso ${floorNames[tile.floor].toLowerCase()}`;
  if (tile.kind === 'deflector' || tile.kind === 'oneWay') return `${label} ${tileMark(tile)}`;
  return label;
}

export function BoardEditor({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const { map, playerStart, doorGroups = {} } = draft;
  const portals = portalGroups(map);
  const unpaired = [...portals].filter(([, positions]) => positions.length !== 2);
  const linkedGroups = [...new Set(map.flatMap(row => row.flatMap(tile =>
    typeof tile === 'object' && (tile?.kind === 'door' || tile?.kind === 'switch') ? [tile.group] : [],
  )))].sort();
  const width = mapWidth(map);
  const [rows, setRows] = useState(String(map.length || 1));
  const [columns, setColumns] = useState(String(width || 1));
  const [brush, setBrush] = useState<Brush>(0);
  const [cornerBrush, setCornerBrush] = useState<CornerTile>({ kind: 'corner', corner: 'ne', floor: 'neutral' });
  const [brakeFloor, setBrakeFloor] = useState<SpecialFloor>('neutral');
  const [switchFloor, setSwitchFloor] = useState<SpecialFloor>('neutral');
  const [group, setGroup] = useState('A');
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState({ row: 0, column: 0 });
  const activeRow = Math.min(cursor.row, map.length - 1);
  const activeColumn = Math.min(cursor.column, width - 1);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let nextRow = row;
    let nextColumn = column;
    switch (event.key) {
      case 'ArrowUp': nextRow = Math.max(0, row - 1); break;
      case 'ArrowDown': nextRow = Math.min(map.length - 1, row + 1); break;
      case 'ArrowLeft': nextColumn = Math.max(0, column - 1); break;
      case 'ArrowRight': nextColumn = Math.min(width - 1, column + 1); break;
      default: return;
    }
    event.preventDefault();
    const next = event.currentTarget.parentElement?.children[nextRow * width + nextColumn];
    if (next instanceof HTMLButtonElement) next.focus();
  }

  function resize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resized = resizeMap(map, Number(rows), Number(columns));
    const start = playerStart && isStartTile(resized[playerStart.row]?.[playerStart.column])
      ? playerStart : null;
    setCursor({ row: Math.min(cursor.row, resized.length - 1), column: Math.min(cursor.column, mapWidth(resized) - 1) });
    setError('');
    onChange({ ...draft, map: resized, playerStart: start });
  }

  function paint(row: number, column: number) {
    setError('');
    if (brush === 'start') {
      if (!isStartTile(map[row]?.[column])) {
        setError('Escolha um piso comum ou neutro para marcar a posição inicial.');
        return;
      }
      onChange({ ...draft, playerStart: { row, column } });
      return;
    }
    if (typeof brush === 'string' && brush !== 'corner' && brush !== 'brake' && !isGroup(group)) {
      setError('Use de 1 a 24 letras, números, hífens ou sublinhados para identificar o grupo.');
      return;
    }
    let tile: Tile;
    if (brush === 'corner') tile = cornerBrush;
    else if (brush === 'brake') tile = { kind: 'brake', floor: brakeFloor };
    else if (brush === 'switch') tile = { kind: 'switch', group, floor: switchFloor };
    else tile = typeof brush === 'string' ? { kind: brush, group } : brush;
    const updated = map.map((line, index) => {
      if (index !== row) return line;
      const copy = Array.from({ length: Math.max(line.length, column + 1) }, (_, cell) => line[cell] ?? 0);
      copy[column] = tile;
      return copy;
    });
    const atStart = playerStart?.row === row && playerStart.column === column;
    onChange({ ...draft, map: updated, playerStart: !isStartTile(tile) && atStart ? null : playerStart });
  }

  return (
    <section className="board-editor" aria-label="Editor da grade">
      <div className="section-heading">
        <h2>Grade</h2>
        <span>{map.length} × {width}</span>
      </div>
      <div className="board-setup">
        <form className="dimensions" onSubmit={resize}>
          <label>Linhas<input type="number" min="1" max="100" required value={rows} onChange={event => setRows(event.target.value)} /></label>
          <label>Colunas<input type="number" min="1" max="100" required value={columns} onChange={event => setColumns(event.target.value)} /></label>
          <button type="submit">Redimensionar</button>
        </form>
      </div>
      <div className="palette" role="group" aria-label="Paleta de peças">
        {tiles.map(tile => (
          <button key={tile} type="button" aria-pressed={brush === tile} onClick={() => setBrush(tile)}>
            <span className={`swatch tile-${tile}`} aria-hidden="true" />
            {tileNames[tile]}
          </button>
        ))}
        <button type="button" aria-pressed={brush === 'corner'} onClick={() => setBrush('corner')}>
          <TileSwatch tile={cornerBrush} />
          Canto diagonal
        </button>
        <button type="button" aria-pressed={brush === 'brake'} onClick={() => setBrush('brake')}>
          <TileSwatch tile={{ kind: 'brake', floor: brakeFloor }} />
          {specialNames.brake}
        </button>
        {specialBrushes.map(tile => (
          <button key={tileDescription(tile)} type="button" aria-pressed={brush === tile} onClick={() => setBrush(tile)}>
            <TileSwatch tile={tile} />
            {tileDescription(tile)}
          </button>
        ))}
        {groupBrushes.map(kind => (
          <button key={kind} type="button" aria-pressed={brush === kind} onClick={() => setBrush(kind)}>
            <TileSwatch tile={kind === 'switch' ? { kind, group, floor: switchFloor } : { kind, group }} />
            {specialNames[kind]}
          </button>
        ))}
        <button type="button" aria-pressed={brush === 'start'} onClick={() => setBrush('start')}>
          <span className="start-marker" aria-hidden="true" />
          Posição inicial
        </button>
      </div>
      {brush === 'corner' && (
        <fieldset className="corner-settings">
          <legend>Canto diagonal</legend>
          <label>Canto da parede
            <select value={cornerBrush.corner} onChange={event => setCornerBrush({
              ...cornerBrush, corner: event.target.value as CornerTile['corner'],
            })}>
              {Object.entries(cornerNames).map(([corner, name]) => <option key={corner} value={corner}>{name}</option>)}
            </select>
          </label>
          <FloorSelect value={cornerBrush.floor} onChange={floor => setCornerBrush({ ...cornerBrush, floor })} />
        </fieldset>
      )}
      {typeof brush === 'string' && brush !== 'start' && brush !== 'corner' && brush !== 'brake' && (
        <label>Grupo <input value={group} maxLength={24} onChange={event => { setGroup(event.target.value); setError(''); }} /></label>
      )}
      {brush === 'brake' && <FloorSelect value={brakeFloor} onChange={setBrakeFloor} />}
      {brush === 'switch' && <FloorSelect value={switchFloor} onChange={setSwitchFloor} />}
      {linkedGroups.length > 0 && (
        <fieldset className="door-settings">
          <legend>Portas abertas no início</legend>
          {linkedGroups.map(id => (
            <label key={id}><input type="checkbox" checked={isDoorOpen(doorGroups, id)} onChange={event =>
              onChange({ ...draft, doorGroups: { ...doorGroups, [id]: event.target.checked } })
            } /> {id}</label>
          ))}
        </fieldset>
      )}
      {unpaired.length > 0 && (
        <p className="message error" role="status">Cada grupo de portais precisa de duas peças. {unpaired.map(([id, positions]) =>
          `${id} (${positions.length}/2)`).join(', ')}</p>
      )}
      {error && <p className="message error" role="alert">{error}</p>}
      {width > 0 && <p className="hint" id="board-instructions">Use as setas para navegar pela grade e Enter ou Espaço para aplicar a ferramenta.</p>}
      <div className="board-scroll">
        {width ? (
          <div className="board" role="group" aria-label="Células da fase" aria-describedby="board-instructions" style={{ gridTemplateColumns: `repeat(${width}, var(--cell-size))` }}>
            {map.flatMap((line, row) => Array.from({ length: width }, (_, column) => {
              const tile = line[column];
              const label = isTile(tile) ? tileDescription(tile, doorGroups) : column < line.length ? 'Peça inválida' : 'Célula ausente';
              const special = isTile(tile) && typeof tile === 'object' ? tile : null;
              const invalidPair = special?.kind === 'portal' && portals.get(special.group)?.length !== 2;
              const atStart = playerStart?.row === row && playerStart.column === column;
              return (
                <button
                  type="button"
                  key={`${row}:${column}`}
                  className={`cell tile-${special?.kind ?? (typeof tile === 'number' ? tile : 'unknown')}`}
                  data-unpaired={invalidPair || undefined}
                  aria-label={`Linha ${row + 1}, coluna ${column + 1}, ${label}${invalidPair ? ', grupo de portal incompleto ou excedente' : ''}${atStart ? ', posição inicial' : ''}`}
                  tabIndex={row === activeRow && column === activeColumn ? 0 : -1}
                  onFocus={() => setCursor({ row, column })}
                  onKeyDown={event => moveFocus(event, row, column)}
                  onClick={() => paint(row, column)}
                >
                  {special && <SpecialTileSurface tile={special} doors={doorGroups} />}
                  {atStart && <span className="start-marker" aria-hidden="true" />}
                </button>
              );
            }))}
          </div>
        ) : <p>Defina as dimensões para criar a grade.</p>}
      </div>
      {playerStart && (
        <div className="start-details">
          <span>Início na linha {playerStart.row + 1}, coluna {playerStart.column + 1}</span>
          <button type="button" onClick={() => onChange({ ...draft, playerStart: null })}>Remover início</button>
        </div>
      )}
    </section>
  );
}

function FloorSelect({ value, onChange }: { value: SpecialFloor; onChange: (floor: SpecialFloor) => void }) {
  return (
    <label>Estado inicial do piso
      <select value={value} onChange={event =>
        onChange(event.target.value === 'neutral' ? 'neutral' : event.target.value === '1' ? 1 : 0)
      }>
        {(['neutral', 0, 1] as const).map(floor => <option key={floor} value={floor}>{floorNames[floor]}</option>)}
      </select>
    </label>
  );
}

function TileSwatch({ tile }: { tile: SpecialTile }) {
  return <span className="swatch"><SpecialTileSurface tile={tile} /></span>;
}

export function SpecialTileSurface({ tile, doors }: { tile: SpecialTile; doors?: Draft['doorGroups'] }) {
  const group = 'group' in tile ? tile.group : undefined;
  return (
    <span
      className="special-tile"
      aria-hidden="true"
      {...tileAppearance(tile, doors)}
      style={group ? { '--tile-group-color': groupColor(group) } as CSSProperties : undefined}
    >
      {group && <small className="special-tile-group">{group}</small>}
      {tile.kind === 'deflector' && <span className="special-tile-legacy">{tile.orientation}</span>}
    </span>
  );
}
