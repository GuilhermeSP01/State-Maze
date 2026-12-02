import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createGameState, planMove, type Direction, type GameState } from '@state-maze/game-core';
import type { StageDefinition } from '@state-maze/stages';
import { directions, type SearchLimits, type SearchProgress, type SearchResult, type SolverMessage } from './solver';
import { SpecialTileSurface, tileDescription } from '../BoardEditor';
import './playtest.css';

const limits: SearchLimits = { maxStates: 30_000, maxMilliseconds: 5_000, maxSolutions: 8 };
const controls = {
  up: { key: 'ArrowUp', icon: '↑', label: 'Cima' },
  down: { key: 'ArrowDown', icon: '↓', label: 'Baixo' },
  left: { key: 'ArrowLeft', icon: '←', label: 'Esquerda' },
  right: { key: 'ArrowRight', icon: '→', label: 'Direita' },
} satisfies Record<Direction, { key: string; icon: string; label: string }>;

type Attempt = { game: GameState; slides: number };
type Search =
  | { status: 'idle' | 'cancelled' | 'error' }
  | { status: 'running'; progress: SearchProgress }
  | SearchResult;

function startAttempt(stage: StageDefinition): Attempt {
  return { game: createGameState(stage), slides: 0 };
}

function slide(attempt: Attempt, direction: Direction): Attempt {
  const next = planMove(attempt.game, direction);
  if (next.path.length === 0 && !next.transition) return attempt;
  return { game: next.state, slides: attempt.slides + 1 };
}

function searchStatus(search: Search): string {
  switch (search.status) {
    case 'running': {
      const { explored, discovered, depth, solutions } = search.progress;
      const progress = `${explored} estados ou caminhos explorados, ${discovered} descobertos, profundidade ${depth}.`;
      return solutions
        ? `Mínimo exato de deslizamentos: ${solutions[0].length}. Buscando alternativas… Soluções encontradas: ${solutions.length}. ${progress}`
        : `Buscando o mínimo… ${progress}`;
    }
    case 'solved': {
      const outcome = {
        exhausted: search.solutions.length === 1 ? 'Única solução sem ciclos.' : 'Busca de alternativas concluída.',
        states: 'Busca de alternativas interrompida pelo limite de estados e caminhos.',
        time: 'Busca de alternativas interrompida pelo limite de tempo.',
        cap: 'Limite de soluções atingido.',
        cancelled: 'Busca de alternativas cancelada.',
      };
      return `Mínimo exato de deslizamentos: ${search.solutions[0].length}. ${outcome[search.alternatives]}`;
    }
    case 'unsolvable':
      return 'Fase insolúvel. Todos os estados alcançáveis foram explorados.';
    case 'inconclusive':
      return search.reason === 'states'
        ? 'Busca inconclusiva. O limite de estados foi atingido.'
        : 'Busca inconclusiva. O limite de tempo foi atingido.';
    case 'cancelled':
      return 'Busca cancelada.';
    case 'error':
      return 'Não foi possível executar a busca.';
    case 'idle':
      return '';
  }
}

export function PlaytestPanel({ stage }: { stage: StageDefinition }) {
  const stageKey = JSON.stringify([
    stage.id, stage.worldId, stage.number, stage.schemaVersion, stage.playerStart,
    stage.schemaVersion === 3 ? stage.screens : stage.map, stage.doorGroups,
  ]);
  return <StagePlaytest key={stageKey} stage={stage} />;
}

function StagePlaytest({ stage }: { stage: StageDefinition }) {
  const [mode, setMode] = useState<'manual' | 'automatic'>('manual');
  const [manual, setManual] = useState(() => startAttempt(stage));
  const [replay, setReplay] = useState(() => startAttempt(stage));
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(0);
  const [search, setSearch] = useState<Search>({ status: 'idle' });
  const workerRef = useRef<Worker | null>(null);
  const moves = search.status === 'solved' ? search.solutions[selected] : undefined;

  useEffect(() => () => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  useEffect(() => {
    if (!playing || mode !== 'automatic' || moves === undefined) return;
    const direction = moves[replay.slides];
    if (direction === undefined) return;
    const timer = setTimeout(() => {
      setReplay(slide(replay, direction));
      if (replay.slides + 1 === moves.length) setPlaying(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [mode, moves, playing, replay]);

  function stopSearch() {
    workerRef.current?.terminate();
    workerRef.current = null;
  }

  function startSearch() {
    stopSearch();
    setPlaying(false);
    setReplay(startAttempt(stage));
    setSelected(0);
    setSearch({ status: 'running', progress: { explored: 0, discovered: 0, depth: 0, solutions: null } });
    try {
      const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const fail = () => {
        if (workerRef.current !== worker) return;
        stopSearch();
        setSearch({ status: 'error' });
      };
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = (event: MessageEvent<SolverMessage>) => {
        if (workerRef.current !== worker) return;
        const message = event.data;
        if (message.type === 'progress') {
          setSearch({ status: 'running', progress: message.progress });
        } else {
          stopSearch();
          setSearch(message.result);
        }
      };
      worker.postMessage({ stage, limits });
    } catch {
      stopSearch();
      setSearch({ status: 'error' });
    }
  }

  function move(direction: Direction) {
    setManual((attempt) => slide(attempt, direction));
  }

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (mode !== 'manual' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const direction = directions.find((candidate) => controls[candidate].key === event.key);
    if (direction === undefined) return;
    event.preventDefault();
    if (!event.repeat) move(direction);
  }

  const { game, slides } = mode === 'manual' ? manual : replay;

  return (
    <section className="stage-playtest" aria-label="Teste da fase" tabIndex={0} onKeyDown={handleKey}>
      <div className="stage-playtest__controls" role="group" aria-label="Modo de teste">
        <button type="button" aria-pressed={mode === 'manual'} onClick={() => {
          setMode('manual');
          setPlaying(false);
        }}>Manual</button>
        <button type="button" aria-pressed={mode === 'automatic'} onClick={() => setMode('automatic')}>
          Automático
        </button>
      </div>

      <div className="stage-playtest__board">
        <table aria-label="Mapa de teste">
          <tbody>
            {game.map.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((tile, column) => {
                  const player = game.player.row === rowIndex && game.player.column === column;
                  const special = typeof tile === 'object';
                  const description = tileDescription(tile, game.doorGroups);
                  return (
                    <td key={column} data-tile={special ? tile.kind : tile} aria-label={player ? `Jogador, ${description}` : description}>
                      {special && <SpecialTileSurface tile={tile} doors={game.doorGroups} />}
                      {player && <span className="stage-playtest__player" aria-hidden="true" />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p role="status">
        {game.screenId && `Tela ativa: ${game.screenId} · `}Deslizamentos: {slides}
        {game.completed && ' · Fase concluída!'}
      </p>
      {mode === 'manual' ? (
        <>
          <p>Use as setas do teclado com o foco no painel ou os botões de direção.</p>
          <div className="stage-playtest__controls" role="group" aria-label="Mover jogador">
            {directions.map((direction) => (
              <button
                key={direction}
                type="button"
                aria-label={controls[direction].label}
                disabled={game.completed}
                onClick={() => move(direction)}
              >
                {controls[direction].icon}
              </button>
            ))}
            <button type="button" onClick={() => setManual(startAttempt(stage))}>Reiniciar tentativa</button>
          </div>
        </>
      ) : (
        <>
          <div className="stage-playtest__controls">
            <button type="button" onClick={startSearch} disabled={search.status === 'running'}>Buscar soluções</button>
            {search.status === 'running' && (
              <button type="button" onClick={() => {
                stopSearch();
                setSearch((current) => {
                  if (current.status !== 'running') return current;
                  const { solutions } = current.progress;
                  return solutions
                    ? { status: 'solved', solutions, alternatives: 'cancelled' }
                    : { status: 'cancelled' };
                });
              }}>Cancelar busca</button>
            )}
          </div>
          <p role="status">{searchStatus(search)}</p>
          {search.status === 'solved' && (
            <div className="stage-playtest__controls stage-playtest__solutions">
              <label>
                Solução
                <select value={selected} onChange={(event) => {
                  setPlaying(false);
                  setReplay(startAttempt(stage));
                  setSelected(Number(event.target.value));
                }}>
                  {search.solutions.map((solution, index) => (
                    <option key={index} value={index}>
                      {index + 1} · {solution.length} {solution.length === 1 ? 'deslizamento' : 'deslizamentos'}
                      {solution.length === search.solutions[0].length ? ' · mínima' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={playing} onClick={() => {
                setReplay(startAttempt(stage));
                setPlaying(true);
              }}>Reproduzir solução selecionada</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
