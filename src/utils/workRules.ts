import {
  ActivityLog,
  AnnualReportFilters,
  DeadlineStatus,
  ExamReminder,
  InspectionReminder,
  ManagedYear,
  PriorityLevel,
  SystemNotification,
  TaskStatus,
  TodayWorkGroupKey,
  TodayWorkItem,
  TodayWorkSortKey,
  WordReportSections,
  WorkDomain,
  WorkStage,
  WorkTask,
  WorkTemplate,
  WorkTemplateStage,
  YearFilterValue,
  YearStatus,
} from '../types/work';
import { getNextTaskCodePreview } from './taskCode';

export function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns YYYY-MM-DD in Vietnam Standard Time (UTC+7).
 */
export function getVietnamTodayIso(now: Date = new Date()): string {
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = vnTime.getUTCFullYear();
  const m = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnTime.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Converts an ISO timestamp to YYYY-MM-DD in Vietnam Standard Time (UTC+7).
 */
export function getVietnamIsoDateFromTimestamp(isoStr: string): string {
  if (!isoStr) return '';
  if (isoStr.length === 10) return isoStr;
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return isoStr.slice(0, 10);
  return getVietnamTodayIso(parsed);
}

/**
 * Adds a whole number of calendar days to an ISO date string (YYYY-MM-DD).
 */
export function addDaysToIsoDate(dateStr: string, offsetDays: number): string {
  const base = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setUTCDate(base.getUTCDate() + Math.round(offsetDays));
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getVietnamCurrentYear(now: Date = new Date()): number {
  return Number(getVietnamTodayIso(now).slice(0, 4));
}

export function isValidCalendarDateParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function isValidIsoCalendarDate(isoStr?: string): boolean {
  if (!isoStr || typeof isoStr !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoStr.trim());
  if (!m) return false;
  return isValidCalendarDateParts(Number(m[1]), Number(m[2]), Number(m[3]));
}

/**
 * Strictly parses a Vietnamese dd/mm/yyyy (or dd-mm-yyyy) user input string into YYYY-MM-DD.
 * Never swaps day and month, and rejects non-existent calendar dates (e.g. 31/02/2026, 29/02/2025).
 */
export function parseVietnameseDateInput(raw: string): {
  ok: boolean;
  iso?: string;
  error?: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' };
  }
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: `Định dạng ngày "${trimmed}" không hợp lệ. Vui lòng nhập theo chuẩn dd/mm/yyyy (ví dụ: 05/12/2026).`,
    };
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12) {
    return {
      ok: false,
      error: `Tháng ${month} không hợp lệ trong "${trimmed}". Định dạng bắt buộc là dd/mm/yyyy (Ngày/Tháng/Năm).`,
    };
  }
  if (!isValidCalendarDateParts(year, month, day)) {
    return {
      ok: false,
      error: `Ngày ${trimmed} không tồn tại trong lịch.`,
    };
  }
  return {
    ok: true,
    iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function formatDisplayDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const trimmed = dateStr.trim();
  const isoDay = trimmed.length > 10 && trimmed.includes('T')
    ? getVietnamIsoDateFromTimestamp(trimmed)
    : trimmed.slice(0, 10);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (!parts) return trimmed;
  return `${parts[3]}/${parts[2]}/${parts[1]}`;
}

export function formatDisplayDateTime(isoStr?: string): string {
  if (!isoStr) return '—';
  const trimmed = isoStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDisplayDate(trimmed);
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const min = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function diffDaysBetweenDates(fromDateStr: string, toDateStr: string): number {
  const from = new Date(`${fromDateStr.slice(0, 10)}T00:00:00Z`);
  const to = new Date(`${toDateStr.slice(0, 10)}T00:00:00Z`);
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Calculates task progress percentage (0..100).
 * When stages exist: (completed stages / total stages) * 100 rounded to 1 decimal.
 * When no stages exist: returns clamped manualProgress.
 */
export function calculateTaskProgress(task: Pick<WorkTask, 'stages' | 'manualProgress'>): number {
  if (task.stages && task.stages.length > 0) {
    const completed = task.stages.filter((s) => s.status === 'Hoàn thành').length;
    const raw = (completed / task.stages.length) * 100;
    return Math.round(raw * 10) / 10;
  }
  const manual = Number.isFinite(task.manualProgress) ? task.manualProgress : 0;
  return Math.max(0, Math.min(100, Math.round(manual * 10) / 10));
}

/**
 * Derives task processing status from progress while respecting manual states
 * ('Tạm hoãn', 'Chờ xử lý' when < 100%).
 */
export function deriveStatusFromProgress(
  progress: number,
  currentStatus: TaskStatus,
  preservePending = false
): TaskStatus {
  if (currentStatus === 'Tạm hoãn') {
    return 'Tạm hoãn';
  }
  if (preservePending && currentStatus === 'Chờ xử lý' && progress < 100) {
    return 'Chờ xử lý';
  }
  if (progress <= 0) return 'Chưa thực hiện';
  if (progress >= 100) return 'Hoàn thành';
  return 'Đang thực hiện';
}

/**
 * Computes resumed status from current progress when resuming a paused task.
 */
export function getResumedStatusFromProgress(progress: number): TaskStatus {
  if (progress <= 0) return 'Chưa thực hiện';
  if (progress >= 100) return 'Hoàn thành';
  return 'Đang thực hiện';
}

/**
 * Validates pausing a task: completed tasks cannot be paused; pause reason is mandatory.
 */
export function canPauseTask(task: Pick<WorkTask, 'status'>, reason: string): { ok: boolean; error?: string } {
  if (task.status === 'Hoàn thành') {
    return { ok: false, error: 'Công việc đã hoàn thành không thể chuyển sang trạng thái Tạm hoãn.' };
  }
  if (!reason || reason.trim().length < 2) {
    return { ok: false, error: 'Vui lòng nhập lý do tạm hoãn trước khi xác nhận.' };
  }
  return { ok: true };
}

/**
 * Computes deadline status independently of task processing status.
 */
export function getDeadlineStatus(
  dueDateStr: string,
  isCompleted: boolean,
  todayStr: string
): DeadlineStatus {
  if (isCompleted) return 'Đã hoàn thành';
  const daysLeft = diffDaysBetweenDates(todayStr, dueDateStr);
  if (daysLeft < 0) return 'Quá hạn';
  if (daysLeft === 0) return 'Đến hạn hôm nay';
  if (daysLeft <= 2) return 'Sắp đến hạn gấp';
  if (daysLeft <= 7) return 'Sắp đến hạn';
  return 'Còn trên 7 ngày';
}

/**
 * Checks whether completing/starting a sequential stage violates predecessor ordering.
 */
export function checkSequentialStageWarning(
  stages: WorkStage[],
  targetStageId: string
): string | null {
  const sorted = [...stages].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((s) => s.id === targetStageId);
  if (idx <= 0) return null;
  const target = sorted[idx];
  if (!target.sequential) return null;
  const incompletePredecessors = sorted
    .slice(0, idx)
    .filter((s) => s.sequential && s.status !== 'Hoàn thành');
  if (incompletePredecessors.length === 0) return null;
  const names = incompletePredecessors.map((s) => `"${s.title}"`).join(', ');
  return `Cảnh báo trình tự: Công đoạn này được thiết lập thực hiện tuần tự nhưng các công đoạn trước (${names}) chưa hoàn thành.`;
}

/**
 * Validates domain deletion rule: cannot delete if any task belongs to the domain.
 */
export function canDeleteDomain(
  domainId: string,
  tasks: Pick<WorkTask, 'domainId'>[]
): { ok: boolean; error?: string } {
  const hasTasks = tasks.some((t) => t.domainId === domainId);
  if (hasTasks) {
    return {
      ok: false,
      error:
        'Không thể xóa mảng công việc này vì vẫn còn công việc bên trong. Vui lòng xóa toàn bộ công việc thuộc mảng trước khi thực hiện.',
    };
  }
  return { ok: true };
}

/**
 * Year Catalog Management Helpers (15.1 - 15.8)
 */
export function getTaskManagementYear(
  task: Pick<WorkTask, 'managementYear' | 'createdAt' | 'startDate'>
): number {
  if (Number.isFinite(task.managementYear) && task.managementYear > 0) {
    return task.managementYear;
  }
  const fromCreated = Number(getVietnamIsoDateFromTimestamp(task.createdAt || '').slice(0, 4));
  if (Number.isFinite(fromCreated) && fromCreated > 0) return fromCreated;
  const fromStart = Number((task.startDate || '').slice(0, 4));
  return Number.isFinite(fromStart) && fromStart > 0 ? fromStart : getVietnamCurrentYear();
}

export function sortManagedYearsNewestFirst(years: ManagedYear[]): ManagedYear[] {
  return [...years].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return b.startDate.localeCompare(a.startDate);
  });
}

export function extractNumericYearFromInput(name: string, startDate: string): number {
  const match = /\b(19\d{2}|20\d{2}|21\d{2})\b/.exec(name);
  if (match) return Number(match[1]);
  const fromStart = Number((startDate || '').slice(0, 4));
  if (Number.isFinite(fromStart) && fromStart >= 1900 && fromStart <= 2199) {
    return fromStart;
  }
  return getVietnamCurrentYear();
}

export function validateYearInput(
  input: {
    name: string;
    startDate: string;
    endDate: string;
    status?: YearStatus;
  },
  existingYears: ManagedYear[],
  editingId?: string
): { ok: boolean; year?: number; error?: string } {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { ok: false, error: 'Vui lòng nhập tên năm quản lý.' };
  }
  if (!input.startDate || !input.endDate) {
    return { ok: false, error: 'Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.' };
  }
  if (!isValidIsoCalendarDate(input.startDate) || !isValidIsoCalendarDate(input.endDate)) {
    return { ok: false, error: 'Ngày bắt đầu hoặc ngày kết thúc không hợp lệ (chuẩn dd/mm/yyyy).' };
  }
  if (input.endDate < input.startDate) {
    return { ok: false, error: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.' };
  }

  const editingItem = editingId ? existingYears.find((item) => item.id === editingId) : undefined;
  const derivedYear = editingItem
    ? editingItem.year
    : extractNumericYearFromInput(trimmedName, input.startDate);

  const startY = Number(input.startDate.slice(0, 4));
  const endY = Number(input.endDate.slice(0, 4));
  if (!Number.isFinite(startY) || !Number.isFinite(endY) || derivedYear < 1900 || derivedYear > 2199) {
    return { ok: false, error: 'Năm quản lý hoặc khoảng thời gian không hợp lệ.' };
  }

  const normalized = trimmedName.toLowerCase();
  const duplicate = existingYears.find((item) => {
    if (editingId && item.id === editingId) return false;
    if (item.name.trim().toLowerCase() === normalized) return true;
    return !editingItem && item.year === derivedYear;
  });

  if (duplicate) {
    return {
      ok: false,
      error: `Năm "${duplicate.name}" (${duplicate.year}) đã tồn tại trong hệ thống. Không thể tạo trùng lặp.`,
    };
  }

  return { ok: true, year: derivedYear };
}

export function canDeleteManagedYear(
  targetYear: Pick<ManagedYear, 'year' | 'name'>,
  tasks: Pick<WorkTask, 'managementYear' | 'createdAt' | 'startDate'>[],
  defaultYear: number | null
): { ok: boolean; linkedCount: number; error?: string } {
  const linkedCount = tasks.filter((t) => getTaskManagementYear(t) === targetYear.year).length;

  if (defaultYear !== null && targetYear.year === defaultYear) {
    return {
      ok: false,
      linkedCount,
      error:
        'Không thể xóa năm đang được chọn làm năm mặc định. Vui lòng chọn một năm khác làm năm mặc định trước khi xóa.',
    };
  }

  if (linkedCount > 0) {
    return {
      ok: false,
      linkedCount,
      error: `Không thể xóa năm "${targetYear.name}" vì đang có ${linkedCount} công việc liên kết. Vui lòng chuyển các công việc sang năm khác hoặc thực hiện lưu trữ/khóa năm trước khi xóa.`,
    };
  }

  return { ok: true, linkedCount: 0 };
}

export function isYearLocked(year: number, managedYears: ManagedYear[]): boolean {
  const found = managedYears.find((y) => y.year === year);
  return found?.status === 'Đã khóa';
}

export function resolveActiveDefaultYear(
  defaultYear: number | null | undefined,
  managedYears: ManagedYear[]
): number | null {
  if (typeof defaultYear !== 'number' || !Number.isFinite(defaultYear)) {
    return null;
  }
  const exists = managedYears.some((y) => y.year === defaultYear);
  return exists ? defaultYear : null;
}

export function doesDateMatchYearFilter(
  dateStr: string | undefined,
  selectedYear: YearFilterValue,
  managedYears: ManagedYear[] = []
): boolean {
  if (selectedYear === 'ALL') return true;
  if (selectedYear === null) return false;
  if (!dateStr) return false;
  const isoDay = dateStr.slice(0, 10);
  const managed = managedYears.find((y) => y.year === selectedYear);
  if (managed && managed.startDate && managed.endDate) {
    return isoDay >= managed.startDate && isoDay <= managed.endDate;
  }
  return Number(isoDay.slice(0, 4)) === selectedYear;
}

export function getEffectiveCreationYear(
  selectedYear: YearFilterValue,
  defaultYear: number | null,
  managedYears: ManagedYear[]
): number {
  if (typeof selectedYear === 'number') {
    if (!isYearLocked(selectedYear, managedYears)) {
      return selectedYear;
    }
  }
  if (typeof defaultYear === 'number' && !isYearLocked(defaultYear, managedYears)) {
    return defaultYear;
  }
  const firstUnlocked = sortManagedYearsNewestFirst(managedYears).find(
    (y) => y.status !== 'Đã khóa'
  );
  return firstUnlocked ? firstUnlocked.year : defaultYear ?? getVietnamCurrentYear();
}

export function filterTasksByManagementYear(
  tasks: WorkTask[],
  selectedYear: YearFilterValue
): WorkTask[] {
  if (selectedYear === 'ALL') return tasks;
  if (selectedYear === null) return [];
  return tasks.filter((t) => getTaskManagementYear(t) === selectedYear);
}

/**
 * Generates unique sequential codes like MCV-05 or CV-2026-009.
 */
export function generateUniqueDomainCode(domains: Pick<WorkDomain, 'code'>[]): string {
  const existing = new Set(domains.map((d) => d.code.toUpperCase()));
  let idx = domains.length + 1;
  while (existing.has(`MCV-${String(idx).padStart(2, '0')}`)) {
    idx += 1;
  }
  return `MCV-${String(idx).padStart(2, '0')}`;
}

export function generateUniqueTaskCode(
  tasks: Pick<WorkTask, 'code'>[],
  year: number,
  counters?: Record<string, number>
): string {
  return getNextTaskCodePreview(year, counters, tasks).code;
}

function formatRemainingDuration(msDiff: number): string {
  const totalMins = Math.max(1, Math.round(msDiff / (1000 * 60)));
  if (totalMins < 60) {
    return `Còn ${totalMins} phút`;
  }
  if (totalMins < 24 * 60) {
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return mins > 0 ? `Còn ${hrs} giờ ${mins} phút` : `Còn ${hrs} giờ`;
  }
  const totalHours = Math.round(msDiff / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hrs = totalHours % 24;
  return hrs > 0 ? `Còn ${days} ngày ${hrs} giờ` : `Còn ${days} ngày`;
}

export interface ExamReminderComputed {
  reminder: ExamReminder;
  examDateTime: Date;
  reminderTriggerTime: Date;
  scheduleKey: string;
  hoursRemaining: number;
  isWithin24hWindow: boolean;
  isPast: boolean;
  shouldTrigger24hNotification: boolean;
  remainingLabel: string;
}

/**
 * Evaluates an exam/invigilation reminder for the 24h notification rule.
 */
export function evaluateExamReminder(
  reminder: ExamReminder,
  now: Date
): ExamReminderComputed {
  const examDateTime = new Date(`${reminder.examDate}T${reminder.startTime}:00+07:00`);
  const reminderTriggerTime = new Date(examDateTime.getTime() - 24 * 60 * 60 * 1000);
  const scheduleKey = `${reminder.examDate}_${reminder.startTime}`;
  const msDiff = examDateTime.getTime() - now.getTime();
  const hoursRemaining = msDiff / (1000 * 60 * 60);
  const isPast = msDiff < 0;
  const isCancelled = Boolean(reminder.cancelled);
  const isCompleted = Boolean(reminder.completed);
  const isWithin24hWindow =
    !isCancelled &&
    !isCompleted &&
    !isPast &&
    now.getTime() >= reminderTriggerTime.getTime();
  const shouldTrigger24hNotification =
    isWithin24hWindow && reminder.notifiedKey !== scheduleKey;

  let remainingLabel = '';
  if (isCancelled) {
    remainingLabel = 'Đã hủy lịch';
  } else if (isCompleted) {
    remainingLabel = 'Đã hoàn thành';
  } else if (isPast) {
    remainingLabel = 'Đã diễn ra';
  } else {
    remainingLabel = formatRemainingDuration(msDiff);
  }

  return {
    reminder,
    examDateTime,
    reminderTriggerTime,
    scheduleKey,
    hoursRemaining,
    isWithin24hWindow,
    isPast,
    shouldTrigger24hNotification,
    remainingLabel,
  };
}

/**
 * Returns active exam reminders inside the 24h pre-exam window, sorted chronologically.
 * Completed and cancelled schedules are strictly excluded.
 */
export function getActiveHeaderExamReminders(
  reminders: ExamReminder[],
  now: Date
): ExamReminderComputed[] {
  return reminders
    .map((rem) => evaluateExamReminder(rem, now))
    .filter((ev) => ev.isWithin24hWindow)
    .sort((a, b) => a.examDateTime.getTime() - b.examDateTime.getTime());
}

/**
 * Formats the exact Header text banner string required for upcoming exam/invigilation alerts.
 */
export function formatHeaderExamReminderText(reminder: ExamReminder): string {
  const dateDisplay = formatDisplayDate(reminder.examDate);
  const loc = reminder.location?.trim() || 'Chưa cập nhật địa điểm';
  const titlePart = reminder.title?.trim() ? ` ${reminder.title.trim()}` : '';
  return `Nhắc lịch: Bạn có lịch tổ chức thi, coi thi${titlePart} vào ngày ${dateDisplay} lúc ${reminder.startTime} tại ${loc}.`;
}

export function getExamScheduleBucket(
  reminder: ExamReminder,
  now: Date
): 'upcoming' | 'past' {
  if (reminder.cancelled || reminder.completed) return 'past';
  const ev = evaluateExamReminder(reminder, now);
  return ev.isPast ? 'past' : 'upcoming';
}

export function filterExamReminders(
  reminders: ExamReminder[],
  options: {
    search?: string;
    examFormat?: string;
    fromDate?: string;
    toDate?: string;
    bucket?: 'ALL' | 'upcoming' | 'past';
  },
  now: Date = new Date()
): ExamReminder[] {
  const q = (options.search || '').trim().toLowerCase();
  const fmt = options.examFormat || 'ALL';
  const bucket = options.bucket || 'ALL';

  return reminders.filter((rem) => {
    if (bucket !== 'ALL' && getExamScheduleBucket(rem, now) !== bucket) {
      return false;
    }
    if (fmt !== 'ALL' && (rem.examFormat || '') !== fmt) {
      return false;
    }
    if (options.fromDate && rem.examDate < options.fromDate) return false;
    if (options.toDate && rem.examDate > options.toDate) return false;
    if (q) {
      const hay = `${rem.title} ${rem.examFormat || ''} ${rem.location} ${rem.proctor || ''} ${rem.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface InspectionReminderComputed {
  reminder: InspectionReminder;
  inspectionDateTime: Date;
  reminderTriggerTime: Date;
  scheduleKey: string;
  hoursRemaining: number;
  isWithin24hWindow: boolean;
  isPast: boolean;
  shouldTrigger24hNotification: boolean;
  remainingLabel: string;
}

/**
 * Evaluates an inspection schedule reminder for the 24h notification rule in UTC+7.
 */
export function evaluateInspectionReminder(
  reminder: InspectionReminder,
  now: Date
): InspectionReminderComputed {
  const inspectionDateTime = new Date(`${reminder.inspectionDate}T${reminder.startTime}:00+07:00`);
  const reminderTriggerTime = new Date(inspectionDateTime.getTime() - 24 * 60 * 60 * 1000);
  const scheduleKey = `${reminder.inspectionDate}_${reminder.startTime}`;
  const msDiff = inspectionDateTime.getTime() - now.getTime();
  const hoursRemaining = msDiff / (1000 * 60 * 60);
  const isPast = msDiff < 0;
  const isCancelled = Boolean(reminder.cancelled);
  const isCompleted = Boolean(reminder.completed);
  const isWithin24hWindow =
    !isCancelled &&
    !isCompleted &&
    !isPast &&
    now.getTime() >= reminderTriggerTime.getTime();
  const shouldTrigger24hNotification =
    isWithin24hWindow && reminder.notifiedKey !== scheduleKey;

  let remainingLabel = '';
  if (isCancelled) {
    remainingLabel = 'Đã hủy lịch';
  } else if (isCompleted) {
    remainingLabel = 'Đã hoàn thành';
  } else if (isPast) {
    remainingLabel = 'Đã diễn ra';
  } else {
    remainingLabel = formatRemainingDuration(msDiff);
  }

  return {
    reminder,
    inspectionDateTime,
    reminderTriggerTime,
    scheduleKey,
    hoursRemaining,
    isWithin24hWindow,
    isPast,
    shouldTrigger24hNotification,
    remainingLabel,
  };
}

/**
 * Returns active inspection reminders inside the 24h window, sorted chronologically.
 * Completed and cancelled schedules are strictly excluded.
 */
export function getActiveHeaderInspectionReminders(
  reminders: InspectionReminder[],
  now: Date
): InspectionReminderComputed[] {
  return reminders
    .map((rem) => evaluateInspectionReminder(rem, now))
    .filter((ev) => ev.isWithin24hWindow)
    .sort((a, b) => a.inspectionDateTime.getTime() - b.inspectionDateTime.getTime());
}

/**
 * Formats the exact Header text banner string required for upcoming inspection alerts.
 */
export function formatHeaderInspectionReminderText(reminder: InspectionReminder): string {
  const dateDisplay = formatDisplayDate(reminder.inspectionDate);
  const loc = reminder.location?.trim() || 'Chưa cập nhật địa điểm';
  const titlePart = reminder.title?.trim() ? ` ${reminder.title.trim()}` : '';
  return `Nhắc lịch: Bạn có lịch thanh tra${titlePart} vào ngày ${dateDisplay} lúc ${reminder.startTime} tại ${loc}.`;
}

export function getInspectionScheduleBucket(
  reminder: InspectionReminder,
  now: Date
): 'upcoming' | 'past' {
  if (reminder.cancelled || reminder.completed) return 'past';
  const ev = evaluateInspectionReminder(reminder, now);
  return ev.isPast ? 'past' : 'upcoming';
}

export function filterInspectionReminders(
  reminders: InspectionReminder[],
  options: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    bucket?: 'ALL' | 'upcoming' | 'past';
  },
  now: Date = new Date()
): InspectionReminder[] {
  const q = (options.search || '').trim().toLowerCase();
  const bucket = options.bucket || 'ALL';

  return reminders.filter((rem) => {
    if (bucket !== 'ALL' && getInspectionScheduleBucket(rem, now) !== bucket) {
      return false;
    }
    if (options.fromDate && rem.inspectionDate < options.fromDate) return false;
    if (options.toDate && rem.inspectionDate > options.toDate) return false;
    if (q) {
      const hay = `${rem.title} ${rem.content || ''} ${rem.location} ${rem.inspectedUnit || ''} ${rem.participants || ''} ${rem.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type UnifiedHeaderReminderItem =
  | {
      kind: 'exam';
      id: string;
      title: string;
      date: string;
      startTime: string;
      endTime?: string;
      location: string;
      eventDateTime: Date;
      remainingLabel: string;
      headerText: string;
      typeLabel: string;
      reminder: ExamReminder;
    }
  | {
      kind: 'inspection';
      id: string;
      title: string;
      date: string;
      startTime: string;
      endTime?: string;
      location: string;
      eventDateTime: Date;
      remainingLabel: string;
      headerText: string;
      typeLabel: string;
      reminder: InspectionReminder;
    };

/**
 * Integrates ALL active 24h exam & inspection reminders simultaneously without overwriting or hiding any concurrent schedule.
 */
export function getUnifiedActiveHeaderReminders(
  examReminders: ExamReminder[],
  inspectionReminders: InspectionReminder[],
  now: Date
): UnifiedHeaderReminderItem[] {
  const activeExams: UnifiedHeaderReminderItem[] = getActiveHeaderExamReminders(examReminders, now).map(
    (ev) => ({
      kind: 'exam',
      id: ev.reminder.id,
      title: ev.reminder.title,
      date: ev.reminder.examDate,
      startTime: ev.reminder.startTime,
      endTime: ev.reminder.endTime,
      location: ev.reminder.location,
      eventDateTime: ev.examDateTime,
      remainingLabel: ev.remainingLabel,
      headerText: formatHeaderExamReminderText(ev.reminder),
      typeLabel: 'Lịch tổ chức thi, coi thi',
      reminder: ev.reminder,
    })
  );

  const activeInspections: UnifiedHeaderReminderItem[] = getActiveHeaderInspectionReminders(
    inspectionReminders,
    now
  ).map((ev) => ({
    kind: 'inspection',
    id: ev.reminder.id,
    title: ev.reminder.title,
    date: ev.reminder.inspectionDate,
    startTime: ev.reminder.startTime,
    endTime: ev.reminder.endTime,
    location: ev.reminder.location,
    eventDateTime: ev.inspectionDateTime,
    remainingLabel: ev.remainingLabel,
    headerText: formatHeaderInspectionReminderText(ev.reminder),
    typeLabel: 'Lịch thanh tra',
    reminder: ev.reminder,
  }));

  return [...activeExams, ...activeInspections].sort((a, b) => {
    const tDiff = a.eventDateTime.getTime() - b.eventDateTime.getTime();
    if (tDiff !== 0) return tDiff;
    if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
    const titleCmp = a.title.localeCompare(b.title, 'vi');
    if (titleCmp !== 0) return titleCmp;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Generates real-time notifications across tasks, stages, stale tasks, high priority, 24h exam alerts, and 24h inspection alerts.
 */
export function generateSystemNotifications(
  tasks: WorkTask[],
  examReminders: ExamReminder[],
  reminderDays: number,
  now: Date,
  readIds: Set<string>,
  inspectionReminders: InspectionReminder[] = []
): SystemNotification[] {
  const todayStr = getVietnamTodayIso(now);
  const notifications: SystemNotification[] = [];

  for (const rem of examReminders) {
    if (rem.cancelled || rem.completed) continue;
    const ev = evaluateExamReminder(rem, now);
    if (ev.isWithin24hWindow) {
      const id = `exam_24h_${rem.id}_${ev.scheduleKey}`;
      notifications.push({
        id,
        category: 'exam_24h',
        title: `Nhắc lịch thi/coi thi (24h): ${rem.title}`,
        subtitle: `${rem.startTime} ngày ${formatDisplayDate(rem.examDate)}${rem.location ? ` · ${rem.location}` : ''} · ${ev.remainingLabel}`,
        targetType: 'exam',
        reminderId: rem.id,
        dueDate: rem.examDate,
        urgencyRank: 0,
        read: rem.seen || readIds.has(id),
        createdAt: ev.reminderTriggerTime.toISOString(),
      });
    }
  }

  for (const rem of inspectionReminders) {
    if (rem.cancelled || rem.completed) continue;
    const ev = evaluateInspectionReminder(rem, now);
    if (ev.isWithin24hWindow) {
      const id = `inspection_24h_${rem.id}_${ev.scheduleKey}`;
      notifications.push({
        id,
        category: 'inspection_24h',
        title: `Nhắc lịch thanh tra (24h): ${rem.title}`,
        subtitle: `${rem.startTime} ngày ${formatDisplayDate(rem.inspectionDate)}${rem.location ? ` · ${rem.location}` : ''} · ${ev.remainingLabel}`,
        targetType: 'inspection',
        reminderId: rem.id,
        dueDate: rem.inspectionDate,
        urgencyRank: 0,
        read: rem.seen || readIds.has(id),
        createdAt: ev.reminderTriggerTime.toISOString(),
      });
    }
  }

  for (const task of tasks) {
    if (task.status === 'Hoàn thành') continue;
    const daysLeft = diffDaysBetweenDates(todayStr, task.currentDueDate);

    if (daysLeft < 0) {
      const id = `overdue_${task.id}_${task.currentDueDate}`;
      notifications.push({
        id,
        category: 'overdue',
        title: `Quá hạn (${Math.abs(daysLeft)} ngày): ${task.title}`,
        subtitle: `Mã ${task.code} · Hạn: ${formatDisplayDate(task.currentDueDate)}`,
        targetType: 'task',
        taskId: task.id,
        dueDate: task.currentDueDate,
        urgencyRank: 1,
        read: readIds.has(id),
        createdAt: task.updatedAt,
      });
    } else if (daysLeft === 0) {
      const id = `due_today_${task.id}_${task.currentDueDate}`;
      notifications.push({
        id,
        category: 'due_today',
        title: `Đến hạn hôm nay: ${task.title}`,
        subtitle: `Mã ${task.code} · Tiến độ ${calculateTaskProgress(task)}%`,
        targetType: 'task',
        taskId: task.id,
        dueDate: task.currentDueDate,
        urgencyRank: 2,
        read: readIds.has(id),
        createdAt: task.updatedAt,
      });
    } else if (daysLeft <= reminderDays) {
      const id = `due_soon_${task.id}_${task.currentDueDate}`;
      notifications.push({
        id,
        category: 'due_soon',
        title: `Sắp đến hạn (còn ${daysLeft} ngày): ${task.title}`,
        subtitle: `Mã ${task.code} · Hạn: ${formatDisplayDate(task.currentDueDate)}`,
        targetType: 'task',
        taskId: task.id,
        dueDate: task.currentDueDate,
        urgencyRank: daysLeft <= 2 ? 3 : 4,
        read: readIds.has(id),
        createdAt: task.updatedAt,
      });
    }

    if (task.priority === 'Cao' && daysLeft > reminderDays && task.status !== 'Tạm hoãn') {
      const id = `high_prio_${task.id}`;
      notifications.push({
        id,
        category: 'high_priority',
        title: `Ưu tiên cao: ${task.title}`,
        subtitle: `Mã ${task.code} · Hạn: ${formatDisplayDate(task.currentDueDate)}`,
        targetType: 'task',
        taskId: task.id,
        dueDate: task.currentDueDate,
        urgencyRank: 6,
        read: readIds.has(id),
        createdAt: task.updatedAt,
      });
    }

    // Stage due soon / overdue (skip stages without a supplied due date)
    for (const stage of task.stages) {
      if (stage.status === 'Hoàn thành' || stage.status === 'Tạm hoãn') continue;
      if (!stage.currentDueDate || stage.currentDueDate.length < 10) continue;
      const sDays = diffDaysBetweenDates(todayStr, stage.currentDueDate);
      if (!Number.isFinite(sDays)) continue;
      if (sDays <= reminderDays) {
        const id = `stage_${task.id}_${stage.id}_${stage.currentDueDate}`;
        notifications.push({
          id,
          category: 'stage_due_soon',
          title:
            sDays < 0
              ? `Công đoạn quá hạn: ${stage.title}`
              : sDays === 0
              ? `Công đoạn đến hạn hôm nay: ${stage.title}`
              : `Công đoạn sắp đến hạn (${sDays} ngày): ${stage.title}`,
          subtitle: `Thuộc "${task.title}" · Hạn công đoạn: ${formatDisplayDate(stage.currentDueDate)}`,
          targetType: 'task',
          taskId: task.id,
          stageId: stage.id,
          dueDate: stage.currentDueDate,
          urgencyRank: sDays <= 0 ? 2 : 5,
          read: readIds.has(id),
          createdAt: task.updatedAt,
        });
      }
    }

    // Stale un-updated task (>= 7 days since updatedAt while active)
    if (task.status === 'Đang thực hiện' || task.status === 'Chờ xử lý') {
      const updatedVnDate = getVietnamIsoDateFromTimestamp(task.updatedAt);
      const staleDays = diffDaysBetweenDates(updatedVnDate, todayStr);
      if (staleDays >= 7) {
        const id = `stale_${task.id}_${updatedVnDate}`;
        notifications.push({
          id,
          category: 'stale',
          title: `Chưa cập nhật ${staleDays} ngày: ${task.title}`,
          subtitle: `Mã ${task.code} · Cập nhật gần nhất: ${formatDisplayDate(task.updatedAt)}`,
          targetType: 'task',
          taskId: task.id,
          urgencyRank: 7,
          read: readIds.has(id),
          createdAt: task.updatedAt,
        });
      }
    }
  }

  return notifications.sort((a, b) => a.urgencyRank - b.urgencyRank);
}

export interface DashboardMetrics {
  total: number;
  notStarted: number;
  inProgress: number;
  pending: number;
  completed: number;
  paused: number;
  dueSoon: number;
  overdue: number;
  completionRate: number;
  onTimeCompleted: number;
  overdueCompleted: number;
  domainStats: Array<{
    domain: WorkDomain;
    total: number;
    completed: number;
    inProgress: number;
    overdue: number;
    completionRate: number;
  }>;
  monthlyCompleted: number[]; // length 12
  yearlyTrends: Array<{
    year: number;
    total: number;
    completed: number;
  }>;
  priorityTasks: Array<{
    task: WorkTask;
    progress: number;
    deadlineStatus: DeadlineStatus;
    reasons: string[];
    urgencyScore: number;
  }>;
}

export function getTaskYearByMode(
  task: WorkTask,
  mode: AnnualReportFilters['dateMode']
): number | null {
  if (mode === 'managementYear') {
    return getTaskManagementYear(task);
  }
  let raw = '';
  if (mode === 'createdAt') raw = getVietnamIsoDateFromTimestamp(task.createdAt);
  else if (mode === 'startDate') raw = task.startDate;
  else if (mode === 'actualCompletedDate') raw = task.actualCompletedDate ?? '';
  else if (mode === 'initialDueDate') raw = task.initialDueDate;
  else if (mode === 'currentDueDate') raw = task.currentDueDate;
  if (!raw || raw.length < 4) return null;
  const y = Number(raw.slice(0, 4));
  return Number.isFinite(y) ? y : null;
}

/**
 * Evaluates a task's status at the end of a given reporting year for multi-year accuracy.
 * E.g. if a task created in 2025 was completed in 2026, in the 2025 report it remains unfinished!
 */
export function getTaskSnapshotForYear(
  task: WorkTask,
  reportYear: YearFilterValue
): {
  effectiveStatus: TaskStatus;
  completedInOrBeforeYear: boolean;
  carriedOverToNextYear: boolean;
} {
  if (reportYear === 'ALL' || reportYear === null) {
    return {
      effectiveStatus: task.status,
      completedInOrBeforeYear: task.status === 'Hoàn thành',
      carriedOverToNextYear: task.status !== 'Hoàn thành',
    };
  }

  const yearEnd = `${reportYear}-12-31`;
  const completedYear = task.actualCompletedDate ? Number(task.actualCompletedDate.slice(0, 4)) : null;

  if (task.status === 'Hoàn thành' && completedYear !== null) {
    if (completedYear <= reportYear) {
      return {
        effectiveStatus: 'Hoàn thành',
        completedInOrBeforeYear: true,
        carriedOverToNextYear: false,
      };
    }
    // Completed in a future year relative to reportYear -> unfinished at end of reportYear
    return {
      effectiveStatus: task.startDate <= yearEnd ? 'Đang thực hiện' : 'Chưa thực hiện',
      completedInOrBeforeYear: false,
      carriedOverToNextYear: true,
    };
  }

  return {
    effectiveStatus: task.status,
    completedInOrBeforeYear: false,
    carriedOverToNextYear: task.status !== 'Hoàn thành',
  };
}

export function filterTasksForYearDashboard(
  tasks: WorkTask[],
  selectedYear: YearFilterValue
): WorkTask[] {
  return filterTasksByManagementYear(tasks, selectedYear);
}

export function computeDashboardMetrics(
  allTasks: WorkTask[],
  domains: WorkDomain[],
  selectedYear: YearFilterValue,
  todayStr: string,
  reminderDays: number,
  managedYears: ManagedYear[] = []
): DashboardMetrics {
  const yearTasks = filterTasksForYearDashboard(allTasks, selectedYear);

  let notStarted = 0;
  let inProgress = 0;
  let pending = 0;
  let completed = 0;
  let paused = 0;
  let dueSoon = 0;
  let overdue = 0;
  let onTimeCompleted = 0;
  let overdueCompleted = 0;

  const monthlyCompleted = Array.from({ length: 12 }, () => 0);

  for (const task of yearTasks) {
    if (task.status === 'Chưa thực hiện') notStarted += 1;
    else if (task.status === 'Đang thực hiện') inProgress += 1;
    else if (task.status === 'Chờ xử lý') pending += 1;
    else if (task.status === 'Hoàn thành') completed += 1;
    else if (task.status === 'Tạm hoãn') paused += 1;

    const dl = getDeadlineStatus(task.currentDueDate, task.status === 'Hoàn thành', todayStr);
    if (dl === 'Quá hạn') overdue += 1;
    else if (dl === 'Đến hạn hôm nay' || dl === 'Sắp đến hạn gấp' || dl === 'Sắp đến hạn') {
      const daysLeft = diffDaysBetweenDates(todayStr, task.currentDueDate);
      if (daysLeft <= reminderDays || daysLeft <= 7) {
        dueSoon += 1;
      }
    }

    if (task.status === 'Hoàn thành') {
      const compDate = task.actualCompletedDate || getVietnamIsoDateFromTimestamp(task.updatedAt);
      if (compDate <= task.currentDueDate) {
        onTimeCompleted += 1;
      } else {
        overdueCompleted += 1;
      }
      if (
        selectedYear === 'ALL' ||
        Number(compDate.slice(0, 4)) === selectedYear ||
        getTaskManagementYear(task) === selectedYear
      ) {
        const monthIdx = Number(compDate.slice(5, 7)) - 1;
        if (monthIdx >= 0 && monthIdx < 12) {
          monthlyCompleted[monthIdx] += 1;
        }
      }
    }
  }

  const total = yearTasks.length;
  const completionRate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;

  const domainStats = domains.map((domain) => {
    const dTasks = yearTasks.filter((t) => t.domainId === domain.id);
    const dTotal = dTasks.length;
    const dCompleted = dTasks.filter((t) => t.status === 'Hoàn thành').length;
    const dInProgress = dTasks.filter((t) => t.status === 'Đang thực hiện').length;
    const dOverdue = dTasks.filter(
      (t) => getDeadlineStatus(t.currentDueDate, t.status === 'Hoàn thành', todayStr) === 'Quá hạn'
    ).length;
    const dRate = dTotal > 0 ? Math.round((dCompleted / dTotal) * 1000) / 10 : 0;
    return {
      domain,
      total: dTotal,
      completed: dCompleted,
      inProgress: dInProgress,
      overdue: dOverdue,
      completionRate: dRate,
    };
  });

  // Multi-year trend across all managed years and tasks
  const yearsSet = new Set<number>();
  managedYears.forEach((y) => yearsSet.add(y.year));
  if (typeof selectedYear === 'number') {
    yearsSet.add(selectedYear);
  }
  for (const t of allTasks) {
    yearsSet.add(getTaskManagementYear(t));
  }
  if (yearsSet.size === 0) {
    yearsSet.add(getVietnamCurrentYear());
  }
  const yearlyTrends = Array.from(yearsSet)
    .sort((a, b) => a - b)
    .map((yr) => {
      const yt = allTasks.filter((t) => getTaskManagementYear(t) === yr);
      const yc = yt.filter((t) => t.status === 'Hoàn thành').length;
      return { year: yr, total: yt.length, completed: yc };
    });

  // Priority tasks list
  const priorityTasks: DashboardMetrics['priorityTasks'] = [];
  const prioWeight: Record<PriorityLevel, number> = { Cao: 30, 'Trung bình': 10, Thấp: 0 };

  for (const task of yearTasks) {
    if (task.status === 'Hoàn thành') continue;
    const dl = getDeadlineStatus(task.currentDueDate, false, todayStr);
    const daysLeft = diffDaysBetweenDates(todayStr, task.currentDueDate);
    const dueStage = task.stages.find(
      (s) =>
        s.status !== 'Hoàn thành' &&
        s.status !== 'Tạm hoãn' &&
        diffDaysBetweenDates(todayStr, s.currentDueDate) <= 2
    );

    const reasons: string[] = [];
    let score = prioWeight[task.priority];

    if (dl === 'Quá hạn') {
      reasons.push(`Quá hạn ${Math.abs(daysLeft)} ngày`);
      score += 100;
    } else if (daysLeft === 0) {
      reasons.push('Đến hạn hôm nay');
      score += 80;
    } else if (daysLeft > 0 && daysLeft <= 2) {
      reasons.push(`Sắp đến hạn (${daysLeft} ngày)`);
      score += 60;
    }

    if (task.priority === 'Cao') {
      reasons.push('Ưu tiên cao');
    }
    if (task.status === 'Chờ xử lý') {
      reasons.push('Đang chờ xử lý');
      score += 20;
    }
    if (dueStage) {
      reasons.push(`Công đoạn "${dueStage.title}" sắp/đã đến hạn`);
      score += 25;
    }

    if (reasons.length > 0) {
      priorityTasks.push({
        task,
        progress: calculateTaskProgress(task),
        deadlineStatus: dl,
        reasons,
        urgencyScore: score - Math.min(daysLeft, 30),
      });
    }
  }

  priorityTasks.sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return a.task.currentDueDate.localeCompare(b.task.currentDueDate);
  });

  return {
    total,
    notStarted,
    inProgress,
    pending,
    completed,
    paused,
    dueSoon,
    overdue,
    completionRate,
    onTimeCompleted,
    overdueCompleted,
    domainStats,
    monthlyCompleted,
    yearlyTrends,
    priorityTasks,
  };
}

export function filterTasksForAnnualReport(
  tasks: WorkTask[],
  filters: AnnualReportFilters
): WorkTask[] {
  if (filters.year === null) {
    return [];
  }
  return tasks.filter((task) => {
    if (filters.year !== 'ALL') {
      const taskYear = getTaskYearByMode(task, filters.dateMode);
      if (taskYear !== filters.year) return false;
    }
    if (filters.domainId !== 'ALL' && task.domainId !== filters.domainId) return false;

    const snap = getTaskSnapshotForYear(task, filters.year);
    if (filters.status !== 'ALL' && snap.effectiveStatus !== filters.status) return false;
    if (filters.priority !== 'ALL' && task.priority !== filters.priority) return false;

    if (filters.completionFilter === 'completed' && snap.effectiveStatus !== 'Hoàn thành') {
      return false;
    }
    if (filters.completionFilter === 'incomplete' && snap.effectiveStatus === 'Hoàn thành') {
      return false;
    }

    const compareDate =
      filters.dateMode === 'createdAt'
        ? getVietnamIsoDateFromTimestamp(task.createdAt)
        : filters.dateMode === 'startDate' || filters.dateMode === 'managementYear'
        ? task.startDate
        : filters.dateMode === 'actualCompletedDate'
        ? task.actualCompletedDate || ''
        : filters.dateMode === 'initialDueDate'
        ? task.initialDueDate
        : task.currentDueDate;

    if (filters.fromDate && compareDate < filters.fromDate) return false;
    if (filters.toDate && compareDate > filters.toDate) return false;

    return true;
  });
}

export interface AnnualReportSummary {
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  pending: number;
  paused: number;
  overdue: number;
  completedOnTime: number;
  completedAfterExtension: number;
  completionRate: number;
  totalExtensions: number;
  byDomain: Array<{
    domain: WorkDomain;
    total: number;
    completed: number;
    inProgress: number;
    overdue: number;
    completionRate: number;
  }>;
}

export function computeAnnualReportSummary(
  filteredTasks: WorkTask[],
  domains: WorkDomain[],
  reportYear: YearFilterValue,
  todayStr: string
): AnnualReportSummary {
  let completed = 0;
  let inProgress = 0;
  let notStarted = 0;
  let pending = 0;
  let paused = 0;
  let overdue = 0;
  let completedOnTime = 0;
  let completedAfterExtension = 0;
  let totalExtensions = 0;

  const refDate =
    typeof reportYear === 'number' && Number(todayStr.slice(0, 4)) > reportYear
      ? `${reportYear}-12-31`
      : todayStr;

  for (const t of filteredTasks) {
    const snap = getTaskSnapshotForYear(t, reportYear);
    totalExtensions += t.extensions.length;

    if (snap.effectiveStatus === 'Hoàn thành') {
      completed += 1;
      const compDate = t.actualCompletedDate || getVietnamIsoDateFromTimestamp(t.updatedAt);
      if (t.extensions.length > 0) {
        completedAfterExtension += 1;
      } else if (compDate <= t.initialDueDate) {
        completedOnTime += 1;
      }
    } else if (snap.effectiveStatus === 'Đang thực hiện') inProgress += 1;
    else if (snap.effectiveStatus === 'Chưa thực hiện') notStarted += 1;
    else if (snap.effectiveStatus === 'Chờ xử lý') pending += 1;
    else if (snap.effectiveStatus === 'Tạm hoãn') paused += 1;

    if (snap.effectiveStatus !== 'Hoàn thành' && t.currentDueDate < refDate) {
      overdue += 1;
    }
  }

  const total = filteredTasks.length;
  const completionRate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;

  const byDomain = domains.map((domain) => {
    const dt = filteredTasks.filter((t) => t.domainId === domain.id);
    const dTotal = dt.length;
    const dComp = dt.filter(
      (t) => getTaskSnapshotForYear(t, reportYear).effectiveStatus === 'Hoàn thành'
    ).length;
    const dProg = dt.filter(
      (t) => getTaskSnapshotForYear(t, reportYear).effectiveStatus === 'Đang thực hiện'
    ).length;
    const dOver = dt.filter(
      (t) =>
        getTaskSnapshotForYear(t, reportYear).effectiveStatus !== 'Hoàn thành' &&
        t.currentDueDate < refDate
    ).length;
    return {
      domain,
      total: dTotal,
      completed: dComp,
      inProgress: dProg,
      overdue: dOver,
      completionRate: dTotal > 0 ? Math.round((dComp / dTotal) * 1000) / 10 : 0,
    };
  });

  return {
    total,
    completed,
    inProgress,
    notStarted,
    pending,
    paused,
    overdue,
    completedOnTime,
    completedAfterExtension,
    completionRate,
    totalExtensions,
    byDomain,
  };
}

/**
 * Generates authentic Vietnamese administrative report prose strictly from real task records and notes.
 * Never fabricates causes or results.
 */
export function buildDefaultAdministrativeReportSections(
  filteredTasks: WorkTask[],
  domains: WorkDomain[],
  summary: AnnualReportSummary,
  reportYear: YearFilterValue
): WordReportSections {
  const yearLabel =
    reportYear === 'ALL'
      ? 'tất cả các năm'
      : reportYear === null
      ? 'chưa chọn năm mặc định'
      : `năm ${reportYear}`;

  const overview =
    `Trong ${yearLabel}, tổng số công việc cá nhân được theo dõi trên hệ thống là ${summary.total} nhiệm vụ. ` +
    `Trong đó, đã hoàn thành ${summary.completed} công việc (đạt tỷ lệ ${summary.completionRate}%), ` +
    `đang thực hiện ${summary.inProgress} công việc, chờ xử lý ${summary.pending} công việc, chưa thực hiện ${summary.notStarted} công việc và tạm hoãn ${summary.paused} công việc. ` +
    `Có ${summary.completedOnTime} công việc hoàn thành đúng hạn ban đầu, ${summary.completedAfterExtension} công việc hoàn thành sau gia hạn (tổng số lần gia hạn ghi nhận: ${summary.totalExtensions} lần), và ${summary.overdue} công việc quá hạn cần tiếp tục đôn đốc xử lý.`;

  const domainResults: Record<string, string> = {};
  for (const dStat of summary.byDomain) {
    const dTasks = filteredTasks.filter((t) => t.domainId === dStat.domain.id);
    if (dTasks.length === 0) {
      domainResults[dStat.domain.id] =
        `Trong ${yearLabel}, chưa phát sinh nhiệm vụ nào thuộc mảng ${dStat.domain.name}.`;
      continue;
    }
    const taskLines = dTasks.map((t, idx) => {
      const snap = getTaskSnapshotForYear(t, reportYear);
      const progress = calculateTaskProgress(t);
      const latestNote = t.workNotes.length > 0 ? t.workNotes[t.workNotes.length - 1] : null;
      const resultText = latestNote?.achievedResult
        ? ` Kết quả ghi nhận: ${latestNote.achievedResult}.`
        : '';
      return `${idx + 1}. [${t.code}] ${t.title} — Năm QL: ${getTaskManagementYear(t)}, Trạng thái: ${snap.effectiveStatus} (${progress}%), Hạn hiện tại: ${formatDisplayDate(t.currentDueDate)}.${resultText}`;
    });
    domainResults[dStat.domain.id] =
      `Tổng số nhiệm vụ: ${dStat.total}; Hoàn thành: ${dStat.completed}/${dStat.total} (${dStat.completionRate}%); Đang thực hiện: ${dStat.inProgress}; Quá hạn: ${dStat.overdue}.\n` +
      taskLines.join('\n');
  }

  const incompleteTasks = filteredTasks.filter(
    (t) => getTaskSnapshotForYear(t, reportYear).effectiveStatus !== 'Hoàn thành'
  );
  const incompleteAndCauses =
    incompleteTasks.length === 0
      ? `Không có công việc chưa hoàn thành trong phạm vi báo cáo ${yearLabel}.`
      : incompleteTasks
          .map((t, idx) => {
            const snap = getTaskSnapshotForYear(t, reportYear);
            const latestDiff = [...t.workNotes]
              .reverse()
              .find((n) => n.difficulties.trim().length > 0)?.difficulties;
            const latestExt =
              t.extensions.length > 0
                ? t.extensions[t.extensions.length - 1].reason
                : '';
            const recordedReason = t.pauseReason
              ? `Lý do tạm hoãn: ${t.pauseReason}`
              : latestDiff
              ? `Khó khăn/vướng mắc ghi nhận: ${latestDiff}`
              : latestExt
              ? `Lý do gia hạn gần nhất: ${latestExt}`
              : 'Chưa ghi nhận vướng mắc cụ thể trong nhật ký công việc.';
            return `${idx + 1}. [${t.code}] ${t.title} (${snap.effectiveStatus} – ${calculateTaskProgress(t)}%) — ${recordedReason}`;
          })
          .join('\n');

  const carryoverTasks = filteredTasks.filter(
    (t) => getTaskSnapshotForYear(t, reportYear).carriedOverToNextYear
  );
  const nextYearHint = typeof reportYear === 'number' ? `năm ${reportYear + 1}` : 'kỳ tiếp theo';
  const carryoverNextYear =
    carryoverTasks.length === 0
      ? `Không có công việc chuyển tiếp sang ${nextYearHint}.`
      : carryoverTasks
          .map((t, idx) => {
            const progress = calculateTaskProgress(t);
            return `${idx + 1}. [${t.code}] ${t.title} — Tiến độ hiện tại: ${progress}%, Hạn hoàn thành hiện tại: ${formatDisplayDate(t.currentDueDate)}.`;
          })
          .join('\n');

  const generalEvaluation =
    `Trên cơ sở số liệu tổng hợp ${yearLabel} (${summary.completed}/${summary.total} công việc hoàn thành, tỷ lệ ${summary.completionRate}%), ` +
    `tiến độ thực hiện công việc tại Phòng Đảm bảo chất lượng và Khảo thí được theo dõi xuyên suốt qua từng công đoạn, ` +
    `đảm bảo minh bạch thời hạn ban đầu, lý do gia hạn và nhật ký xử lý thực tế.`;

  return {
    overview,
    domainResults,
    incompleteAndCauses,
    carryoverNextYear,
    generalEvaluation,
  };
}

/**
 * Computes the 5 Dashboard "Công việc cần xử lý" groups using Vietnam time (UTC+7).
 * - Avoids duplicate tasks within the same group while allowing a task to appear in multiple applicable groups.
 * - Excludes completed tasks.
 * - Respects latest extended due date (currentDueDate) for overdue checks.
 */
export function computeTodayWorkGroups(
  allTasks: WorkTask[],
  selectedYear: YearFilterValue,
  now: Date = new Date(),
  options?: {
    domainFilter?: string;
    sortBy?: TodayWorkSortKey;
    activityLogs?: ActivityLog[];
    recentWindowDays?: number;
  }
): Record<TodayWorkGroupKey, TodayWorkItem[]> & { todayVn: string } {
  const todayVn = getVietnamTodayIso(now);
  const domainFilter = options?.domainFilter || 'ALL';
  const sortBy = options?.sortBy || 'default';
  const recentWindowDays = options?.recentWindowDays ?? 7;
  const logsByTask = new Map<string, ActivityLog>();
  if (options?.activityLogs) {
    for (const log of options.activityLogs) {
      if (log.taskId && !logsByTask.has(log.taskId)) {
        logsByTask.set(log.taskId, log);
      }
    }
  }

  const scopedTasks = filterTasksByManagementYear(allTasks, selectedYear).filter((t) => {
    if (t.status === 'Hoàn thành') return false;
    if (domainFilter !== 'ALL' && t.domainId !== domainFilter) return false;
    return true;
  });

  const prioRank: Record<PriorityLevel, number> = { Cao: 0, 'Trung bình': 1, Thấp: 2 };

  const todayItems: TodayWorkItem[] = [];
  const dueSoonItems: TodayWorkItem[] = [];
  const overdueItems: TodayWorkItem[] = [];
  const pendingItems: TodayWorkItem[] = [];
  const recentlyUpdatedItems: TodayWorkItem[] = [];

  for (const task of scopedTasks) {
    const activeStages = [...(task.stages || [])]
      .filter(
        (s) =>
          s.status !== 'Hoàn thành' &&
          s.status !== 'Tạm hoãn' &&
          Boolean(s.currentDueDate && s.currentDueDate.length >= 10)
      )
      .sort((a, b) => a.order - b.order);

    const taskDaysLeft = diffDaysBetweenDates(todayVn, task.currentDueDate);

    // Group A: Công việc cần thực hiện hôm nay
    const stagesDueToday = activeStages.filter(
      (s) => diffDaysBetweenDates(todayVn, s.currentDueDate) === 0
    );
    if (taskDaysLeft === 0 || stagesDueToday.length > 0) {
      todayItems.push({
        task,
        groupKey: 'today',
        relatedStage: stagesDueToday[0],
        matchedStagesCount: stagesDueToday.length,
        dueDate: todayVn,
        daysDelta: 0,
      });
    }

    // Group B: Công việc sắp đến hạn trong 02 ngày tới (ngày mai hoặc ngày kế tiếp)
    const stagesDueSoon = activeStages
      .filter((s) => {
        const d = diffDaysBetweenDates(todayVn, s.currentDueDate);
        return d >= 1 && d <= 2;
      })
      .sort((a, b) => a.currentDueDate.localeCompare(b.currentDueDate));

    const taskDueSoonValid = taskDaysLeft >= 1 && taskDaysLeft <= 2;
    if (taskDueSoonValid || stagesDueSoon.length > 0) {
      const bestStage = stagesDueSoon[0];
      const chosenDueDate =
        taskDueSoonValid && bestStage
          ? task.currentDueDate <= bestStage.currentDueDate
            ? task.currentDueDate
            : bestStage.currentDueDate
          : bestStage
          ? bestStage.currentDueDate
          : task.currentDueDate;
      dueSoonItems.push({
        task,
        groupKey: 'due_soon_2d',
        relatedStage: bestStage,
        matchedStagesCount: stagesDueSoon.length,
        dueDate: chosenDueDate,
        daysDelta: diffDaysBetweenDates(todayVn, chosenDueDate),
      });
    }

    // Group C: Công việc đã quá hạn (using currentDueDate as latest extended due date)
    const stagesOverdue = activeStages
      .filter((s) => diffDaysBetweenDates(todayVn, s.currentDueDate) < 0)
      .sort((a, b) => a.currentDueDate.localeCompare(b.currentDueDate));
    const taskOverdueValid = taskDaysLeft < 0;
    if (taskOverdueValid || stagesOverdue.length > 0) {
      const worstStage = stagesOverdue[0];
      const chosenDueDate =
        taskOverdueValid && worstStage
          ? task.currentDueDate <= worstStage.currentDueDate
            ? task.currentDueDate
            : worstStage.currentDueDate
          : taskOverdueValid
          ? task.currentDueDate
          : worstStage!.currentDueDate;
      overdueItems.push({
        task,
        groupKey: 'overdue',
        relatedStage: taskOverdueValid ? stagesOverdue[0] : worstStage,
        matchedStagesCount: stagesOverdue.length,
        dueDate: chosenDueDate,
        daysDelta: diffDaysBetweenDates(todayVn, chosenDueDate),
      });
    }

    // Group D: Công việc đang chờ xử lý
    if (task.status === 'Chờ xử lý') {
      const latestNote =
        task.workNotes && task.workNotes.length > 0
          ? task.workNotes[task.workNotes.length - 1]
          : null;
      const waitingReasonText =
        task.waitingReason?.trim() ||
        task.notesSummary?.trim() ||
        latestNote?.difficulties?.trim() ||
        latestNote?.nextSteps?.trim() ||
        'Đang chờ phản hồi / phê duyệt xử lý.';
      const relatedNoteText =
        latestNote?.performedContent?.trim() ||
        latestNote?.nextSteps?.trim() ||
        task.notesSummary?.trim() ||
        '';
      pendingItems.push({
        task,
        groupKey: 'pending',
        relatedStage: activeStages[0],
        matchedStagesCount: activeStages.length > 0 ? 1 : 0,
        dueDate: task.currentDueDate,
        daysDelta: taskDaysLeft,
        waitingReasonText,
        waitingSinceText: task.waitingSince || task.updatedAt,
        relatedNoteText,
      });
    }

    // Group E: Công việc vừa được cập nhật (trong 07 ngày gần nhất theo giờ Việt Nam)
    const updatedVnDate = getVietnamIsoDateFromTimestamp(task.updatedAt);
    const daysSinceUpdate = diffDaysBetweenDates(updatedVnDate, todayVn);
    if (daysSinceUpdate <= recentWindowDays) {
      const latestLog = logsByTask.get(task.id);
      const latestNote =
        task.workNotes && task.workNotes.length > 0
          ? task.workNotes[task.workNotes.length - 1]
          : null;
      const recentUpdateSummary =
        latestLog?.summary ||
        (latestNote ? `Ghi chú: ${latestNote.performedContent || latestNote.achievedResult}` : '') ||
        task.notesSummary ||
        `Trạng thái: ${task.status}`;
      recentlyUpdatedItems.push({
        task,
        groupKey: 'recently_updated',
        relatedStage: activeStages[0],
        matchedStagesCount: activeStages.length > 0 ? 1 : 0,
        dueDate: task.currentDueDate,
        daysDelta: taskDaysLeft,
        recentUpdateSummary,
      });
    }
  }

  const applySort = (items: TodayWorkItem[], groupKey: TodayWorkGroupKey): TodayWorkItem[] => {
    const copy = [...items];
    copy.sort((a, b) => {
      if (sortBy === 'dueDate') {
        const cmp = a.dueDate.localeCompare(b.dueDate);
        if (cmp !== 0) return cmp;
        return prioRank[a.task.priority] - prioRank[b.task.priority];
      }
      if (sortBy === 'priority') {
        const p = prioRank[a.task.priority] - prioRank[b.task.priority];
        if (p !== 0) return p;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'updatedAt') {
        return b.task.updatedAt.localeCompare(a.task.updatedAt);
      }
      // Default group-specific smart ordering
      if (groupKey === 'overdue') {
        if (a.daysDelta !== b.daysDelta) return a.daysDelta - b.daysDelta; // e.g. -10 before -2
        const p = prioRank[a.task.priority] - prioRank[b.task.priority];
        if (p !== 0) return p;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (groupKey === 'recently_updated') {
        return b.task.updatedAt.localeCompare(a.task.updatedAt);
      }
      if (groupKey === 'today' || groupKey === 'due_soon_2d') {
        if (a.daysDelta !== b.daysDelta) return a.daysDelta - b.daysDelta;
        const p = prioRank[a.task.priority] - prioRank[b.task.priority];
        if (p !== 0) return p;
        return a.task.code.localeCompare(b.task.code);
      }
      // pending
      const p = prioRank[a.task.priority] - prioRank[b.task.priority];
      if (p !== 0) return p;
      return a.dueDate.localeCompare(b.dueDate);
    });
    return copy;
  };

  return {
    todayVn,
    today: applySort(todayItems, 'today'),
    due_soon_2d: applySort(dueSoonItems, 'due_soon_2d'),
    overdue: applySort(overdueItems, 'overdue'),
    pending: applySort(pendingItems, 'pending'),
    recently_updated: applySort(recentlyUpdatedItems, 'recently_updated'),
  };
}

/**
 * Builds a clean WorkTemplate object from an existing WorkTask (18.4).
 * Strips completion statuses, extensions, workNotes, pauseHistory, and task-specific runtime data.
 */
export function buildTemplateFromTask(
  task: WorkTask,
  templateName: string,
  domainId: string,
  nowIso: string = new Date().toISOString()
): WorkTemplate {
  const sortedStages = [...(task.stages || [])].sort((a, b) => a.order - b.order);
  const templateStages: WorkTemplateStage[] = sortedStages.map((s, idx) => {
    const rawOffset = diffDaysBetweenDates(task.startDate, s.currentDueDate || s.initialDueDate);
    return {
      id: `tpl-st-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      order: idx + 1,
      title: s.title,
      description: s.description || '',
      offsetDays: Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : idx + 1,
      sequential: Boolean(s.sequential),
      defaultNotes: s.notes || '',
    };
  });

  return {
    id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: templateName.trim(),
    domainId: domainId || task.domainId,
    description: task.description || '',
    defaultNotes: task.notesSummary || '',
    defaultPriority: task.priority,
    isFrequent: false,
    stages: templateStages,
    usageCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export interface DraftStageFromTemplate {
  title: string;
  description: string;
  offsetDays: number;
  dueDate: string;
  sequential: boolean;
  notes: string;
}

export function instantiateDraftStagesFromTemplate(
  template: Pick<WorkTemplate, 'stages'>,
  startDate: string
): DraftStageFromTemplate[] {
  return [...(template.stages || [])]
    .sort((a, b) => a.order - b.order)
    .map((s) => ({
      title: s.title,
      description: s.description || '',
      offsetDays: Math.max(0, Number(s.offsetDays) || 0),
      dueDate: addDaysToIsoDate(startDate, Math.max(0, Number(s.offsetDays) || 0)),
      sequential: Boolean(s.sequential),
      notes: s.defaultNotes || '',
    }));
}

export function recalculateDraftStagesForStartDate(
  draftStages: DraftStageFromTemplate[],
  newStartDate: string
): DraftStageFromTemplate[] {
  return draftStages.map((s) => ({
    ...s,
    dueDate: addDaysToIsoDate(newStartDate, Math.max(0, Number(s.offsetDays) || 0)),
  }));
}

export type ReportPeriodType = 'year' | 'quarter' | 'month';

export function getPeriodDateRange(
  year: number,
  periodType: ReportPeriodType,
  periodValue: number // 1..4 for quarter, 1..12 for month
): { fromDate: string; toDate: string; label: string } {
  if (periodType === 'quarter') {
    const q = Math.min(4, Math.max(1, Math.round(periodValue)));
    const startMonth = (q - 1) * 3 + 1;
    const endMonth = q * 3;
    const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
    return {
      fromDate: `${year}-${String(startMonth).padStart(2, '0')}-01`,
      toDate: `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      label: `Quý ${q}/${year}`,
    };
  }
  if (periodType === 'month') {
    const m = Math.min(12, Math.max(1, Math.round(periodValue)));
    const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
    return {
      fromDate: `${year}-${String(m).padStart(2, '0')}-01`,
      toDate: `${year}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      label: `Tháng ${String(m).padStart(2, '0')}/${year}`,
    };
  }
  return {
    fromDate: `${year}-01-01`,
    toDate: `${year}-12-31`,
    label: `Năm ${year}`,
  };
}


