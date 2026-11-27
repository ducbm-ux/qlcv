import {
  DomainColorKey,
  ExtensionRecord,
  PriorityLevel,
  StageStatus,
  TaskStatus,
  WorkDomain,
  WorkStage,
  WorkTask,
  YearFilterValue,
} from '../types/work';
import {
  addDaysToIsoDate,
  diffDaysBetweenDates,
  filterTasksByManagementYear,
  formatDisplayDate,
  getVietnamTodayIso,
} from './workRules';

export type CalendarSubMode = 'day' | 'week' | 'month';
export type CalendarEntryTypeFilter = 'ALL' | 'task' | 'stage';
export type CalendarStateKey = 'overdue' | 'due_soon' | 'in_progress' | 'completed' | 'paused';

export interface CalendarDeadlineEntry {
  id: string;
  entryType: 'task' | 'stage';
  task: WorkTask;
  stage?: WorkStage;
  domain?: WorkDomain;
  domainName: string;
  domainCode: string;
  domainColorKey: DomainColorKey;
  title: string;
  parentTitle?: string;
  taskCode: string;
  stageOrder?: number;
  startDate: string; // exact stored value, empty string if user did not provide
  initialDueDate: string;
  dueDate: string; // latest currentDueDate
  actualCompletedDate?: string;
  status: TaskStatus | StageStatus;
  priority: PriorityLevel;
  isCompleted: boolean;
  isPaused: boolean;
  isExtended: boolean;
  extensions: ExtensionRecord[]; // newest first
  latestExtension: ExtensionRecord | null;
  daysDelta: number; // negative = overdue, 0 = today, positive = days left
  calendarState: CalendarStateKey;
  stateLabel: string;
}

export interface CalendarFilterOptions {
  domainId?: string;
  statusFilter?: string;
  priorityFilter?: string;
  entryTypeFilter?: CalendarEntryTypeFilter;
  search?: string;
}

export interface DuplicateDeadlineGroup {
  date: string;
  count: number;
  entries: CalendarDeadlineEntry[];
}

export interface CalendarFeasibilitySummary {
  duplicateDeadlineDates: DuplicateDeadlineGroup[];
  duplicateDateMap: Record<string, CalendarDeadlineEntry[]>;
  overdueEntries: CalendarDeadlineEntry[];
  nearDeadlineEntries: CalendarDeadlineEntry[]; // 0 <= daysDelta <= 2 (today, tomorrow, day after)
  dueSoonEntries: CalendarDeadlineEntry[]; // calendarState === 'due_soon'
  completedEntries: CalendarDeadlineEntry[];
  pausedEntries: CalendarDeadlineEntry[];
  activeEntriesCount: number;
  hasWarnings: boolean;
}

export interface CalendarDayCell {
  dateStr: string;
  dayNum: number;
  weekdayIndex: number; // 0 = T2 ... 6 = CN
  inMonth: boolean;
}

export interface CalendarExtensionHistoryItem {
  id: string;
  taskId: string;
  taskCode: string;
  taskTitle: string;
  domainId: string;
  domainName: string;
  domainColorKey: DomainColorKey;
  targetType: 'task' | 'stage';
  targetTitle: string;
  initialDueDate: string;
  previousDueDate: string;
  newDueDate: string;
  reason: string;
  extendedAt: string;
  notes: string;
  createdAt: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates strict YYYY-MM-DD calendar date strings. Never fabricates missing dates.
 */
export function isValidIsoDate(value?: string): value is string {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  Cao: 0,
  'Trung bình': 1,
  Thấp: 2,
};

function computeCalendarState(
  isCompleted: boolean,
  isPaused: boolean,
  daysDelta: number,
  status: TaskStatus | StageStatus,
  dueSoonWindowDays: number
): { calendarState: CalendarStateKey; stateLabel: string } {
  if (isCompleted) {
    return { calendarState: 'completed', stateLabel: 'Đã hoàn thành' };
  }
  if (isPaused) {
    return { calendarState: 'paused', stateLabel: 'Tạm hoãn' };
  }
  if (daysDelta < 0) {
    return {
      calendarState: 'overdue',
      stateLabel: `Quá hạn ${Math.abs(daysDelta)} ngày`,
    };
  }
  if (daysDelta === 0) {
    return {
      calendarState: 'due_soon',
      stateLabel: 'Đến hạn hôm nay',
    };
  }
  if (daysDelta <= dueSoonWindowDays) {
    return {
      calendarState: 'due_soon',
      stateLabel:
        daysDelta === 1 ? 'Sắp đến hạn (ngày mai)' : `Sắp đến hạn (còn ${daysDelta} ngày)`,
    };
  }
  return {
    calendarState: 'in_progress',
    stateLabel:
      status === 'Chưa thực hiện'
        ? 'Chưa thực hiện'
        : status === 'Chờ xử lý'
        ? 'Chờ xử lý'
        : 'Đang thực hiện',
  };
}

function matchesCalendarFilters(
  entry: CalendarDeadlineEntry,
  filters?: CalendarFilterOptions
): boolean {
  if (!filters) return true;
  if (filters.entryTypeFilter && filters.entryTypeFilter !== 'ALL') {
    if (entry.entryType !== filters.entryTypeFilter) return false;
  }
  if (filters.domainId && filters.domainId !== 'ALL') {
    if (entry.task.domainId !== filters.domainId) return false;
  }
  if (filters.priorityFilter && filters.priorityFilter !== 'ALL') {
    if (entry.priority !== filters.priorityFilter) return false;
  }
  if (filters.statusFilter && filters.statusFilter !== 'ALL') {
    const sf = filters.statusFilter;
    if (sf === 'overdue') {
      if (entry.calendarState !== 'overdue') return false;
    } else if (sf === 'due_soon') {
      if (entry.calendarState !== 'due_soon') return false;
    } else if (sf === 'in_progress') {
      if (entry.calendarState !== 'in_progress') return false;
    } else if (sf === 'Hoàn thành') {
      if (!entry.isCompleted) return false;
    } else if (sf === 'Tạm hoãn') {
      if (!entry.isPaused) return false;
    } else if (entry.status !== sf) {
      return false;
    }
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    const hay = [
      entry.taskCode,
      entry.title,
      entry.parentTitle || '',
      entry.domainName,
      entry.domainCode,
      entry.task.description,
      entry.stage?.description || '',
    ]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

/**
 * Directly synchronizes calendar deadline entries from state.tasks & task.stages.
 * - Never fabricates missing start or due dates.
 * - Never injects examReminders or duplicate standalone calendar events.
 * - Extended tasks/stages strictly use their latest currentDueDate.
 */
export function buildCalendarDeadlineEntries(
  tasks: WorkTask[],
  domains: WorkDomain[],
  selectedYear: YearFilterValue,
  now: Date = new Date(),
  reminderDays: number = 2,
  filters?: CalendarFilterOptions
): CalendarDeadlineEntry[] {
  const todayVn = getVietnamTodayIso(now);
  const dueSoonWindowDays = Math.max(2, reminderDays);
  const domainMap = new Map(domains.map((d) => [d.id, d]));
  const scopedTasks = filterTasksByManagementYear(tasks, selectedYear);

  const entries: CalendarDeadlineEntry[] = [];

  for (const task of scopedTasks) {
    const domain = domainMap.get(task.domainId);
    const domainName = domain?.name || 'Khác';
    const domainCode = domain?.code || 'MCV';
    const domainColorKey: DomainColorKey = domain?.colorKey || 'slate';

    // 1. Main Task deadline entry (only when user has provided a valid currentDueDate)
    if (isValidIsoDate(task.currentDueDate)) {
      const dueDate = task.currentDueDate;
      const startDate = isValidIsoDate(task.startDate) ? task.startDate : '';
      const initialDueDate = isValidIsoDate(task.initialDueDate) ? task.initialDueDate : '';
      const taskCompleted = task.status === 'Hoàn thành';
      const taskPaused = task.status === 'Tạm hoãn';
      const daysDelta = diffDaysBetweenDates(todayVn, dueDate);
      const extensions = [...(task.extensions || [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      const isExtended =
        extensions.length > 0 || (Boolean(initialDueDate) && initialDueDate !== dueDate);

      const { calendarState, stateLabel } = computeCalendarState(
        taskCompleted,
        taskPaused,
        daysDelta,
        task.status,
        dueSoonWindowDays
      );

      const entry: CalendarDeadlineEntry = {
        id: `task-${task.id}`,
        entryType: 'task',
        task,
        domain,
        domainName,
        domainCode,
        domainColorKey,
        title: task.title,
        taskCode: task.code,
        startDate,
        initialDueDate,
        dueDate,
        actualCompletedDate: isValidIsoDate(task.actualCompletedDate)
          ? task.actualCompletedDate
          : undefined,
        status: task.status,
        priority: task.priority,
        isCompleted: taskCompleted,
        isPaused: taskPaused,
        isExtended,
        extensions,
        latestExtension: extensions[0] || null,
        daysDelta,
        calendarState,
        stateLabel,
      };

      if (matchesCalendarFilters(entry, filters)) {
        entries.push(entry);
      }
    }

    // 2. Individual Stage deadline entries (only when user has provided stage.currentDueDate)
    const sortedStages = [...(task.stages || [])].sort((a, b) => a.order - b.order);
    for (const stage of sortedStages) {
      if (!isValidIsoDate(stage.currentDueDate)) continue;

      const dueDate = stage.currentDueDate;
      const startDate = isValidIsoDate(stage.startDate) ? stage.startDate : '';
      const initialDueDate = isValidIsoDate(stage.initialDueDate) ? stage.initialDueDate : '';
      const stageCompleted = stage.status === 'Hoàn thành' || task.status === 'Hoàn thành';
      const stagePaused = !stageCompleted && (stage.status === 'Tạm hoãn' || task.status === 'Tạm hoãn');
      const daysDelta = diffDaysBetweenDates(todayVn, dueDate);
      const extensions = [...(stage.extensions || [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      const isExtended =
        extensions.length > 0 || (Boolean(initialDueDate) && initialDueDate !== dueDate);

      const effectiveStatus: StageStatus | TaskStatus =
        task.status === 'Hoàn thành'
          ? 'Hoàn thành'
          : task.status === 'Tạm hoãn' && stage.status !== 'Hoàn thành'
          ? 'Tạm hoãn'
          : stage.status;

      const { calendarState, stateLabel } = computeCalendarState(
        stageCompleted,
        stagePaused,
        daysDelta,
        effectiveStatus,
        dueSoonWindowDays
      );

      const entry: CalendarDeadlineEntry = {
        id: `stage-${task.id}-${stage.id}`,
        entryType: 'stage',
        task,
        stage,
        domain,
        domainName,
        domainCode,
        domainColorKey,
        title: stage.title,
        parentTitle: task.title,
        taskCode: task.code,
        stageOrder: stage.order,
        startDate,
        initialDueDate,
        dueDate,
        actualCompletedDate: isValidIsoDate(stage.actualCompletedDate)
          ? stage.actualCompletedDate
          : undefined,
        status: effectiveStatus,
        priority: stage.priority,
        isCompleted: stageCompleted,
        isPaused: stagePaused,
        isExtended,
        extensions,
        latestExtension: extensions[0] || null,
        daysDelta,
        calendarState,
        stateLabel,
      };

      if (matchesCalendarFilters(entry, filters)) {
        entries.push(entry);
      }
    }
  }

  // Stable chronological + urgency ordering
  entries.sort((a, b) => {
    const dCmp = a.dueDate.localeCompare(b.dueDate);
    if (dCmp !== 0) return dCmp;
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    const pCmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pCmp !== 0) return pCmp;
    if (a.entryType !== b.entryType) return a.entryType === 'task' ? -1 : 1;
    const codeCmp = a.taskCode.localeCompare(b.taskCode);
    if (codeCmp !== 0) return codeCmp;
    return (a.stageOrder || 0) - (b.stageOrder || 0);
  });

  return entries;
}

/**
 * Evaluates plan feasibility across calendar entries:
 * - Multiple active (unfinished, non-paused) deadlines falling on the exact same date
 * - Active entries that are overdue or have near deadlines (<= 2 days in UTC+7)
 * Completed entries are strictly excluded from feasibility & action warnings.
 */
export function computeCalendarFeasibility(
  entries: CalendarDeadlineEntry[]
): CalendarFeasibilitySummary {
  const byDateActive = new Map<string, CalendarDeadlineEntry[]>();
  const overdueEntries: CalendarDeadlineEntry[] = [];
  const nearDeadlineEntries: CalendarDeadlineEntry[] = [];
  const dueSoonEntries: CalendarDeadlineEntry[] = [];
  const completedEntries: CalendarDeadlineEntry[] = [];
  const pausedEntries: CalendarDeadlineEntry[] = [];
  let activeEntriesCount = 0;

  for (const entry of entries) {
    if (entry.isCompleted) {
      completedEntries.push(entry);
      continue;
    }
    if (entry.isPaused) {
      pausedEntries.push(entry);
      continue;
    }

    activeEntriesCount += 1;

    const list = byDateActive.get(entry.dueDate) || [];
    list.push(entry);
    byDateActive.set(entry.dueDate, list);

    if (entry.calendarState === 'overdue') {
      overdueEntries.push(entry);
    } else if (entry.calendarState === 'due_soon') {
      dueSoonEntries.push(entry);
    }
    if (entry.daysDelta >= 0 && entry.daysDelta <= 2) {
      nearDeadlineEntries.push(entry);
    }
  }

  const duplicateDeadlineDates: DuplicateDeadlineGroup[] = [];
  const duplicateDateMap: Record<string, CalendarDeadlineEntry[]> = {};
  for (const [date, list] of byDateActive.entries()) {
    if (list.length >= 2) {
      duplicateDeadlineDates.push({ date, count: list.length, entries: list });
      duplicateDateMap[date] = list;
    }
  }
  duplicateDeadlineDates.sort((a, b) => a.date.localeCompare(b.date));
  overdueEntries.sort((a, b) => a.daysDelta - b.daysDelta || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  nearDeadlineEntries.sort((a, b) => a.daysDelta - b.daysDelta || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  return {
    duplicateDeadlineDates,
    duplicateDateMap,
    overdueEntries,
    nearDeadlineEntries,
    dueSoonEntries,
    completedEntries,
    pausedEntries,
    activeEntriesCount,
    hasWarnings:
      duplicateDeadlineDates.length > 0 ||
      overdueEntries.length > 0 ||
      nearDeadlineEntries.length > 0,
  };
}

/**
 * Returns tasks whose active [startDate .. currentDueDate] interval spans `dateStr`
 * (excluding tasks without valid startDate/currentDueDate — never fabricates missing dates).
 */
export function getActiveTasksSpanningDate(
  tasks: WorkTask[],
  domains: WorkDomain[],
  selectedYear: YearFilterValue,
  dateStr: string,
  filters?: CalendarFilterOptions
): Array<{ task: WorkTask; domainName: string; domainCode: string; domainColorKey: DomainColorKey }> {
  if (!isValidIsoDate(dateStr)) return [];
  const domainMap = new Map(domains.map((d) => [d.id, d]));
  const scoped = filterTasksByManagementYear(tasks, selectedYear);
  const results: Array<{
    task: WorkTask;
    domainName: string;
    domainCode: string;
    domainColorKey: DomainColorKey;
  }> = [];

  for (const task of scoped) {
    if (!isValidIsoDate(task.startDate) || !isValidIsoDate(task.currentDueDate)) continue;
    if (task.startDate > dateStr || task.currentDueDate <= dateStr) continue;
    if (filters?.domainId && filters.domainId !== 'ALL' && task.domainId !== filters.domainId) {
      continue;
    }
    if (
      filters?.priorityFilter &&
      filters.priorityFilter !== 'ALL' &&
      task.priority !== filters.priorityFilter
    ) {
      continue;
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const dom = domainMap.get(task.domainId);
      const hay = `${task.code} ${task.title} ${dom?.name || ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const dom = domainMap.get(task.domainId);
    results.push({
      task,
      domainName: dom?.name || 'Khác',
      domainCode: dom?.code || 'MCV',
      domainColorKey: dom?.colorKey || 'slate',
    });
  }

  return results.sort((a, b) => a.task.currentDueDate.localeCompare(b.task.currentDueDate));
}

/**
 * Collects all deadline change / extension records across filtered tasks & stages for lookup.
 */
export function collectAllExtensionHistoryEntries(
  tasks: WorkTask[],
  domains: WorkDomain[],
  selectedYear: YearFilterValue,
  domainFilter: string = 'ALL',
  search: string = ''
): CalendarExtensionHistoryItem[] {
  const domainMap = new Map(domains.map((d) => [d.id, d]));
  const scoped = filterTasksByManagementYear(tasks, selectedYear);
  const items: CalendarExtensionHistoryItem[] = [];
  const q = search.trim().toLowerCase();

  for (const task of scoped) {
    if (domainFilter !== 'ALL' && task.domainId !== domainFilter) continue;
    const dom = domainMap.get(task.domainId);
    const domainName = dom?.name || 'Khác';
    const domainColorKey: DomainColorKey = dom?.colorKey || 'slate';

    for (const ext of task.extensions || []) {
      const rec: CalendarExtensionHistoryItem = {
        id: ext.id,
        taskId: task.id,
        taskCode: task.code,
        taskTitle: task.title,
        domainId: task.domainId,
        domainName,
        domainColorKey,
        targetType: 'task',
        targetTitle: task.title,
        initialDueDate: ext.initialDueDate,
        previousDueDate: ext.previousDueDate,
        newDueDate: ext.newDueDate,
        reason: ext.reason,
        extendedAt: ext.extendedAt,
        notes: ext.notes,
        createdAt: ext.createdAt,
      };
      if (
        !q ||
        `${rec.taskCode} ${rec.taskTitle} ${rec.reason} ${rec.notes}`.toLowerCase().includes(q)
      ) {
        items.push(rec);
      }
    }

    for (const stage of task.stages || []) {
      for (const ext of stage.extensions || []) {
        const rec: CalendarExtensionHistoryItem = {
          id: ext.id,
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          domainName,
          domainColorKey,
          targetType: 'stage',
          targetTitle: stage.title,
          initialDueDate: ext.initialDueDate,
          previousDueDate: ext.previousDueDate,
          newDueDate: ext.newDueDate,
          reason: ext.reason,
          extendedAt: ext.extendedAt,
          notes: ext.notes,
          createdAt: ext.createdAt,
        };
        if (
          !q ||
          `${rec.taskCode} ${rec.taskTitle} ${rec.targetTitle} ${rec.reason} ${rec.notes}`
            .toLowerCase()
            .includes(q)
        ) {
          items.push(rec);
        }
      }
    }
  }

  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseUtcDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

/**
 * Pure UTC-safe period grid builder for Month, Week, and Day views (Mon-first).
 */
export function buildCalendarPeriodCells(
  subMode: CalendarSubMode,
  cursorDateStr: string,
  selectedDateStr: string
): {
  cells: CalendarDayCell[];
  periodTitle: string;
  rangeStart: string;
  rangeEnd: string;
} {
  const safeCursor = isValidIsoDate(cursorDateStr) ? cursorDateStr : '2026-01-01';
  const safeSelected = isValidIsoDate(selectedDateStr) ? selectedDateStr : safeCursor;

  if (subMode === 'day') {
    const dt = parseUtcDate(safeSelected);
    const weekdayIndex = (dt.getUTCDay() + 6) % 7;
    const weekdayNames = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];
    return {
      cells: [
        {
          dateStr: safeSelected,
          dayNum: dt.getUTCDate(),
          weekdayIndex,
          inMonth: true,
        },
      ],
      periodTitle: `${weekdayNames[weekdayIndex]}, ${formatDisplayDate(safeSelected)}`,
      rangeStart: safeSelected,
      rangeEnd: safeSelected,
    };
  }

  if (subMode === 'week') {
    const dt = parseUtcDate(safeCursor);
    const weekdayIndex = (dt.getUTCDay() + 6) % 7;
    const mondayStr = addDaysToIsoDate(safeCursor, -weekdayIndex);
    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      const dateStr = addDaysToIsoDate(mondayStr, i);
      const cellDt = parseUtcDate(dateStr);
      cells.push({
        dateStr,
        dayNum: cellDt.getUTCDate(),
        weekdayIndex: i,
        inMonth: cellDt.getUTCMonth() === dt.getUTCMonth(),
      });
    }
    const rangeStart = cells[0].dateStr;
    const rangeEnd = cells[6].dateStr;
    return {
      cells,
      periodTitle: `Tuần ${formatDisplayDate(rangeStart)} – ${formatDisplayDate(rangeEnd)}`,
      rangeStart,
      rangeEnd,
    };
  }

  // Month grid (always full weeks Mon..Sun)
  const [y, m] = safeCursor.split('-').map(Number);
  const firstOfMonth = new Date(Date.UTC(y, m - 1, 1));
  const lastOfMonth = new Date(Date.UTC(y, m, 0));
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const endOffset = (7 - ((lastOfMonth.getUTCDay() + 6) % 7 + 1)) % 7;

  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(firstOfMonth.getUTCDate() - startOffset);
  const totalDays = startOffset + lastOfMonth.getUTCDate() + endOffset;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    const dt = new Date(gridStart);
    dt.setUTCDate(gridStart.getUTCDate() + i);
    cells.push({
      dateStr: formatUtcDate(dt),
      dayNum: dt.getUTCDate(),
      weekdayIndex: i % 7,
      inMonth: dt.getUTCMonth() === m - 1 && dt.getUTCFullYear() === y,
    });
  }

  return {
    cells,
    periodTitle: `Tháng ${String(m).padStart(2, '0')} / ${y}`,
    rangeStart: cells[0].dateStr,
    rangeEnd: cells[cells.length - 1].dateStr,
  };
}

export function shiftCalendarCursor(
  subMode: CalendarSubMode,
  dateStr: string,
  delta: -1 | 1
): string {
  const safe = isValidIsoDate(dateStr) ? dateStr : '2026-01-01';
  if (subMode === 'day') return addDaysToIsoDate(safe, delta);
  if (subMode === 'week') return addDaysToIsoDate(safe, delta * 7);

  const [y, m] = safe.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  return formatUtcDate(target);
}
