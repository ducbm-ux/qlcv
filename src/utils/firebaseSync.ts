import {
  AppWorkspaceState,
  ExamReminder,
  InspectionReminder,
  ManagedYear,
  UserSettings,
  WorkDomain,
  WorkTask,
  WorkTemplate,
} from '../types/work';
import { getTaskManagementYear, sortManagedYearsNewestFirst } from './workRules';
import { reconcileTaskCounters } from './taskCode';

export type ExtendedCloudSyncStatus =
  | 'local'
  | 'syncing'
  | 'pending'
  | 'offline'
  | 'synced'
  | 'error';

export type BackupRestoreMode = 'merge' | 'add_only' | 'replace';

export interface SyncConflictItem {
  id: string;
  entityType: 'task' | 'year' | 'domain' | 'template' | 'reminder' | 'inspectionReminder';
  title: string;
  localUpdatedAt: string;
  cloudUpdatedAt: string;
  resolution: 'kept_cloud_newer' | 'kept_local_newer';
}

export interface ReconcileResult<T extends { id: string; updatedAt: string }> {
  merged: T[];
  toUpload: T[];
  conflicts: SyncConflictItem[];
  unchangedCount: number;
}

export interface SparkDailyUsage {
  date: string;
  reads: number;
  writes: number;
  deletes: number;
}

export interface SparkQuotaEvaluation {
  level: 'ok' | 'warning' | 'critical';
  readPercent: number;
  writePercent: number;
  deletePercent: number;
  message: string;
}

// Reference public Spark daily free tier thresholds for client-side telemetry only
// (Actual billing/project quota must always be verified on Firebase Console Usage tab).
export const SPARK_REFERENCE_DAILY_LIMITS = {
  reads: 50000,
  writes: 20000,
  deletes: 20000,
} as const;

const SPARK_USAGE_STORAGE_KEY = 'pwm_bmd_spark_usage_v1';

export function getVietnamDateKey(now: Date = new Date()): string {
  const utcMs = now.getTime() + 7 * 3600 * 1000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function loadDailySparkUsage(now: Date = new Date()): SparkDailyUsage {
  const today = getVietnamDateKey(now);
  try {
    if (typeof localStorage === 'undefined') {
      return { date: today, reads: 0, writes: 0, deletes: 0 };
    }
    const raw = localStorage.getItem(SPARK_USAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SparkDailyUsage>;
      if (parsed && parsed.date === today) {
        return {
          date: today,
          reads: Math.max(0, Number(parsed.reads) || 0),
          writes: Math.max(0, Number(parsed.writes) || 0),
          deletes: Math.max(0, Number(parsed.deletes) || 0),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { date: today, reads: 0, writes: 0, deletes: 0 };
}

export function saveDailySparkUsage(usage: SparkDailyUsage): SparkDailyUsage {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SPARK_USAGE_STORAGE_KEY, JSON.stringify(usage));
    }
  } catch {
    // ignore storage errors
  }
  return usage;
}

export function incrementSparkUsage(
  current: SparkDailyUsage,
  delta: Partial<Pick<SparkDailyUsage, 'reads' | 'writes' | 'deletes'>>,
  now: Date = new Date()
): SparkDailyUsage {
  const today = getVietnamDateKey(now);
  const base =
    current.date === today ? current : { date: today, reads: 0, writes: 0, deletes: 0 };
  const next: SparkDailyUsage = {
    date: today,
    reads: base.reads + Math.max(0, Math.round(delta.reads || 0)),
    writes: base.writes + Math.max(0, Math.round(delta.writes || 0)),
    deletes: base.deletes + Math.max(0, Math.round(delta.deletes || 0)),
  };
  return saveDailySparkUsage(next);
}

export function evaluateSparkQuotaStatus(usage: SparkDailyUsage): SparkQuotaEvaluation {
  const readPercent = Math.round((usage.reads / SPARK_REFERENCE_DAILY_LIMITS.reads) * 1000) / 10;
  const writePercent = Math.round((usage.writes / SPARK_REFERENCE_DAILY_LIMITS.writes) * 1000) / 10;
  const deletePercent =
    Math.round((usage.deletes / SPARK_REFERENCE_DAILY_LIMITS.deletes) * 1000) / 10;

  const maxPct = Math.max(readPercent, writePercent, deletePercent);
  if (maxPct >= 85) {
    return {
      level: 'critical',
      readPercent,
      writePercent,
      deletePercent,
      message:
        'Lưu ý: Lượng thao tác ước tính trên thiết bị hôm nay đang tiến sát ngưỡng miễn phí Spark. Hãy kiểm tra hạn mức thực tế trên Firebase Console và hạn chế đồng bộ lại hàng loạt nếu không cần thiết.',
    };
  }
  if (maxPct >= 60) {
    return {
      level: 'warning',
      readPercent,
      writePercent,
      deletePercent,
      message:
        'Mức sử dụng trong ngày đang tăng khá nhanh. Hệ thống vẫn hoạt động bình thường trong gói Spark miễn phí.',
    };
  }
  return {
    level: 'ok',
    readPercent,
    writePercent,
    deletePercent,
    message:
      'Lưu lượng thao tác trên trình duyệt ở mức rất thấp, vận hành an toàn trong gói Firebase Spark miễn phí.',
  };
}

export type SyncErrorKind =
  | 'auth-error'
  | 'permission-denied'
  | 'invalid-data'
  | 'offline'
  | 'config-error'
  | 'quota-exceeded'
  | 'unknown';

export interface ClassifiedSyncError {
  kind: SyncErrorKind;
  code: string;
  label: string;
  message: string;
}

export function classifyFirestoreSyncError(err: unknown): ClassifiedSyncError {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const combined = `${code} ${raw}`.toLowerCase();
  const normalizedCode = code || 'unknown';

  // 1. Lỗi vượt giới hạn gói miễn phí Spark
  if (
    combined.includes('resource-exhausted') ||
    combined.includes('quota exceeded') ||
    combined.includes('free daily read units')
  ) {
    return {
      kind: 'quota-exceeded',
      code: normalizedCode,
      label: 'Lỗi vượt giới hạn gói miễn phí Spark',
      message:
        'Đã chạm giới hạn miễn phí (Quota exceeded) của Cloud Firestore trong ngày hôm nay. Hệ thống giữ nguyên dữ liệu cục bộ để bạn làm việc tiếp; hạn mức miễn phí sẽ tự đặt lại vào ngày hôm sau (không tự nâng cấp gói trả phí Blaze).',
    };
  }

  // 2. Lỗi xác thực tài khoản
  if (
    combined.includes('unauthenticated') ||
    combined.includes('auth/') ||
    combined.includes('id token') ||
    combined.includes('token-expired') ||
    combined.includes('requires-recent-login') ||
    combined.includes('email_verified') ||
    combined.includes('email not verified')
  ) {
    return {
      kind: 'auth-error',
      code: normalizedCode,
      label: 'Lỗi xác thực tài khoản',
      message:
        'Lỗi xác thực tài khoản Google: phiên đăng nhập đã hết hạn hoặc email chưa được xác thực. Vui lòng đăng xuất và đăng nhập lại bằng tài khoản Google.',
    };
  }

  // 3. Lỗi kết nối Internet
  if (
    combined.includes('unavailable') ||
    combined.includes('client is offline') ||
    combined.includes('network') ||
    combined.includes('failed to fetch') ||
    combined.includes('deadline-exceeded')
  ) {
    return {
      kind: 'offline',
      code: normalizedCode,
      label: 'Lỗi kết nối Internet',
      message:
        'Tạm thời không kết nối được tới máy chủ Cloud Firestore do mất mạng hoặc mạng không ổn định. Dữ liệu đang được lưu ngoại tuyến và sẽ tự động đồng bộ khi có Internet.',
    };
  }

  // 4. Lỗi dữ liệu không hợp lệ
  if (
    combined.includes('invalid-argument') ||
    combined.includes('invalid data') ||
    combined.includes('unsupported field value') ||
    combined.includes('nested arrays') ||
    combined.includes('exceeds the maximum allowed size') ||
    combined.includes('data-loss') ||
    combined.includes('out-of-range')
  ) {
    return {
      kind: 'invalid-data',
      code: normalizedCode,
      label: 'Lỗi dữ liệu không hợp lệ',
      message:
        'Lỗi dữ liệu không hợp lệ khi đồng bộ Cloud Firestore (trường thông tin sai kiểu, chứa giá trị không hợp lệ hoặc vượt kích thước cho phép). Vui lòng kiểm tra dữ liệu vừa nhập và xem chi tiết kỹ thuật trong Console.',
    };
  }

  // 5. Lỗi cấu hình Firebase
  if (
    combined.includes('not-found') ||
    combined.includes('failed-precondition') ||
    combined.includes('invalid-api-key') ||
    combined.includes('project-not-found') ||
    combined.includes('database') ||
    combined.includes('index')
  ) {
    const isIndex = combined.includes('index');
    return {
      kind: 'config-error',
      code: normalizedCode,
      label: 'Lỗi cấu hình Firebase',
      message: isIndex
        ? 'Lỗi cấu hình Firebase: truy vấn Cloud Firestore đang thiếu chỉ mục (Index). Vui lòng kiểm tra lại cấu hình chỉ mục trên Firebase Console.'
        : `Lỗi cấu hình Firebase (${normalizedCode}): không tìm thấy cơ sở dữ liệu hoặc tham số dự án Firebase chưa khớp. Vui lòng kiểm tra firebase-applet-config.json và Cloud Firestore databaseId.`,
    };
  }

  // 6. Lỗi chưa được cấp quyền Firestore (Security Rules / Ownership / Schema Rules)
  if (combined.includes('permission-denied') || combined.includes('insufficient permissions')) {
    return {
      kind: 'permission-denied',
      code: normalizedCode,
      label: 'Lỗi chưa được cấp quyền Firestore',
      message:
        'Firestore từ chối quyền ghi/đọc theo Security Rules (permission-denied): tài khoản chưa khớp UID chủ sở hữu, thiếu tài liệu mảng công việc liên kết hoặc cấu trúc trường dữ liệu chưa đúng quy chuẩn Rules. Hệ thống đã ghi chi tiết kỹ thuật vào Console để kiểm tra.',
    };
  }

  return {
    kind: 'unknown',
    code: normalizedCode,
    label: 'Lỗi đồng bộ Cloud Firestore',
    message: `Lỗi đồng bộ Cloud Firestore (${normalizedCode}): ${raw || 'Không xác định'}`,
  };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` (and `null` by default) from plain JS objects and arrays,
 * while strictly preserving Firestore SDK sentinel instances such as `serverTimestamp()`,
 * `deleteField()`, `Timestamp`, and `Date` (never stripping their class prototypes).
 */
export function sanitizeForFirestore<T>(value: T, options?: { stripNulls?: boolean }): T {
  const stripNulls = options?.stripNulls !== false;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && (!stripNulls || item !== null))
      .map((item) => sanitizeForFirestore(item, options)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      if (stripNulls && v === null) continue;
      out[k] = sanitizeForFirestore(v, options);
    }
    return out as T;
  }
  return value;
}

function truncateText(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : val == null ? '' : String(val);
  const trimmed = str;
  if (!trimmed) return fallback;
  if (trimmed.length <= maxLen) return trimmed;
  if (maxLen <= 1) return trimmed.slice(0, maxLen);
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

export function sanitizeFirestoreId(rawId: unknown, fallbackPrefix = 'doc'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const trimmed = cleaned.slice(0, 128);
  if (trimmed.length >= 1 && /^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

function ensureIsoDateString(val: unknown, fallback = '2026-01-01'): string {
  const str = typeof val === 'string' ? val.trim() : '';
  if (str.length >= 10 && str.length <= 32) return str;
  return fallback;
}

function ensureTimestampString(val: unknown, fallbackIso: string): string {
  const str = typeof val === 'string' ? val.trim() : '';
  if (str.length >= 1 && str.length <= 64) return str;
  return fallbackIso.slice(0, 64);
}

const VALID_PRIORITIES = new Set(['Cao', 'Trung bình', 'Thấp']);
const VALID_TASK_STATUSES = new Set([
  'Chưa thực hiện',
  'Đang thực hiện',
  'Chờ xử lý',
  'Hoàn thành',
  'Tạm hoãn',
]);
const VALID_YEAR_STATUSES = new Set(['Đang hoạt động', 'Lập kế hoạch', 'Đã khóa', 'Lưu trữ']);
const VALID_DOMAIN_COLORS = new Set(['brown', 'gold', 'silver', 'slate', 'emerald', 'amber']);
const VALID_TASK_VIEWS = new Set(['list', 'kanban', 'timeline', 'calendar']);
const VALID_REMINDER_DAYS = new Set([2, 3, 5, 7]);

export function normalizeUserProfileForFirestore(
  user: { uid: string; email?: string | null; displayName?: string | null },
  settings: Partial<UserSettings>
): Record<string, unknown> {
  const rawEmail = (user.email || '').trim();
  const safeEmail = rawEmail.length >= 3 ? rawEmail.slice(0, 200) : 'duc.bm@hus.edu.vn';
  const rawDisplayName = (settings.displayName || user.displayName || 'Bùi Minh Đức').trim();
  const safeDisplayName = truncateText(rawDisplayName, 120, 'Bùi Minh Đức');
  const reminderDays = Number(settings.defaultReminderDays);
  const safeReminderDays = VALID_REMINDER_DAYS.has(reminderDays) ? reminderDays : 2;
  const safePriority = VALID_PRIORITIES.has(String(settings.defaultPriority))
    ? settings.defaultPriority
    : 'Trung bình';
  const safeDensity = settings.density === 'compact' ? 'compact' : 'comfortable';
  const safeTaskView = VALID_TASK_VIEWS.has(String(settings.defaultTaskView))
    ? settings.defaultTaskView
    : 'list';
  const defaultYearNum = Number(settings.defaultYear);
  const hasValidDefaultYear =
    settings.defaultYear !== null &&
    settings.defaultYear !== undefined &&
    Number.isFinite(defaultYearNum) &&
    defaultYearNum >= 1900 &&
    defaultYearNum <= 2199;

  const out: Record<string, unknown> = {
    uid: sanitizeFirestoreId(user.uid, 'user'),
    email: safeEmail,
    displayName: safeDisplayName,
    defaultReminderDays: safeReminderDays,
    defaultPriority: safePriority,
    density: safeDensity,
    defaultTaskView: safeTaskView,
    browserNotifications: Boolean(settings.browserNotifications),
  };
  if (hasValidDefaultYear) {
    out.defaultYear = Math.trunc(defaultYearNum);
  }
  return out;
}

export function normalizeManagedYearForFirestore(
  item: ManagedYear,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const yearNum = Number.isFinite(Number(item.year))
    ? Math.min(2199, Math.max(1900, Math.trunc(Number(item.year))))
    : 2026;
  const startDate = ensureIsoDateString(item.startDate, `${yearNum}-01-01`);
  let endDate = ensureIsoDateString(item.endDate, `${yearNum}-12-31`);
  if (endDate < startDate) {
    endDate = startDate;
  }
  return sanitizeForFirestore({
    id: sanitizeFirestoreId(item.id, `year-${yearNum}`),
    ownerId,
    year: yearNum,
    name: truncateText((item.name || '').trim(), 120, `Năm ${yearNum}`),
    startDate,
    endDate,
    status: VALID_YEAR_STATUSES.has(item.status) ? item.status : 'Đang hoạt động',
    notes: truncateText(item.notes ?? '', 2000, ''),
    createdAt: ensureTimestampString(item.createdAt, nowIso),
    updatedAt: ensureTimestampString(item.updatedAt, nowIso),
  });
}

export function normalizeDomainForFirestore(
  item: WorkDomain,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const rawCode = (item.code || '').trim();
  const safeCode = rawCode.length >= 2 ? truncateText(rawCode, 40) : 'MCV-00';
  const rawOrder = Number(item.order);
  const safeOrder = Number.isFinite(rawOrder) ? Math.min(1000, Math.max(0, Math.trunc(rawOrder))) : 1;
  return sanitizeForFirestore({
    id: sanitizeFirestoreId(item.id, 'domain'),
    ownerId,
    code: safeCode,
    name: truncateText((item.name || '').trim(), 160, 'Mảng công việc'),
    description: truncateText(item.description ?? '', 2000, ''),
    colorKey: VALID_DOMAIN_COLORS.has(item.colorKey) ? item.colorKey : 'slate',
    isCore: Boolean(item.isCore),
    order: safeOrder,
    createdAt: ensureTimestampString(item.createdAt, nowIso),
    updatedAt: ensureTimestampString(item.updatedAt, nowIso),
  });
}

export function normalizeTaskForFirestore(
  task: WorkTask,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const fallbackDate = nowIso.slice(0, 10);
  const startDate = ensureIsoDateString(task.startDate, fallbackDate);
  const initialDueDate = ensureIsoDateString(task.initialDueDate, startDate);
  const currentDueDate = ensureIsoDateString(task.currentDueDate, initialDueDate);
  const mgmtYear = getTaskManagementYear(task);
  const safeYear =
    Number.isFinite(mgmtYear) && mgmtYear >= 1900 && mgmtYear <= 2199
      ? Math.trunc(mgmtYear)
      : Number(startDate.slice(0, 4)) || 2026;

  const rawCode = (task.code || '').trim();
  const safeCode = rawCode.length >= 2 ? truncateText(rawCode, 64) : `CV-${safeYear}-001`;
  const rawProgress = Number(task.manualProgress);
  const safeProgress = Number.isFinite(rawProgress)
    ? Math.min(100, Math.max(0, Math.round(rawProgress)))
    : 0;

  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(task.id, 'task'),
    ownerId,
    code: safeCode,
    title: truncateText((task.title || '').trim(), 300, 'Công việc mới'),
    domainId: sanitizeFirestoreId(task.domainId, 'domain-other'),
    managementYear: safeYear,
    description: truncateText(task.description ?? '', 5000, ''),
    startDate,
    initialDueDate,
    currentDueDate,
    priority: VALID_PRIORITIES.has(task.priority) ? task.priority : 'Trung bình',
    status: VALID_TASK_STATUSES.has(task.status) ? task.status : 'Chưa thực hiện',
    manualProgress: safeProgress,
    stages: Array.isArray(task.stages)
      ? task.stages.slice(0, 100).map((st) => sanitizeForFirestore(st))
      : [],
    extensions: Array.isArray(task.extensions)
      ? task.extensions.slice(0, 50).map((ext) => sanitizeForFirestore(ext))
      : [],
    workNotes: Array.isArray(task.workNotes)
      ? task.workNotes.slice(0, 200).map((note) => sanitizeForFirestore(note))
      : [],
    pauseHistory: Array.isArray(task.pauseHistory)
      ? task.pauseHistory.slice(0, 50).map((ph) => sanitizeForFirestore(ph))
      : [],
    attachments: Array.isArray(task.attachments)
      ? task.attachments.slice(0, 30).map((att) => sanitizeForFirestore(att))
      : [],
    createdAt: ensureTimestampString(task.createdAt, nowIso),
    updatedAt: ensureTimestampString(task.updatedAt, nowIso),
  };

  if (typeof task.actualCompletedDate === 'string') {
    payload.actualCompletedDate = truncateText(task.actualCompletedDate, 32, '');
  }
  if (typeof task.notesSummary === 'string') {
    payload.notesSummary = truncateText(task.notesSummary, 3000, '');
  }
  if (typeof task.waitingReason === 'string') {
    payload.waitingReason = truncateText(task.waitingReason, 1000, '');
  }
  if (typeof task.waitingSince === 'string') {
    payload.waitingSince = truncateText(task.waitingSince, 64, '');
  }
  if (typeof task.sourceTemplateId === 'string' && task.sourceTemplateId.trim()) {
    payload.sourceTemplateId = truncateText(task.sourceTemplateId.trim(), 128);
  }
  if (typeof task.sourceTemplateName === 'string' && task.sourceTemplateName.trim()) {
    payload.sourceTemplateName = truncateText(task.sourceTemplateName.trim(), 300);
  }
  if (typeof task.pauseReason === 'string') {
    payload.pauseReason = truncateText(task.pauseReason, 1000, '');
  }
  if (typeof task.pausedAt === 'string') {
    payload.pausedAt = truncateText(task.pausedAt, 64, '');
  }

  return sanitizeForFirestore(payload);
}

export function normalizeTemplateForFirestore(
  tpl: WorkTemplate,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const usage = Number(tpl.usageCount);
  const safeUsage = Number.isFinite(usage) ? Math.min(1000000, Math.max(0, Math.trunc(usage))) : 0;
  return sanitizeForFirestore({
    id: sanitizeFirestoreId(tpl.id, 'tpl'),
    ownerId,
    name: truncateText((tpl.name || '').trim(), 240, 'Mẫu công việc'),
    domainId: sanitizeFirestoreId(tpl.domainId, 'domain-other'),
    description: truncateText(tpl.description ?? '', 5000, ''),
    defaultNotes: truncateText(tpl.defaultNotes ?? '', 3000, ''),
    defaultPriority: VALID_PRIORITIES.has(tpl.defaultPriority) ? tpl.defaultPriority : 'Trung bình',
    isFrequent: Boolean(tpl.isFrequent),
    stages: Array.isArray(tpl.stages)
      ? tpl.stages.slice(0, 100).map((st) => sanitizeForFirestore(st))
      : [],
    usageCount: safeUsage,
    createdAt: ensureTimestampString(tpl.createdAt, nowIso),
    updatedAt: ensureTimestampString(tpl.updatedAt, nowIso),
  });
}

export function normalizeExamReminderForFirestore(
  rem: ExamReminder,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const rawStart = typeof rem.startTime === 'string' ? rem.startTime.trim() : '';
  const safeStart = rawStart.length >= 4 && rawStart.length <= 16 ? rawStart : '07:30';
  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(rem.id, 'rem'),
    ownerId,
    title: truncateText((rem.title || '').trim(), 240, 'Lịch thi / coi thi'),
    examDate: ensureIsoDateString(rem.examDate, nowIso.slice(0, 10)),
    startTime: safeStart,
    location: truncateText(rem.location ?? '', 240, ''),
    notes: truncateText(rem.notes ?? '', 2000, ''),
    seen: Boolean(rem.seen),
    cancelled: Boolean(rem.cancelled),
    notifiedKey: truncateText(rem.notifiedKey ?? '', 160, ''),
    createdAt: ensureTimestampString(rem.createdAt, nowIso),
    updatedAt: ensureTimestampString(rem.updatedAt, nowIso),
  };

  if (typeof rem.examFormat === 'string') {
    payload.examFormat = truncateText(rem.examFormat, 80, '');
  }
  if (typeof rem.endTime === 'string') {
    payload.endTime = truncateText(rem.endTime, 16, '');
  }
  if (typeof rem.proctor === 'string') {
    payload.proctor = truncateText(rem.proctor, 200, '');
  }
  if (typeof rem.linkedTaskId === 'string') {
    payload.linkedTaskId = truncateText(rem.linkedTaskId, 128, '');
  }
  if (typeof rem.completed === 'boolean') {
    payload.completed = rem.completed;
  }
  if (typeof rem.completedAt === 'string') {
    payload.completedAt = truncateText(rem.completedAt, 64, '');
  }

  return sanitizeForFirestore(payload);
}

export function normalizeInspectionReminderForFirestore(
  rem: InspectionReminder,
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const rawStart = typeof rem.startTime === 'string' ? rem.startTime.trim() : '';
  const safeStart = rawStart.length >= 4 && rawStart.length <= 16 ? rawStart : '08:00';
  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(rem.id, 'inspect-rem'),
    ownerId,
    title: truncateText((rem.title || '').trim(), 240, 'Lịch thanh tra'),
    content: truncateText(rem.content ?? '', 2000, ''),
    inspectionDate: ensureIsoDateString(rem.inspectionDate, nowIso.slice(0, 10)),
    startTime: safeStart,
    location: truncateText(rem.location ?? '', 240, ''),
    notes: truncateText(rem.notes ?? '', 2000, ''),
    seen: Boolean(rem.seen),
    cancelled: Boolean(rem.cancelled),
    notifiedKey: truncateText(rem.notifiedKey ?? '', 160, ''),
    createdAt: ensureTimestampString(rem.createdAt, nowIso),
    updatedAt: ensureTimestampString(rem.updatedAt, nowIso),
  };

  if (typeof rem.endTime === 'string') {
    payload.endTime = truncateText(rem.endTime, 16, '');
  }
  if (typeof rem.inspectedUnit === 'string') {
    payload.inspectedUnit = truncateText(rem.inspectedUnit, 240, '');
  }
  if (typeof rem.participants === 'string') {
    payload.participants = truncateText(rem.participants, 500, '');
  }
  if (typeof rem.linkedTaskId === 'string') {
    payload.linkedTaskId = truncateText(rem.linkedTaskId, 128, '');
  }
  if (typeof rem.completed === 'boolean') {
    payload.completed = rem.completed;
  }
  if (typeof rem.completedAt === 'string') {
    payload.completedAt = truncateText(rem.completedAt, 64, '');
  }

  return sanitizeForFirestore(payload);
}

export function normalizeActivityLogForFirestore(
  log: {
    id: string;
    timestamp: string;
    actionType: string;
    summary: string;
    details: string;
    taskId?: string;
    taskCode?: string;
    taskTitle?: string;
    domainId?: string;
    stageId?: string;
    stageTitle?: string;
    actorName: string;
  },
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(log.id, 'log'),
    ownerId,
    timestamp: ensureTimestampString(log.timestamp, nowIso),
    actionType: truncateText((log.actionType || '').trim(), 64, 'TASK_UPDATED'),
    summary: truncateText((log.summary || '').trim(), 400, 'Cập nhật dữ liệu'),
    details: truncateText(log.details ?? '', 3000, ''),
    actorName: truncateText((log.actorName || '').trim(), 120, 'Bùi Minh Đức'),
  };

  if (typeof log.taskId === 'string' && log.taskId.trim()) {
    payload.taskId = truncateText(log.taskId.trim(), 128);
  }
  if (typeof log.taskCode === 'string' && log.taskCode.trim()) {
    payload.taskCode = truncateText(log.taskCode.trim(), 64);
  }
  if (typeof log.taskTitle === 'string' && log.taskTitle.trim()) {
    payload.taskTitle = truncateText(log.taskTitle.trim(), 300);
  }
  if (typeof log.domainId === 'string' && log.domainId.trim()) {
    payload.domainId = truncateText(log.domainId.trim(), 128);
  }
  if (typeof log.stageId === 'string' && log.stageId.trim()) {
    payload.stageId = truncateText(log.stageId.trim(), 128);
  }
  if (typeof log.stageTitle === 'string' && log.stageTitle.trim()) {
    payload.stageTitle = truncateText(log.stageTitle.trim(), 240);
  }

  return sanitizeForFirestore(payload);
}

export function normalizeTaskCounterForFirestore(
  counter: {
    id: string;
    year: number;
    lastSequence: number;
    reusableSequences?: number[];
    updatedAt?: string;
  },
  ownerId: string,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const safeYear = Number.isFinite(Number(counter.year))
    ? Math.min(2199, Math.max(1900, Math.trunc(Number(counter.year))))
    : 2026;
  const safeLast = Number.isFinite(Number(counter.lastSequence))
    ? Math.min(10000000, Math.max(0, Math.trunc(Number(counter.lastSequence))))
    : 0;
  const reusable = Array.isArray(counter.reusableSequences)
    ? Array.from(
        new Set(
          counter.reusableSequences
            .map((n) => Math.trunc(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= 10000000)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 500)
    : [];

  return sanitizeForFirestore({
    id: sanitizeFirestoreId(counter.id || String(safeYear), String(safeYear)),
    ownerId,
    year: safeYear,
    lastSequence: safeLast,
    reusableSequences: reusable,
    updatedAt: ensureTimestampString(counter.updatedAt, nowIso),
  });
}

function stableNormalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableNormalize);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const k of keys) {
      if (k === 'ownerId' || k === 'serverCreatedAt' || k === 'serverUpdatedAt') continue;
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = stableNormalize(v);
      }
    }
    return out;
  }
  return value;
}

export function hasEntityContentChanged(localDoc: unknown, cloudDoc: unknown): boolean {
  if (!cloudDoc) return true;
  return JSON.stringify(stableNormalize(localDoc)) !== JSON.stringify(stableNormalize(cloudDoc));
}

function compareIsoDesc(a?: string, b?: string): number {
  const ta = a ? Date.parse(a) : 0;
  const tb = b ? Date.parse(b) : 0;
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return ta > tb ? 1 : -1;
  }
  const sa = a || '';
  const sb = b || '';
  return sa === sb ? 0 : sa > sb ? 1 : -1;
}

export function reconcileCollections<
  T extends { id: string; updatedAt: string; title?: string; name?: string }
>(params: {
  localItems: T[];
  cloudItems: T[];
  entityType: SyncConflictItem['entityType'];
  cloudHasRealData: boolean;
  untouchedSeedMap?: Map<string, string>; // id -> seed updatedAt
  knownCloudUpdatedAtMap?: Map<string, string>; // id -> last synced updatedAt
}): ReconcileResult<T> {
  const {
    localItems,
    cloudItems,
    entityType,
    cloudHasRealData,
    untouchedSeedMap,
    knownCloudUpdatedAtMap,
  } = params;

  const cloudById = new Map(cloudItems.map((item) => [item.id, item]));
  const mergedMap = new Map<string, T>(cloudById);
  const toUpload: T[] = [];
  const conflicts: SyncConflictItem[] = [];
  let unchangedCount = 0;

  for (const localItem of localItems) {
    const cloudItem = cloudById.get(localItem.id);
    const seedUpdatedAt = untouchedSeedMap?.get(localItem.id);
    const isUntouchedSeed = Boolean(
      cloudHasRealData && seedUpdatedAt !== undefined && localItem.updatedAt === seedUpdatedAt
    );

    if (!cloudItem) {
      if (isUntouchedSeed) {
        // Fresh browser seed item should not be re-injected when cloud already exists
        continue;
      }
      mergedMap.set(localItem.id, localItem);
      toUpload.push(localItem);
      continue;
    }

    if (!hasEntityContentChanged(localItem, cloudItem)) {
      unchangedCount += 1;
      continue;
    }

    if (isUntouchedSeed) {
      // Cloud already owns the live version
      continue;
    }

    const cmp = compareIsoDesc(localItem.updatedAt, cloudItem.updatedAt);
    const knownBaseUpdatedAt = knownCloudUpdatedAtMap?.get(localItem.id);
    const serverChangedSinceLastSync = Boolean(
      knownBaseUpdatedAt && compareIsoDesc(cloudItem.updatedAt, knownBaseUpdatedAt) > 0
    );

    if (cmp > 0) {
      // Local is strictly newer -> keep local & queue upload (do not overwrite newer with older)
      mergedMap.set(localItem.id, localItem);
      toUpload.push(localItem);
      if (serverChangedSinceLastSync) {
        conflicts.push({
          id: localItem.id,
          entityType,
          title: localItem.title || localItem.name || localItem.id,
          localUpdatedAt: localItem.updatedAt,
          cloudUpdatedAt: cloudItem.updatedAt,
          resolution: 'kept_local_newer',
        });
      }
    } else {
      // Cloud is newer or equal -> NEVER overwrite newer cloud data with older local data
      mergedMap.set(localItem.id, cloudItem);
      if (cmp < 0 && knownBaseUpdatedAt && localItem.updatedAt !== knownBaseUpdatedAt) {
        conflicts.push({
          id: localItem.id,
          entityType,
          title: cloudItem.title || cloudItem.name || cloudItem.id,
          localUpdatedAt: localItem.updatedAt,
          cloudUpdatedAt: cloudItem.updatedAt,
          resolution: 'kept_cloud_newer',
        });
      }
    }
  }

  return {
    merged: Array.from(mergedMap.values()),
    toUpload,
    conflicts,
    unchangedCount,
  };
}

export interface BackupRestorePreview {
  totalInBackup: {
    years: number;
    domains: number;
    tasks: number;
    templates: number;
    reminders: number;
    inspectionReminders: number;
    logs: number;
  };
  duplicateTaskIds: number;
  duplicateTaskCodes: number;
  newTaskCount: number;
  newerInBackupTaskCount: number;
  newerInCurrentTaskCount: number;
  duplicateDomainIds: number;
  newDomainCount: number;
  duplicateYearIds: number;
  newYearCount: number;
  duplicateReminderIds: number;
  newReminderCount: number;
  duplicateInspectionReminderIds: number;
  newInspectionReminderCount: number;
  duplicateTemplateIds: number;
  newTemplateCount: number;
  sampleDuplicateCodes: string[];
  sampleNewTasks: Array<{ code: string; title: string; managementYear: number }>;
}

export function buildBackupRestorePreview(
  current: AppWorkspaceState,
  backup: AppWorkspaceState
): BackupRestorePreview {
  const curTasksById = new Map(current.tasks.map((t) => [t.id, t]));
  const curTasksByCode = new Map(current.tasks.map((t) => [t.code.trim().toUpperCase(), t]));
  const curDomainIds = new Set(current.domains.map((d) => d.id));
  const curYearIds = new Set(current.managedYears.map((y) => y.id));
  const curYearNums = new Set(current.managedYears.map((y) => y.year));
  const curReminderIds = new Set(current.examReminders.map((r) => r.id));
  const curInspectionReminderIds = new Set(
    (current.inspectionReminders || []).map((r) => r.id)
  );
  const curTemplateIds = new Set((current.templates || []).map((t) => t.id));

  let duplicateTaskIds = 0;
  let duplicateTaskCodes = 0;
  let newTaskCount = 0;
  let newerInBackupTaskCount = 0;
  let newerInCurrentTaskCount = 0;
  const sampleDuplicateCodes: string[] = [];
  const sampleNewTasks: Array<{ code: string; title: string; managementYear: number }> = [];

  for (const t of backup.tasks) {
    const byId = curTasksById.get(t.id);
    const byCode = curTasksByCode.get(t.code.trim().toUpperCase());
    if (byId) {
      duplicateTaskIds += 1;
      if (sampleDuplicateCodes.length < 8) sampleDuplicateCodes.push(t.code);
      const cmp = compareIsoDesc(t.updatedAt, byId.updatedAt);
      if (cmp > 0) newerInBackupTaskCount += 1;
      else if (cmp < 0) newerInCurrentTaskCount += 1;
    } else if (byCode) {
      duplicateTaskCodes += 1;
      if (sampleDuplicateCodes.length < 8) sampleDuplicateCodes.push(t.code);
      const cmp = compareIsoDesc(t.updatedAt, byCode.updatedAt);
      if (cmp > 0) newerInBackupTaskCount += 1;
      else if (cmp < 0) newerInCurrentTaskCount += 1;
    } else {
      newTaskCount += 1;
      if (sampleNewTasks.length < 6) {
        sampleNewTasks.push({
          code: t.code,
          title: t.title,
          managementYear: getTaskManagementYear(t),
        });
      }
    }
  }

  let duplicateDomainIds = 0;
  let newDomainCount = 0;
  for (const d of backup.domains) {
    if (curDomainIds.has(d.id)) duplicateDomainIds += 1;
    else newDomainCount += 1;
  }

  let duplicateYearIds = 0;
  let newYearCount = 0;
  for (const y of backup.managedYears || []) {
    if (curYearIds.has(y.id) || curYearNums.has(y.year)) duplicateYearIds += 1;
    else newYearCount += 1;
  }

  let duplicateReminderIds = 0;
  let newReminderCount = 0;
  for (const r of backup.examReminders) {
    if (curReminderIds.has(r.id)) duplicateReminderIds += 1;
    else newReminderCount += 1;
  }

  let duplicateInspectionReminderIds = 0;
  let newInspectionReminderCount = 0;
  for (const r of backup.inspectionReminders || []) {
    if (curInspectionReminderIds.has(r.id)) duplicateInspectionReminderIds += 1;
    else newInspectionReminderCount += 1;
  }

  let duplicateTemplateIds = 0;
  let newTemplateCount = 0;
  for (const tpl of backup.templates || []) {
    if (curTemplateIds.has(tpl.id)) duplicateTemplateIds += 1;
    else newTemplateCount += 1;
  }

  return {
    totalInBackup: {
      years: (backup.managedYears || []).length,
      domains: backup.domains.length,
      tasks: backup.tasks.length,
      templates: (backup.templates || []).length,
      reminders: backup.examReminders.length,
      inspectionReminders: (backup.inspectionReminders || []).length,
      logs: backup.activityLogs.length,
    },
    duplicateTaskIds,
    duplicateTaskCodes,
    newTaskCount,
    newerInBackupTaskCount,
    newerInCurrentTaskCount,
    duplicateDomainIds,
    newDomainCount,
    duplicateYearIds,
    newYearCount,
    duplicateReminderIds,
    newReminderCount,
    duplicateInspectionReminderIds,
    newInspectionReminderCount,
    duplicateTemplateIds,
    newTemplateCount,
    sampleDuplicateCodes,
    sampleNewTasks,
  };
}

export function applyBackupRestorePlan(
  current: AppWorkspaceState,
  backup: AppWorkspaceState,
  mode: BackupRestoreMode,
  nowIso: string = new Date().toISOString()
): AppWorkspaceState {
  if (mode === 'replace') {
    const normalizedTasks = backup.tasks.map((t) => ({
      ...t,
      managementYear: getTaskManagementYear(t),
    }));
    const managedYears = sortManagedYearsNewestFirst(
      backup.managedYears?.length ? backup.managedYears : current.managedYears
    );
    return {
      ...backup,
      tasks: normalizedTasks,
      managedYears,
      taskCounters: reconcileTaskCounters(
        { ...(current.taskCounters || {}), ...(backup.taskCounters || {}) },
        [...current.tasks, ...normalizedTasks],
        managedYears
      ),
      templates: Array.isArray(backup.templates) ? backup.templates : current.templates,
      inspectionReminders: Array.isArray(backup.inspectionReminders)
        ? backup.inspectionReminders
        : [],
      settings: { ...current.settings, ...(backup.settings || {}) } as UserSettings,
      lastUpdatedAt: nowIso,
    };
  }

  const mergeById = <T extends { id: string; updatedAt: string }>(cur: T[], inc: T[]): T[] => {
    const map = new Map<string, T>(cur.map((item) => [item.id, item]));
    for (const item of inc) {
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else if (mode === 'merge' && compareIsoDesc(item.updatedAt, existing.updatedAt) > 0) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  };

  // Years deduplicate by id AND year number
  const mergedYearsMap = new Map<number, ManagedYear>(
    current.managedYears.map((y) => [y.year, y])
  );
  for (const y of backup.managedYears || []) {
    const existing = mergedYearsMap.get(y.year);
    if (!existing) {
      mergedYearsMap.set(y.year, y);
    } else if (mode === 'merge' && compareIsoDesc(y.updatedAt, existing.updatedAt) > 0) {
      mergedYearsMap.set(y.year, { ...y, id: existing.id });
    }
  }
  const managedYears = sortManagedYearsNewestFirst(Array.from(mergedYearsMap.values()));

  const domains = mergeById<WorkDomain>(current.domains, backup.domains).sort(
    (a, b) => a.order - b.order
  );

  // Tasks deduplicate by id AND code so codes never collide
  const tasksById = new Map<string, WorkTask>(current.tasks.map((t) => [t.id, t]));
  const codeToId = new Map<string, string>(
    current.tasks.map((t) => [t.code.trim().toUpperCase(), t.id])
  );
  for (const rawTask of backup.tasks) {
    const t: WorkTask = { ...rawTask, managementYear: getTaskManagementYear(rawTask) };
    const codeKey = t.code.trim().toUpperCase();
    const existingById = tasksById.get(t.id);
    const existingIdForCode = codeToId.get(codeKey);

    if (existingById) {
      if (mode === 'merge' && compareIsoDesc(t.updatedAt, existingById.updatedAt) > 0) {
        tasksById.set(t.id, t);
      }
    } else if (existingIdForCode) {
      const existingByCode = tasksById.get(existingIdForCode);
      if (
        mode === 'merge' &&
        existingByCode &&
        compareIsoDesc(t.updatedAt, existingByCode.updatedAt) > 0
      ) {
        tasksById.set(existingByCode.id, { ...t, id: existingByCode.id });
      }
    } else {
      tasksById.set(t.id, t);
      codeToId.set(codeKey, t.id);
    }
  }
  const tasks = Array.from(tasksById.values());

  const templates = mergeById<WorkTemplate>(current.templates || [], backup.templates || []);
  const examReminders = mergeById<ExamReminder>(current.examReminders, backup.examReminders);
  const inspectionReminders = mergeById<InspectionReminder>(
    current.inspectionReminders || [],
    backup.inspectionReminders || []
  );

  const logMap = new Map(current.activityLogs.map((l) => [l.id, l]));
  for (const l of backup.activityLogs || []) {
    if (!logMap.has(l.id)) logMap.set(l.id, l);
  }
  const activityLogs = Array.from(logMap.values())
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 500);

  return {
    ...current,
    managedYears,
    domains,
    tasks,
    taskCounters: reconcileTaskCounters(
      { ...(current.taskCounters || {}), ...(backup.taskCounters || {}) },
      tasks,
      managedYears
    ),
    templates,
    examReminders,
    inspectionReminders,
    activityLogs,
    settings:
      mode === 'merge'
        ? { ...current.settings, ...(backup.settings || {}), defaultYear: current.settings.defaultYear ?? backup.settings?.defaultYear ?? null }
        : current.settings,
    readNotificationIds: Array.from(
      new Set([...(current.readNotificationIds || []), ...(backup.readNotificationIds || [])])
    ),
    lastUpdatedAt: nowIso,
  };
}

export interface TaskExcelDuplicateCheck {
  uniqueTasks: WorkTask[];
  duplicateTasks: WorkTask[];
}

export function classifyExcelTaskDuplicates(
  candidateTasks: WorkTask[],
  existingTasks: WorkTask[]
): TaskExcelDuplicateCheck {
  const signature = (t: WorkTask) =>
    `${t.title.trim().toLowerCase()}|${t.domainId}|${t.startDate}|${getTaskManagementYear(t)}`;
  const existingSigs = new Set(existingTasks.map(signature));
  const seenInBatch = new Set<string>();

  const uniqueTasks: WorkTask[] = [];
  const duplicateTasks: WorkTask[] = [];
  for (const t of candidateTasks) {
    const sig = signature(t);
    if (existingSigs.has(sig) || seenInBatch.has(sig)) {
      duplicateTasks.push(t);
    } else {
      seenInBatch.add(sig);
      uniqueTasks.push(t);
    }
  }
  return { uniqueTasks, duplicateTasks };
}
