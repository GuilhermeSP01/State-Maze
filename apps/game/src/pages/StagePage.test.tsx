// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MultiScreenStage } from '@state-maze/stages';
import App from '../App';
import i18n, { i18nReady } from '../i18n';
import * as stages from '../stages/loadStage';

let container: HTMLDivElement;
let root: Root;

function element<T extends HTMLElement>(selector: string): T {
  const match = container.querySelector<T>(selector);
  if (!match) throw new Error(`Missing element: ${selector}`);
  return match;
}

async function click(selector: string) {
  await act(() => element(selector).click());
  await act(() => vi.dynamicImportSettled());
}

async function play(...keys: string[]) {
  await act(() => {
    const focused = document.activeElement;
    for (const key of keys) {
      focused?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
  });
}

beforeEach(async () => {
  localStorage.clear();
  await i18nReady;
  await i18n.changeLanguage('pt-BR');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(() => root.render(<MemoryRouter><App /></MemoryRouter>));
  await act(() => vi.dynamicImportSettled());
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('stage navigation', () => {
  it('advances on demand, disables the action on the last stage and restores catalog focus', async () => {
    const stageIds = new Set([
      '88d74bf2-d913-4fbd-8244-8a0234d6318c',
      '890573bc-397d-49a1-b5ec-972b8cd0116c',
      'e48f718a-6381-455c-9434-cdf69d72ba46',
    ]);
    const listStages = stages.listStages;
    vi.spyOn(stages, 'listStages').mockImplementation(async () =>
      (await listStages()).filter(({ id }) => stageIds.has(id)),
    );

    await click('.mode-campaign');
    await click('.catalog-stage');
    const lightingCanvas = element('.stage-board .board-lighting');
    expect(container.textContent).not.toContain('Deixe todas as casas amarelas.');
    expect(container.textContent).not.toContain('Use as setas ou deslize no tabuleiro.');
    expect(container.textContent).not.toContain('Cada casa em que a peça entra alterna entre 0 e 1.');
    expect(document.activeElement).toBe(element('.stage-board'));

    await play('ArrowRight');
    expect(document.activeElement).toBe(element('#completion-title'));
    expect(element('.stage-completion').dataset.medal).toBe('bronze');
    expect(element('h1').textContent).toBe('Fase 1');
    expect(element<HTMLButtonElement>('.next-stage').disabled).toBe(false);

    await click('.next-stage');
    expect(element('h1').textContent).toBe('Fase 2');
    expect(element('.stage-board .board-lighting')).toBe(lightingCanvas);
    expect(document.activeElement).toBe(element('.stage-board'));
    await play('ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft');

    await click('.next-stage');
    expect(element('h1').textContent).toBe('Fase 3');
    await play('ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowDown');
    expect(element<HTMLButtonElement>('.next-stage').disabled).toBe(true);

    await click('.completion-actions a');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Fase 3 · Bronze');
  });

  it('shows the current medal and keeps a better result on returning to the catalog', async () => {
    const loadStage = stages.loadStage;
    vi.spyOn(stages, 'loadStage').mockImplementation(async id => {
      const stage = await loadStage(id);
      return stage && { ...stage, medalThresholds: { gold: 4, silver: 8 } };
    });

    await click('.mode-campaign');
    await click('.catalog-stage:nth-of-type(2)');
    await play('ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft');
    expect(element('.stage-completion').dataset.medal).toBe('gold');
    expect(element('#completion-medal').textContent).toBe('Ouro · 4 movimentos');

    await click('.completion-actions a');
    expect(element('.catalog-stage:nth-of-type(2)').dataset.medal).toBe('gold');
    expect(element('.catalog-stage').dataset.medal).toBeUndefined();

    await click('.catalog-stage:nth-of-type(2)');
    await play('ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft');
    await play('ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft');
    expect(element('.stage-completion').dataset.medal).toBe('silver');
    expect(element('#completion-medal').textContent).toBe('Prata · 8 movimentos');

    await click('.completion-actions a');
    expect(element('.catalog-stage:nth-of-type(2)').dataset.medal).toBe('gold');
  });

  it('blocks board commands during pause and returns focus after closing or restarting', async () => {
    await click('.mode-campaign');
    await click('.catalog-stage');
    await click('.pause-button');
    const dialog = element<HTMLDialogElement>('dialog');
    expect(dialog.open).toBe(true);
    expect(document.activeElement?.textContent).toBe('Retomar');

    await play('ArrowRight');
    expect(container.querySelector('.stage-completion')).toBeNull();

    await act(() => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(element('.pause-button'));

    await play('ArrowRight');
    expect(container.querySelector('.stage-completion')).toBeNull();

    await click('.pause-button');
    await click('dialog button:nth-of-type(2)');
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(element('.stage-board'));
    await play('ArrowRight');
    expect(container.querySelector('.stage-completion')).not.toBeNull();

    await click('.completion-actions button:last-child');
    expect(container.querySelector('.stage-completion')).toBeNull();
    expect(document.activeElement).toBe(element('.stage-board'));
  });
});

it('renders independently sized boards during a vertical transition and keeps board focus', async () => {
  const loadStage = stages.loadStage;
  vi.spyOn(stages, 'loadStage').mockImplementation(async id => {
    const stage = await loadStage(id);
    if (!stage) return null;
    const definition: MultiScreenStage = {
      id,
      worldId: stage.worldId,
      number: stage.number,
      schemaVersion: 3,
      playerStart: { screenId: 'top', row: 0, column: 0 },
      screens: [
        {
          id: 'top',
          map: [
            [1, 2, 2],
            [{ kind: 'exit', direction: 'down', target: { screenId: 'bottom', row: 0, column: 1 } }, 2, 2],
          ],
        },
        { id: 'bottom', map: [[0, { kind: 'neutral' }], [2, 1]] },
      ],
    };
    return definition;
  });
  await click('.mode-campaign');
  await click('.catalog-stage');
  const board = element('.stage-board');
  const arrow = element('.stage-tile[data-tile="exit"]');
  const incomingLighting = element('.stage-board-viewport > [hidden] .board-lighting');
  expect(arrow.getAttribute('aria-label')).toBe('Saída para outra tela, para baixo');
  expect(arrow.querySelector('.special-tile')?.getAttribute('data-direction')).toBe('down');

  const frames = new Map<number, FrameRequestCallback>();
  let nextFrameId = 0;
  let now = 0;
  function advance(timestamp: number) {
    now = timestamp;
    return act(() => {
      const pending = [...frames];
      for (const [id, callback] of pending) {
        if (frames.delete(id)) callback(timestamp);
      }
    });
  }
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrameId, callback);
    return nextFrameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  await play('ArrowDown');
  await advance(65);
  await advance(185);

  expect(board.getAttribute('aria-busy')).toBe('true');
  expect(board.style.transform).toMatch(/^translateY\(-33\.3\d+cqi\)$/);
  expect(board.querySelector<HTMLElement>('.stage-player')?.style.top).toBe('75%');
  const incoming = element('.stage-board[aria-hidden="true"]');
  expect(incoming.querySelector('.board-lighting')).toBe(incomingLighting);
  expect(incoming.style.transform).toMatch(/^translateY\(33\.3\d+cqi\)$/);
  expect(incoming.querySelector<HTMLElement>('.stage-player')?.style.top).toBe('25%');
  expect(incoming.querySelector<HTMLElement>('.stage-player')?.style.left).toBe('75%');
  expect(document.activeElement).toBe(board);

  const viewport = element('.stage-board-viewport');
  await act(() => {
    for (const [type, x] of [['pointerdown', 100], ['pointerup', 50]] as const) {
      viewport.dispatchEvent(new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: 100,
        bubbles: true,
      }));
    }
  });

  await advance(305);
  expect(container.querySelectorAll('.stage-board')).toHaveLength(1);
  expect(element('.stage-board-viewport > [hidden] .board-lighting')).toBe(incomingLighting);
  expect(board.getAttribute('aria-busy')).toBe('true');
  expect(board.querySelector<HTMLElement>('.stage-player')?.style.left).toBe('75%');
  expect(document.activeElement).toBe(board);

  await advance(370);
  expect(board.getAttribute('aria-busy')).toBe('false');
  expect(board.querySelector<HTMLElement>('.stage-player')?.style.left).toBe('25%');
  expect(element('#completion-medal').textContent).toBe('Bronze · 2 movimentos');
});

it('moves as soon as a swipe is recognized and consumes it once', async () => {
  await click('.mode-campaign');
  await click('.catalog-stage:nth-of-type(2)');
  const board = element('.stage-board');
  const player = () => element('[aria-label$=", jogador"]');
  const start = player();
  const destination = element('.stage-board-row:nth-child(4) .stage-tile:nth-child(2)');
  const swipe = (type: string, clientX: number, clientY: number) => act(() => {
    board.dispatchEvent(new PointerEvent(type, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
      clientX,
      clientY,
      bubbles: true,
    }));
  });

  await swipe('pointerdown', 0, 0);
  await swipe('pointermove', 0, 23);
  expect(player()).toBe(start);
  await swipe('pointermove', 24, 24);
  expect(player()).toBe(start);
  await swipe('pointermove', 0, 24);
  expect(player()).toBe(destination);

  await swipe('pointermove', 80, 24);
  await swipe('pointerup', 80, 24);
  expect(player()).toBe(destination);

  await swipe('pointerdown', 0, 0);
  await swipe('pointercancel', 0, 0);
  await swipe('pointerup', 24, 0);
  expect(player()).toBe(destination);

  await swipe('pointerdown', 0, 0);
  await swipe('pointerup', 24, 0);
  expect(player()).toBe(element('.stage-board-row:nth-child(4) .stage-tile:nth-child(4)'));
});

it('shows modes before stages and opens settings and upcoming modes', async () => {
  expect(container.querySelector('.catalog-stage')).toBeNull();
  expect(container.querySelectorAll('.mode-card')).toHaveLength(3);
  await click('a[href="/settings"]');
  expect(element<HTMLSelectElement>('select').value).toBe('pt-BR');
  await click('a[href="/"]');
  for (const mode of ['flow', 'challenge']) {
    await click(`a[href="/${mode}"]`);
    expect(container.textContent).toContain('Este modo estará disponível');
    await click('a[href="/"]');
  }
});

it('shares lighting preferences between the main menu and a paused game', async () => {
  const checkbox = 'input[type="checkbox"]';
  await click('a[href="/settings"]');
  const previous = element<HTMLInputElement>(checkbox).checked;
  await click(checkbox);
  await click('a[href="/"]');
  await click('.mode-campaign');
  await click('.catalog-stage:nth-of-type(2)');
  await play('ArrowRight');
  const board = element('.stage-board');
  const player = board.querySelector('[aria-label$=", jogador"]');
  expect(player).not.toBeNull();

  await click('.pause-button');
  expect(container.querySelector(checkbox)).toBeNull();
  const settingsButton = Array.from(container.querySelectorAll<HTMLButtonElement>('dialog button'))
    .find(button => button.textContent === 'Configurações')!;
  await act(() => settingsButton.click());
  expect(element<HTMLSelectElement>('dialog select').value).toBe('pt-BR');
  expect(element<HTMLInputElement>(checkbox).checked).toBe(!previous);
  await click(checkbox);
  const dialog = element<HTMLDialogElement>('dialog');
  await act(() => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(dialog.open).toBe(true);
  expect(container.querySelector(checkbox)).toBeNull();
  await click('dialog .game-control-primary');
  expect(dialog.open).toBe(false);
  expect(board.querySelector('[aria-label$=", jogador"]')).toBe(player);

  await click('.pause-button');
  await click('dialog a');
  await click('a[href="/"]');
  await click('a[href="/settings"]');
  expect(element<HTMLInputElement>(checkbox).checked).toBe(previous);
});
