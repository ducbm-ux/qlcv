import { ManagedYear, WorkTask } from '../types/work';

export const TASK_CODE_REGEX = /^CV-(\d{4})-(\d+)$/i;
const MAX_REUSABLE_SEQUENCES = 500;

/**
 * Formats a canonical task code in the structure: CV-Năm-Thứ tự (e.g., CV-2026-001).
 * Sequence numbers < 1000 are zero-padded to 3 digits; >= 1000 keep full digits.
 */
export function formatTaskCode(year: number, seq: number): string {
  const safeYear = Number.isFinite(year)
    ? Math.trunc(year)
    : new Date(Date.now() + 7 * 3600 * 1000).getUTCFullYear();
  const safeSeq = Math.max(1, Math.trunc(seq));
  return `CV-${safeYear}-${String(safeSeq).padStart(3, '0')}`;
}

/**
 * Parses a canonical task code (`CV-YYYY-NNN`) into `{ year, seq }`, or returns null.
 */
export function parseTaskCode(code: string): { year: number; seq: number } | null {
  const match = TASK_CODE_REGEX.exec(String(code || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const seq = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(seq) || seq < 1) {
    return null;
  }
  return { year, seq };
}

/**
 * Extracts all sequence numbers currently occupied by active tasks in `year`.
 */
export function extractUsedSequencesForYear(
  year: number,
  tasks: Pick<WorkTask, 'code'>[]
): Set<number> {
  const safeYear = Math.trunc(year);
  const used = new Set<number>();
  for (const t of tasks) {
    const parsed = parseTaskCode(t.code);
    if (parsed && parsed.year === safeYear) {
      used.add(parsed.seq);
    }
  }
  return used;
}

/**
 * Finds all gap sequence numbers (`1 <= seq <= maxSeq`) not currently used by active tasks in `year`.
 */
export function computeGapSequencesForYear(
  year: number,
  tasks: Pick<WorkTask, 'code'>[],
  upperBoundSeq?: number
): number[] {
  const used = extractUsedSequencesForYear(year, tasks);
  const localMax = used.size > 0 ? Math.max(...used) : 0;
  const maxSeq = Math.max(localMax, Math.trunc(upperBoundSeq ?? 0));
  const gaps: number[] = [];
  for (let s = 1; s <= maxSeq && gaps.length < MAX_REUSABLE_SEQUENCES; s += 1) {
    if (!used.has(s)) {
      gaps.push(s);
    }
  }
  return gaps;
}

/**
 * Finds the smallest available positive sequence number (>= 1) not currently in use for `year`.
 * Allows reusing sequence numbers freed when tasks are deleted.
 */
export function findLowestAvailableSequence(
  year: number,
  tasks: Pick<WorkTask, 'code'>[],
  blockedSequences: Iterable<number> = []
): number {
  const safeYear = Math.trunc(year);
  const used = extractUsedSequencesForYear(safeYear, tasks);
  for (const s of blockedSequences) {
    if (Number.isFinite(s) && s >= 1) {
      used.add(Math.trunc(s));
    }
  }
  const existingCodes = new Set(tasks.map((t) => String(t.code || '').trim().toUpperCase()));

  let seq = 1;
  while (used.has(seq) || existingCodes.has(formatTaskCode(safeYear, seq).toUpperCase())) {
    seq += 1;
  }
  return seq;
}

/**
 * Reconciles per-year active highest sequence counters against active tasks and managed years.
 * Deleted tasks release their sequences so freed codes can be reused on subsequent creation.
 */
export function reconcileTaskCounters(
  _existingCounters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[],
  managedYears: Pick<ManagedYear, 'year'>[] = []
): Record<string, number> {
  const result: Record<string, number> = {};

  for (const my of managedYears) {
    if (Number.isFinite(my.year) && my.year >= 1900 && my.year <= 2199) {
      const k = String(Math.trunc(my.year));
      if (result[k] === undefined) {
        result[k] = 0;
      }
    }
  }

  for (const t of tasks) {
    const parsed = parseTaskCode(t.code);
    if (!parsed) continue;
    const k = String(parsed.year);
    result[k] = Math.max(result[k] ?? 0, parsed.seq);
  }

  return result;
}

/**
 * Computes the next available task code for `managementYear` without mutating inputs.
 * Guarantees:
 * - Format `CV-Năm-Thứ tự` starting at `001` per year
 * - Independent sequence per managementYear
 * - Reuses sequence numbers freed by deleted tasks (smallest unused >= 1)
 * - Collision-free against existing task codes in memory
 */
export function getNextTaskCodePreview(
  managementYear: number,
  _counters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[]
): { code: string; seq: number } {
  const safeYear = Math.trunc(managementYear);
  const seq = findLowestAvailableSequence(safeYear, tasks);
  return {
    code: formatTaskCode(safeYear, seq),
    seq,
  };
}

/**
 * Allocates the next task code for `managementYear` (reusing deleted sequence gaps when available)
 * and returns updated active `nextCounters`.
 */
export function allocateNextTaskCode(
  managementYear: number,
  counters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[]
): { code: string; seq: number; nextCounters: Record<string, number> } {
  const safeYear = Math.trunc(managementYear);
  const { code, seq } = getNextTaskCodePreview(safeYear, counters, tasks);
  const reconciled = reconcileTaskCounters(counters, [...tasks, { code }]);

  return {
    code,
    seq,
    nextCounters: reconciled,
  };
}

/**
 * Allocates task codes for a batch of tasks across potentially different management years
 * (e.g., Excel batch import), filling freed gaps first and ensuring zero collisions.
 */
export function allocateBatchTaskCodes(
  managementYears: number[],
  counters: Record<string, number> | undefined,
  existingTasks: Pick<WorkTask, 'code'>[]
): {
  codes: string[];
  allocatedPerYear: Record<string, number>;
  nextCounters: Record<string, number>;
} {
  let runningCounters = reconcileTaskCounters(counters, existingTasks);
  const runningTasks: Pick<WorkTask, 'code'>[] = [...existingTasks];
  const codes: string[] = [];
  const allocatedPerYear: Record<string, number> = {};

  for (const year of managementYears) {
    const safeYear = Math.trunc(year);
    const alloc = allocateNextTaskCode(safeYear, runningCounters, runningTasks);
    codes.push(alloc.code);
    runningCounters = alloc.nextCounters;
    runningTasks.push({ code: alloc.code });
    allocatedPerYear[String(safeYear)] = alloc.seq;
  }

  return {
    codes,
    allocatedPerYear,
    nextCounters: runningCounters,
  };
}

export interface ServerCounterState {
  exists: boolean;
  lastSequence: number;
  reusableSequences?: number[];
}

/**
 * Multi-device atomic counter allocation used inside Firestore `runTransaction`:
 * - Reuses sequences from `serverReusableSequences` (or local gaps if counter doc is legacy/missing)
 * - Prevents concurrent-device collisions by advancing beyond `serverLastSeq` when no gap is freed
 */
export function allocateTaskCodeFromCounterState(params: {
  managementYear: number;
  tasks: Pick<WorkTask, 'code'>[];
  serverCounter: ServerCounterState;
}): {
  code: string;
  seq: number;
  nextLastSeq: number;
  nextReusableSequences: number[];
} {
  const safeYear = Math.trunc(params.managementYear);
  const localUsed = extractUsedSequencesForYear(safeYear, params.tasks);
  const localMax = localUsed.size > 0 ? Math.max(...localUsed) : 0;
  const { exists, lastSequence, reusableSequences } = params.serverCounter;

  if (!exists) {
    const seq = findLowestAvailableSequence(safeYear, params.tasks);
    const nextLastSeq = Math.max(localMax, seq);
    const nextReusableSequences = computeGapSequencesForYear(
      safeYear,
      [...params.tasks, { code: formatTaskCode(safeYear, seq) }],
      nextLastSeq
    );
    return {
      code: formatTaskCode(safeYear, seq),
      seq,
      nextLastSeq,
      nextReusableSequences,
    };
  }

  const sanitizedReusable = Array.isArray(reusableSequences)
    ? Array.from(
        new Set(
          reusableSequences
            .map((n) => Math.trunc(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= lastSequence && !localUsed.has(n))
        )
      ).sort((a, b) => a - b)
    : computeGapSequencesForYear(safeYear, params.tasks, localMax);

  if (sanitizedReusable.length > 0) {
    const seq = sanitizedReusable[0];
    const nextReusableSequences = sanitizedReusable.slice(1, MAX_REUSABLE_SEQUENCES + 1);
    const nextLastSeq = Math.max(lastSequence, localMax, seq);
    return {
      code: formatTaskCode(safeYear, seq),
      seq,
      nextLastSeq,
      nextReusableSequences,
    };
  }

  let seq = Math.max(lastSequence, localMax) + 1;
  while (localUsed.has(seq)) {
    seq += 1;
  }

  return {
    code: formatTaskCode(safeYear, seq),
    seq,
    nextLastSeq: seq,
    nextReusableSequences: [],
  };
}

/**
 * Updates Firestore counter state after deleting a task so its sequence number becomes
 * immediately available for reuse on all devices without risking collisions with higher in-flight codes.
 */
export function computeCounterAfterTaskDeletion(params: {
  deletedCode: string;
  remainingTasks: Pick<WorkTask, 'code'>[];
  serverLastSeq: number;
  serverReusableSequences?: number[];
}): {
  year: number;
  nextLastSeq: number;
  nextReusableSequences: number[];
} | null {
  const parsed = parseTaskCode(params.deletedCode);
  if (!parsed) return null;

  const remainingUsed = extractUsedSequencesForYear(parsed.year, params.remainingTasks);
  const maxRemaining = remainingUsed.size > 0 ? Math.max(...remainingUsed) : 0;
  const effectiveServerLast = Math.max(Math.trunc(Number(params.serverLastSeq) || 0), maxRemaining);
  const existingPool = Array.isArray(params.serverReusableSequences)
    ? params.serverReusableSequences
    : computeGapSequencesForYear(parsed.year, params.remainingTasks, maxRemaining);

  if (parsed.seq >= effectiveServerLast && parsed.seq > maxRemaining) {
    const nextLastSeq = maxRemaining;
    const nextReusableSequences = Array.from(
      new Set(
        existingPool
          .map((n) => Math.trunc(Number(n)))
          .filter((n) => Number.isFinite(n) && n >= 1 && n < nextLastSeq && !remainingUsed.has(n))
      )
    )
      .sort((a, b) => a - b)
      .slice(0, MAX_REUSABLE_SEQUENCES);

    return {
      year: parsed.year,
      nextLastSeq,
      nextReusableSequences,
    };
  }

  const nextLastSeq = effectiveServerLast;
  const pool = new Set(
    existingPool
      .map((n) => Math.trunc(Number(n)))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= nextLastSeq && !remainingUsed.has(n))
  );
  if (!remainingUsed.has(parsed.seq) && parsed.seq <= nextLastSeq) {
    pool.add(parsed.seq);
  }

  return {
    year: parsed.year,
    nextLastSeq,
    nextReusableSequences: Array.from(pool).sort((a, b) => a - b).slice(0, MAX_REUSABLE_SEQUENCES),
  };
}
