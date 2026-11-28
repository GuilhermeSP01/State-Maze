import { useLayoutEffect, useRef, useState } from 'react';
import type { GeneratedStage, GenerationResult } from './generateStage';

type Props = {
  disabled?: boolean;
  onGenerated: (stage: GeneratedStage) => void;
};

type Status = 'idle' | 'running' | 'cancelled' | 'exhausted' | 'error' | 'timeout';

const messages: Record<Status, string> = {
  idle: '',
  running: 'Gerando fase…',
  cancelled: 'Geração cancelada.',
  exhausted: 'Não foi possível gerar uma fase solucionável dentro do limite de tentativas. Tente novamente.',
  error: 'Não foi possível executar a geração. Tente novamente.',
  timeout: 'A geração excedeu o tempo limite. Tente novamente.',
};

export function GenerateStageButton({ disabled = false, onGenerated }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const cancelRef = useRef<(() => void) | null>(null);
  const callbackRef = useRef(onGenerated);

  useLayoutEffect(() => {
    callbackRef.current = onGenerated;
  }, [onGenerated]);

  useLayoutEffect(() => () => cancelRef.current?.(), []);

  function cancel() {
    cancelRef.current?.();
    setStatus('cancelled');
  }

  useLayoutEffect(() => {
    if (disabled && cancelRef.current) {
      cancelRef.current();
      setStatus('cancelled');
    }
  }, [disabled]);

  function generate() {
    if (disabled || cancelRef.current) return;
    setStatus('running');
    try {
      const worker = new Worker(new URL('./generateStage.worker.ts', import.meta.url), { type: 'module' });
      const timer = window.setTimeout(() => finish('timeout'), 5_000);

      function cleanup() {
        window.clearTimeout(timer);
        worker.terminate();
        cancelRef.current = null;
      }

      function finish(nextStatus: Status, stage?: GeneratedStage) {
        if (cancelRef.current !== cleanup) return;
        cleanup();
        setStatus(nextStatus);
        if (stage) callbackRef.current(stage);
      }

      worker.onerror = () => finish('error');
      worker.onmessageerror = () => finish('error');
      worker.onmessage = (event: MessageEvent<GenerationResult>) => {
        const result = event.data;
        if (result.status === 'generated') finish('idle', result.stage);
        else finish('exhausted');
      };
      cancelRef.current = cleanup;
      worker.postMessage(null);
    } catch {
      cancelRef.current?.();
      setStatus('error');
    }
  }

  const running = status === 'running';
  const failed = status === 'error' || status === 'exhausted' || status === 'timeout';
  return (
    <div>
      <button type="button" disabled={disabled || running} onClick={generate}>Gerar fase</button>
      {running && <button type="button" onClick={cancel}>Cancelar geração</button>}
      {messages[status] && <p role={failed ? 'alert' : 'status'}>{messages[status]}</p>}
    </div>
  );
}
