import { useState, type FormEvent } from 'react';
import type { Tile } from '@state-maze/stages';
import { isFloor, mapWidth, resizeMap, tileNames, type Draft } from './editor';

const tiles: Tile[] = [0, 1, 2];
type Brush = Tile | 'start';

export function BoardEditor({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const { map, playerStart } = draft;
  const width = mapWidth(map);
  const [rows, setRows] = useState(String(map.length || 1));
  const [columns, setColumns] = useState(String(width || 1));
  const [brush, setBrush] = useState<Brush>(0);
  const [error, setError] = useState('');

  function resize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resized = resizeMap(map, Number(rows), Number(columns));
    const start = playerStart && isFloor(resized[playerStart.row]?.[playerStart.column])
      ? playerStart : null;
    setError('');
    onChange({ ...draft, map: resized, playerStart: start });
  }

  function paint(row: number, column: number) {
    setError('');
    if (brush === 'start') {
      if (!isFloor(map[row]?.[column])) {
        setError('Escolha um piso para marcar a posição inicial.');
        return;
      }
      onChange({ ...draft, playerStart: { row, column } });
      return;
    }
    const updated = map.map((line, index) => {
      if (index !== row) return line;
      const copy = Array.from({ length: Math.max(line.length, column + 1) }, (_, cell) => line[cell] ?? 0);
      copy[column] = brush;
      return copy;
    });
    const atStart = playerStart?.row === row && playerStart.column === column;
    onChange({ ...draft, map: updated, playerStart: brush === 2 && atStart ? null : playerStart });
  }

  return (
    <section className="board-editor" aria-label="Editor da grade">
      <div className="section-heading">
        <h2>Grade</h2>
        <span>{map.length} × {width}</span>
      </div>
      <form className="dimensions" onSubmit={resize}>
        <label>Linhas<input type="number" min="1" max="100" required value={rows} onChange={event => setRows(event.target.value)} /></label>
        <label>Colunas<input type="number" min="1" max="100" required value={columns} onChange={event => setColumns(event.target.value)} /></label>
        <button type="submit">Redimensionar</button>
      </form>
      <div className="palette" role="group" aria-label="Paleta de peças">
        {tiles.map(tile => (
          <button key={tile} type="button" aria-pressed={brush === tile} onClick={() => setBrush(tile)}>
            <span className={`swatch tile-${tile}`} aria-hidden="true" />
            {tileNames[tile]}
          </button>
        ))}
        <button type="button" aria-pressed={brush === 'start'} onClick={() => setBrush('start')}>
          <span className="start-marker" aria-hidden="true" />
          Posição inicial
        </button>
      </div>
      {error && <p className="message error" role="alert">{error}</p>}
      <div className="board-scroll">
        {width ? (
          <div className="board" style={{ gridTemplateColumns: `repeat(${width}, var(--cell-size))` }}>
            {map.flatMap((line, row) => Array.from({ length: width }, (_, column) => {
              const tile = line[column];
              const label = tileNames[tile] ?? (column < line.length ? 'Peça inválida' : 'Célula ausente');
              const atStart = playerStart?.row === row && playerStart.column === column;
              return (
                <button
                  type="button"
                  key={`${row}:${column}`}
                  className={`cell tile-${tile}`}
                  aria-label={`Linha ${row + 1}, coluna ${column + 1}, ${label}${atStart ? ', posição inicial' : ''}`}
                  onClick={() => paint(row, column)}
                >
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
