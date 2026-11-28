import type { StageDefinition } from '@state-maze/stages';
import { solveStage, type SearchLimits, type SolverMessage } from './solver';

self.addEventListener('message', (event: MessageEvent<{ stage: StageDefinition; limits: SearchLimits }>) => {
  const { stage, limits } = event.data;
  const send = (message: SolverMessage) => self.postMessage(message);
  const result = solveStage(stage, limits, (progress) => send({ type: 'progress', progress }));
  send({ type: 'result', result });
});
