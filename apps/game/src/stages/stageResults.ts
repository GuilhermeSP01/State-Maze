import type { StageDefinition } from '@state-maze/stages';

const medals = ['bronze', 'silver', 'gold'] as const;
type Medal = typeof medals[number];
type Result = { medal: Medal; moves: number };

export function completionMedal(limits: StageDefinition['medalThresholds'], moves: number): Medal {
  if (limits?.gold !== undefined && moves <= limits.gold) return 'gold';
  if (limits?.silver !== undefined && moves <= limits.silver) return 'silver';
  return 'bronze';
}

function resultKey(stageId: string) {
  return `state-maze:stage-result:${stageId}`;
}

export function readStageResult(stageId: string): Result | null {
  try {
    const result = JSON.parse(localStorage.getItem(resultKey(stageId)) ?? 'null');
    if (result && medals.includes(result.medal) && Number.isSafeInteger(result.moves) && result.moves >= 0) {
      return { medal: result.medal, moves: result.moves };
    }
  } catch {
    // A missing or unreadable record leaves the stage unmarked.
  }
  return null;
}

export function saveStageResult(stageId: string, result: Result) {
  const previous = readStageResult(stageId);
  if (previous) {
    const rank = medals.indexOf(result.medal) - medals.indexOf(previous.medal);
    if (rank < 0 || (rank === 0 && previous.moves <= result.moves)) return;
  }
  try {
    localStorage.setItem(resultKey(stageId), JSON.stringify(result));
  } catch {
    // Completion still works when storage is unavailable.
  }
}
