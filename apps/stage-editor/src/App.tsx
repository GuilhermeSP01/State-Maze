import { useEffect, useMemo, useRef, useState } from 'react';
import type { StageDefinition, WorldDefinition } from '@state-maze/stages';
import { BoardEditor } from './BoardEditor';
import { GenerateStageButton } from './generator/GenerateStageButton';
import type { GeneratedStage } from './generator/generateStage';
import { PlaytestPanel } from './playtest/PlaytestPanel';
import { CreateWorldButton } from './worlds/CreateWorldButton';
import {
  loadCatalog, makeStage, medalThresholdsError, newDraft, playtestError, publishStage, saveDraft, toDraft, validNumber,
  worldTitle, type Catalog, type Draft,
} from './editor';

const emptyCatalog: Catalog = { worlds: [], stages: [], drafts: [] };
const temporaryWorldId = '00000000-0000-4000-8000-000000000000';

function upsert<T extends { id: string }>(items: T[], saved: T): T[] {
  return items.some(item => item.id === saved.id)
    ? items.map(item => item.id === saved.id ? saved : item)
    : [...items, saved];
}

export function App() {
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogError, setCatalogError] = useState('');
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [screenId, setScreenId] = useState<string>();
  const [selection, setSelection] = useState('');
  const [dirty, setDirty] = useState(false);
  const [boardKey, setBoardKey] = useState(0);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'stage' | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const inFlight = useRef(false);
  const activeDraftId = useRef(draft.id);

  async function refreshCatalog() {
    setCatalogStatus('loading');
    try {
      setCatalog(await loadCatalog());
      setCatalogStatus('ready');
    } catch (error) {
      setCatalogError((error as Error).message);
      setCatalogStatus('error');
    }
  }

  useEffect(() => { void refreshCatalog(); }, []);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const mapError = playtestError(draft);
  const medalsError = medalThresholdsError(draft);
  const world = catalog.worlds.find(item => item.id === draft.worldId);
  const publicationError = medalsError ?? mapError ?? (
    !world ? 'Selecione um mundo para publicar.' :
    !validNumber(draft.number) ? 'Informe um número de fase inteiro e positivo.' : null
  );
  const testWorldId = world?.id ?? catalog.worlds[0]?.id ?? temporaryWorldId;
  const stageForTest = useMemo(() => {
    if (!testing || mapError) return null;
    return makeStage(draft, testWorldId, validNumber(draft.number) ? draft.number : 1);
  }, [draft, testWorldId, testing, mapError]);

  function changeDraft(updated: Draft) {
    setDraft(updated);
    setDirty(true);
    setMessage(undefined);
  }

  function mayReplaceDraft() {
    return !dirty || window.confirm('Descartar as alterações que ainda não foram salvas?');
  }

  function replaceDraft(next: Draft, value: string, changed: boolean) {
    activeDraftId.current = next.id;
    setDraft(next);
    setScreenId('screens' in next ? next.playerStart?.screenId : undefined);
    setSelection(value);
    setTesting(false);
    setBoardKey(key => key + 1);
    setDirty(changed);
    setMessage(undefined);
  }

  function open(value: string) {
    if ((value && value === selection) || !mayReplaceDraft()) return;
    const [kind, id] = value.split(':');
    const storedDraft = catalog.drafts.find(item => item.id === id);
    const storedStage = catalog.stages.find(item => item.id === id);
    const next = kind === 'draft' ? storedDraft : storedStage && toDraft(storedStage);
    replaceDraft(next ?? newDraft(), value, false);
  }

  function useGeneratedStage({ map, playerStart }: GeneratedStage) {
    if (mayReplaceDraft()) replaceDraft({ ...newDraft(), map, playerStart }, '', true);
  }

  function addWorld(created: WorldDefinition) {
    setCatalog(current => ({ ...current, worlds: upsert(current.worlds, created) }));
    if (activeDraftId.current === draft.id && !inFlight.current) {
      setDraft(current => ({ ...current, worldId: created.id, number: null }));
      setDirty(true);
      setMessage(undefined);
    }
  }

  async function save(kind: 'draft' | 'stage') {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(kind);
    setMessage(undefined);
    try {
      if (kind === 'draft') {
        const saved = await saveDraft(draft);
        setCatalog(current => ({ ...current, drafts: upsert(current.drafts, saved) }));
        setDraft(saved);
        setSelection('draft:' + saved.id);
        setMessage({ text: 'Rascunho salvo.' });
      } else {
        const stage = !publicationError && world && validNumber(draft.number)
          ? makeStage(draft, world.id, draft.number) : null;
        if (!stage) throw new Error(publicationError ?? 'Preencha os dados da fase para publicar.');
        const saved = await publishStage(stage);
        setCatalog(current => ({ ...current, stages: upsert(current.stages, saved) }));
        setDraft(toDraft(saved));
        setSelection('stage:' + saved.id);
        setMessage({ text: 'Fase publicada. A versão jogável será atualizada no próximo build e deploy.' });
      }
      setBoardKey(key => key + 1);
      setDirty(false);
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      inFlight.current = false;
      setSaving(null);
    }
  }

  function entryLabel(entry: Draft | StageDefinition) {
    const entryWorld = catalog.worlds.find(item => item.id === entry.worldId);
    const title = entryWorld ? worldTitle(entryWorld) : 'Sem mundo';
    return `${title} · ${entry.number === null ? 'Sem número' : 'Fase ' + entry.number}`;
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-content">
          <span className="brand" aria-hidden="true"><i /><i /><i /><i /></span>
          <div><span className="product">State Maze</span><h1>Editor de fases</h1></div>
          <div className="topbar-actions">
            <button type="button" onClick={() => open('')} disabled={saving !== null}>+ Nova fase</button>
          </div>
        </div>
      </header>
      <main className="workspace">
        <aside className="sidebar">
          <section className="panel library">
            <h2>Catálogo</h2>
            <label>Selecionar fase ou rascunho
              <select value={selection} onChange={event => open(event.target.value)} disabled={catalogStatus !== 'ready' || saving !== null}>
                <option value="" disabled>Selecione…</option>
                <optgroup label="Fases publicadas">
                  {catalog.stages.map(stage => <option key={stage.id} value={'stage:' + stage.id}>{entryLabel(stage)}</option>)}
                </optgroup>
                <optgroup label="Rascunhos">
                  {catalog.drafts.map(entry => <option key={entry.id} value={'draft:' + entry.id}>{entryLabel(entry)} · {entry.id.slice(0, 8)}</option>)}
                </optgroup>
              </select>
            </label>
            {catalogStatus === 'loading' && <p className="hint" role="status">Carregando catálogo…</p>}
            {catalogStatus === 'ready' && !catalog.stages.length && !catalog.drafts.length && (
              <p className="hint">Ainda não há fases publicadas ou rascunhos.</p>
            )}
            {catalogStatus === 'error' && (
              <div className="message error"><p role="alert">{catalogError}</p><button type="button" onClick={refreshCatalog}>Tentar novamente</button></div>
            )}
          </section>
          <section className="panel metadata" aria-labelledby="stage-metadata">
            <h2 id="stage-metadata">Dados da fase</h2>
            <fieldset className="metadata-fields" aria-labelledby="stage-metadata" disabled={testing || saving !== null}>
              <label>Mundo
                <select value={draft.worldId ?? ''} onChange={event => changeDraft({ ...draft, worldId: event.target.value || null })}>
                  <option value="">Selecione um mundo</option>
                  {draft.worldId && !world && <option value={draft.worldId}>Mundo indisponível</option>}
                  {catalog.worlds.map(item => <option key={item.id} value={item.id}>{worldTitle(item)}</option>)}
                </select>
              </label>
              <label>Número no mundo
                <input type="number" min="1" step="1" value={draft.number ?? ''} onChange={event => {
                  const number = event.target.valueAsNumber;
                  changeDraft({ ...draft, number: Number.isFinite(number) ? number : null });
                }} />
              </label>
              {(['gold', 'silver'] as const).map(medal => (
                <label key={medal}>{medal === 'gold' ? 'Máximo de movimentos para ouro' : 'Máximo de movimentos para prata'}
                  <input type="number" min="0" step="1" value={draft.medalThresholds?.[medal] ?? ''}
                    aria-describedby={medalsError ? 'medal-thresholds-help publication-requirement' : 'medal-thresholds-help'}
                    onChange={event => {
                      const medalThresholds = { ...draft.medalThresholds };
                      if (event.target.value === '') delete medalThresholds[medal];
                      else medalThresholds[medal] = event.target.valueAsNumber;
                      changeDraft({
                        ...draft,
                        medalThresholds: Object.keys(medalThresholds).length ? medalThresholds : undefined,
                      });
                    }} />
                </label>
              ))}
              <p className="hint medal-thresholds-help" id="medal-thresholds-help">
                Limites opcionais. Toda conclusão garante pelo menos bronze.
              </p>
            </fieldset>
            <CreateWorldButton disabled={testing || saving !== null || catalogStatus !== 'ready'} onCreated={addWorld} />
          </section>
        </aside>
        <section className="panel stage" aria-label="Fase em edição">
          <div className="stage-heading">
            <div>
              <h2>{selection ? entryLabel(draft) : 'Nova fase'}</h2>
              <p className="stage-status" role="status">
                {selection.startsWith('stage:') ? 'Fase publicada' : selection ? 'Rascunho' : 'Fase sem salvar'}
                {dirty && <span className="pending">Alterações pendentes</span>}
              </p>
            </div>
            <div className="mode" role="group" aria-label="Modo do editor">
              <button type="button" aria-pressed={!testing} onClick={() => setTesting(false)}>Editar</button>
              <button type="button" aria-pressed={testing} disabled={Boolean(mapError) || saving !== null} onClick={() => setTesting(true)} aria-describedby={!testing && mapError ? 'testing-requirement' : undefined}>Testar fase</button>
            </div>
          </div>
          {testing && stageForTest ? (
            <PlaytestPanel key={boardKey} stage={stageForTest} />
          ) : (
            <fieldset className="board-fieldset" disabled={saving !== null}>
              <div className="generator-tools">
                <GenerateStageButton key={boardKey} disabled={saving !== null} onGenerated={useGeneratedStage} />
              </div>
              <BoardEditor key={boardKey} draft={draft} onChange={changeDraft} screenId={screenId} onSelectScreen={setScreenId} />
              {mapError && <p className="hint" id="testing-requirement">Para testar: {mapError}</p>}
            </fieldset>
          )}
          <footer className="actions">
            <div className="feedback">
              {message && <p className={`message ${message.error ? 'error' : 'success'}`} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
              {publicationError && publicationError !== mapError && <p className="hint" id="publication-requirement">{publicationError}</p>}
            </div>
            <div className="action-buttons">
              <button type="button" disabled={catalogStatus !== 'ready' || saving !== null || Boolean(medalsError)} onClick={() => void save('draft')}>
                {saving === 'draft' ? 'Salvando…' : 'Salvar rascunho'}
              </button>
              <button type="button" className="primary" disabled={catalogStatus !== 'ready' || saving !== null || Boolean(publicationError)} onClick={() => void save('stage')} aria-describedby={publicationError === mapError ? (mapError ? 'testing-requirement' : undefined) : 'publication-requirement'}>
                {saving === 'stage' ? 'Publicando…' : 'Publicar fase'}
              </button>
            </div>
          </footer>
        </section>
      </main>
    </>
  );
}
