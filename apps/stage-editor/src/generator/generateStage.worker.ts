import { generateStage } from './generateStage';

self.addEventListener('message', () => {
  self.postMessage(generateStage());
}, { once: true });
