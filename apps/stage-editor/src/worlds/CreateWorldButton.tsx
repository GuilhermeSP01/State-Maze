import type { WorldDefinition } from '@state-maze/stages';
import { useRef, useState, type FormEvent } from 'react';
import './create-world.css';

type Props = {
  disabled?: boolean;
  onCreated: (world: WorldDefinition) => void;
};

async function createWorld(world: WorldDefinition): Promise<WorldDefinition> {
  let response: Response;
  try {
    response = await fetch(`/api/editor/worlds/${world.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(world),
    });
  } catch {
    throw new Error('Não foi possível conectar ao serviço do editor.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.id !== world.id) {
    throw new Error(typeof data?.error === 'string' && data.error
      ? data.error
      : 'Não foi possível criar o mundo.');
  }
  return data;
}

export function CreateWorldButton({ disabled, onCreated }: Props) {
  const [worldId, setWorldId] = useState<string | null>(null);
  const [englishTitle, setEnglishTitle] = useState('');
  const [portugueseTitle, setPortugueseTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);

  function closeForm() {
    setWorldId(null);
    setEnglishTitle('');
    setPortugueseTitle('');
    setError('');
    trigger.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!worldId || disabled || saving) return;

    const en = englishTitle.trim();
    const ptBR = portugueseTitle.trim();
    if (!en) {
      setError('Informe o título em inglês.');
      return;
    }

    setSaving(true);
    setError('');
    let created: WorldDefinition;
    try {
      created = await createWorld({
        schemaVersion: 1,
        id: worldId,
        title: ptBR ? { en, 'pt-BR': ptBR } : { en },
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Não foi possível criar o mundo.');
      return;
    } finally {
      setSaving(false);
    }

    closeForm();
    onCreated(created);
  }

  return (
    <div className="create-world">
      <button
        ref={trigger}
        type="button"
        aria-expanded={worldId !== null}
        disabled={disabled || saving}
        onClick={() => worldId ? closeForm() : setWorldId(crypto.randomUUID())}
      >
        + Novo mundo
      </button>
      {worldId && (
        <form aria-label="Criar mundo" onSubmit={submit}>
          <fieldset disabled={disabled || saving}>
            <label>Título em inglês
              <input required value={englishTitle} onChange={event => setEnglishTitle(event.target.value)} />
            </label>
            <label>Título em português do Brasil (opcional)
              <input value={portugueseTitle} onChange={event => setPortugueseTitle(event.target.value)} />
            </label>
            <div className="create-world-actions">
              <button type="button" onClick={closeForm}>Cancelar</button>
              <button type="submit" className="primary">Criar mundo</button>
            </div>
          </fieldset>
          {saving && <p role="status">Criando mundo…</p>}
          {error && <p className="message error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}
