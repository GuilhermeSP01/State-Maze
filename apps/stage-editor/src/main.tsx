import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@state-maze/game-core/tile-appearance.css';
import './style.css';

createRoot(document.getElementById('root')!).render(<App />);
