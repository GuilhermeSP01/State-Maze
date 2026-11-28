import { createGameState, planMove } from '@state-maze/game-core';
import { describe, expect, it, vi } from 'vitest';
import { generateStage } from './generateStage';

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('generateStage', () => {
  it('returns the same stage and witness for the same random stream', () => {
    const first = generateStage(seededRandom(41));
    expect(first.status).toBe('generated');
    expect(generateStage(seededRandom(41))).toEqual(first);
  });

  it('varies the board and produces witnesses that complete the stage in game-core', () => {
    const sizes = new Set<string>();
    const layouts = new Set<string>();
    const starts = new Set<string>();

    for (let index = 1; index <= 64; index++) {
      const result = generateStage(seededRandom(index * 0x9e3779b9));
      if (result.status !== 'generated') throw new Error(`Generation exhausted for seed index ${index}`);
      const { stage, witness } = result;
      const { map, playerStart } = stage;
      const width = map[0].length;
      expect(map.length).toBeGreaterThanOrEqual(5);
      expect(map.length).toBeLessThanOrEqual(9);
      expect(width).toBeGreaterThanOrEqual(5);
      expect(width).toBeLessThanOrEqual(10);
      expect(map.every(row => row.length === width)).toBe(true);
      expect([0, 1]).toContain(map[playerStart.row][playerStart.column]);
      expect(map.flat()).toContain(2);
      expect(map.flat().filter(tile => tile === 0).length).toBeGreaterThanOrEqual(4);
      expect(witness.length).toBeGreaterThanOrEqual(6);
      expect(witness.length).toBeLessThanOrEqual(14);

      let game = createGameState({
        ...stage,
        schemaVersion: 2,
        id: '00000000-0000-4000-8000-000000000001',
        worldId: '00000000-0000-4000-8000-000000000002',
        number: 1,
      });
      for (const direction of witness) {
        expect(game.completed).toBe(false);
        const move = planMove(game, direction);
        expect(move.path.length).toBeGreaterThan(0);
        game = move.state;
      }
      expect(game.completed).toBe(true);
      expect(game.map.flat()).not.toContain(0);

      sizes.add(`${map.length}x${width}`);
      layouts.add(map.map(row => row.map(tile => tile === 2 ? '#' : '.').join('')).join('/'));
      starts.add(`${playerStart.row},${playerStart.column}`);
    }

    expect(sizes.size).toBeGreaterThan(5);
    expect(layouts.size).toBeGreaterThan(32);
    expect(starts.size).toBeGreaterThan(5);
  });

  it('reports exhaustion within the attempt budget when every sample creates walls', () => {
    const random = vi.fn(() => 0);
    expect(generateStage(random)).toEqual({ status: 'exhausted' });
    expect(random).toHaveBeenCalledTimes(24 * (5 + 5 * 5));
  });
});
