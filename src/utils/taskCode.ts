import { ManagedYear, WorkTask } from '../types/work';

export const TASK_CODE_REGEX = /^CV-(\d{4})-(\d+)$/i;

/**
 * Formats a canonical task code in the structure: CV-Năm-Thứ tự (e.g., CV-2026-001).
 * Sequence numbers < 1000 are zero-padded to 3 digits; >= 1000 keep full digits.
 */
export function formatTaskCode(year: number, seq: number): string {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : new Date().getFullYear();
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
 * Reconciles monotonic per-year high-water mark sequence counters against:
 * - any previously recorded counters (never shrinks!)
 * - all existing task codes matching `CV-YYYY-NNN` (keyed by the code's year so transferred tasks
 *   preserve their original code year and prevent collisions or reuse)
 * - managed years catalog (initialized at >= 0)
 */
export function reconcileTaskCounters(
  existingCounters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[],
  managedYears: Pick<ManagedYear, 'year'>[] = []
): Record<string, number> {
  const result: Record<string, number> = {};

  if (existingCounters && typeof existingCounters === 'object') {
    for (const [key, rawVal] of Object.entries(existingCounters)) {
      const yearNum = Number(key);
      const seqNum = Number(rawVal);
      if (
        Number.isFinite(yearNum) &&
        yearNum >= 1900 &&
        yearNum <= 2199 &&
        Number.isFinite(seqNum) &&
        seqNum >= 0
      ) {
        result[String(Math.trunc(yearNum))] = Math.max(
          result[String(Math.trunc(yearNum))] ?? 0,
          Math.trunc(seqNum)
        );
      }
    }
  }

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
 * Computes the next available monotonic task code for `managementYear` without mutating inputs.
 * Guarantees:
 * - Format `CV-Năm-Thứ tự` starting at `001` per year
 * - Independent sequence per managementYear
 * - Never reuses sequence numbers of deleted tasks (respects `counters[year]`)
 * - Collision-free against existing task codes in memory
 */
export function getNextTaskCodePreview(
  managementYear: number,
  counters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[]
): { code: string; seq: number } {
  const safeYear = Math.trunc(managementYear);
  const reconciled = reconcileTaskCounters(counters, tasks);
  const existingCodes = new Set(tasks.map((t) => String(t.code || '').trim().toUpperCase()));

  let seq = (reconciled[String(safeYear)] ?? 0) + 1;
  while (existingCodes.has(formatTaskCode(safeYear, seq).toUpperCase())) {
    seq += 1;
  }

  return {
    code: formatTaskCode(safeYear, seq),
    seq,
  };
}

/**
 * Allocates the next monotonic task code for `managementYear` and returns updated `nextCounters`.
 */
export function allocateNextTaskCode(
  managementYear: number,
  counters: Record<string, number> | undefined,
  tasks: Pick<WorkTask, 'code'>[]
): { code: string; seq: number; nextCounters: Record<string, number> } {
  const safeYear = Math.trunc(managementYear);
  const baseCounters = reconcileTaskCounters(counters, tasks);
  const { code, seq } = getNextTaskCodePreview(safeYear, baseCounters, tasks);

  return {
    code,
    seq,
    nextCounters: {
      ...baseCounters,
      [String(safeYear)]: Math.max(baseCounters[String(safeYear)] ?? 0, seq),
    },
  };
}

/**
 * Allocates monotonic codes for a batch of tasks across potentially different management years
 * (e.g., Excel batch import), ensuring zero collisions and monotonic counters per year.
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
