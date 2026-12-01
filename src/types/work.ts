export type PriorityLevel = 'Cao' | 'Trung bình' | 'Thấp';

export type TaskStatus =
  | 'Chưa thực hiện'
  | 'Đang thực hiện'
  | 'Chờ xử lý'
  | 'Hoàn thành'
  | 'Tạm hoãn';

export type StageStatus =
  | 'Chưa thực hiện'
  | 'Đang thực hiện'
  | 'Hoàn thành'
  | 'Tạm hoãn';

export type DeadlineStatus =
  | 'Còn trên 7 ngày'
  | 'Sắp đến hạn'
  | 'Sắp đến hạn gấp'
  | 'Đến hạn hôm nay'
  | 'Quá hạn'
  | 'Đã hoàn thành';

export type DomainColorKey = 'brown' | 'gold' | 'silver' | 'slate' | 'emerald' | 'amber';

export type TaskViewMode = 'list' | 'kanban' | 'timeline' | 'calendar';

export type YearFilterValue = number | 'ALL' | null;

export type SettingsSubSection =
  | 'settings-years'
  | 'settings-domains'
  | 'settings-templates'
  | 'settings-preferences'
  | 'settings-backup-excel'
  | 'settings-cloud-sync';

export type NavSection =
  | 'dashboard'
  | 'today-work'
  | 'all-tasks'
  | 'domain-qa'
  | 'domain-exam'
  | 'exam-schedules'
  | 'domain-inspect'
  | 'inspection-schedules'
  | 'domain-other'
  | `domain-${string}`
  | 'calendar'
  | 'logs'
  | 'reports'
  | 'settings'
  | SettingsSubSection;

export interface WorkDomain {
  id: string;
  code: string;
  name: string;
  description: string;
  colorKey: DomainColorKey;
  isCore: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: string;
  dataUrl?: string; // optional small file preview/download
  url?: string;
}

export interface ExtensionRecord {
  id: string;
  targetType: 'task' | 'stage';
  targetId: string;
  targetTitle: string;
  previousDueDate: string;
  initialDueDate: string;
  newDueDate: string;
  reason: string;
  extendedAt: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
}

export interface WorkNoteEntry {
  id: string;
  targetType: 'task' | 'stage';
  targetId: string;
  targetTitle?: string;
  createdAt: string; // ISO datetime
  performedContent: string;
  achievedResult: string;
  difficulties: string;
  nextSteps: string;
  attachments: AttachmentItem[];
}

export interface PauseHistoryEntry {
  id: string;
  action: 'pause' | 'resume';
  timestamp: string;
  reason?: string;
  progressAtAction: number;
  resumedStatus?: TaskStatus;
}

export interface WorkStage {
  id: string;
  order: number;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  initialDueDate: string; // YYYY-MM-DD
  currentDueDate: string; // YYYY-MM-DD
  actualCompletedDate?: string; // YYYY-MM-DD
  status: StageStatus;
  priority: PriorityLevel;
  sequential: boolean;
  notes: string;
  extensions: ExtensionRecord[];
  workNotes: WorkNoteEntry[];
}

export type YearStatus = 'Đang hoạt động' | 'Lập kế hoạch' | 'Đã khóa' | 'Lưu trữ';

export interface ManagedYear {
  id: string;
  year: number;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: YearStatus;
  notes: string;
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export interface WorkTask {
  id: string;
  code: string;
  title: string;
  domainId: string;
  managementYear: number;
  description: string;
  startDate: string; // YYYY-MM-DD
  initialDueDate: string; // YYYY-MM-DD
  currentDueDate: string; // YYYY-MM-DD
  actualCompletedDate?: string; // YYYY-MM-DD
  priority: PriorityLevel;
  status: TaskStatus;
  manualProgress: number; // used when stages.length === 0
  notesSummary: string;
  waitingReason?: string;
  waitingSince?: string;
  sourceTemplateId?: string;
  sourceTemplateName?: string;
  pauseReason?: string;
  pausedAt?: string;
  stages: WorkStage[];
  extensions: ExtensionRecord[];
  workNotes: WorkNoteEntry[];
  pauseHistory: PauseHistoryEntry[];
  attachments: AttachmentItem[];
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export interface WorkTemplateStage {
  id: string;
  order: number;
  title: string;
  description: string;
  offsetDays: number; // Relative due days from task startDate
  sequential: boolean;
  defaultNotes: string;
}

export interface WorkTemplate {
  id: string;
  name: string;
  domainId: string;
  description: string;
  defaultNotes: string;
  defaultPriority: PriorityLevel;
  isFrequent: boolean;
  stages: WorkTemplateStage[];
  usageCount: number;
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export type TodayWorkGroupKey =
  | 'today'
  | 'due_soon_2d'
  | 'overdue'
  | 'pending'
  | 'recently_updated';

export type TodayWorkSortKey = 'default' | 'dueDate' | 'priority' | 'updatedAt';

export interface TodayWorkItem {
  task: WorkTask;
  groupKey: TodayWorkGroupKey;
  relatedStage?: WorkStage;
  matchedStagesCount: number;
  dueDate: string;
  daysDelta: number; // negative = overdue, 0 = today, positive = days left
  waitingReasonText?: string;
  waitingSinceText?: string;
  relatedNoteText?: string;
  recentUpdateSummary?: string;
}

export type ExamFormat =
  | 'Trắc nghiệm trực tuyến'
  | 'Tự luận'
  | 'Vấn đáp'
  | 'Thực hành'
  | 'Kết hợp'
  | string;

export type ExamScheduleViewMode = 'day' | 'week' | 'month' | 'list';

export interface ExamReminder {
  id: string;
  title: string;
  examFormat?: ExamFormat;
  examDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string; // HH:mm
  location: string;
  proctor?: string;
  notes: string;
  linkedTaskId?: string;
  seen: boolean;
  cancelled: boolean;
  completed?: boolean;
  completedAt?: string;
  notifiedKey: string; // `${examDate}_${startTime}` when 24h alert triggered
  createdAt: string;
  updatedAt: string;
}

export type InspectionScheduleViewMode = 'day' | 'week' | 'month' | 'list';

export interface InspectionReminder {
  id: string;
  title: string;
  content: string;
  inspectionDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string; // HH:mm
  location: string;
  inspectedUnit?: string;
  participants?: string;
  notes: string;
  linkedTaskId?: string;
  seen: boolean;
  cancelled: boolean;
  completed?: boolean;
  completedAt?: string;
  notifiedKey: string; // `${inspectionDate}_${startTime}` when 24h alert triggered
  createdAt: string;
  updatedAt: string;
}

export type ActivityActionType =
  | 'TASK_CREATED'
  | 'TASK_UPDATED'
  | 'TASK_DELETED'
  | 'TASK_DUPLICATED'
  | 'TASK_TRANSFERRED'
  | 'TASK_YEAR_TRANSFERRED'
  | 'TASK_STATUS_CHANGED'
  | 'TASK_PAUSED'
  | 'TASK_RESUMED'
  | 'TASK_COMPLETED'
  | 'TASK_EXTENDED'
  | 'STAGE_ADDED'
  | 'STAGE_UPDATED'
  | 'STAGE_DELETED'
  | 'STAGE_REORDERED'
  | 'STAGE_COMPLETED'
  | 'STAGE_EXTENDED'
  | 'NOTE_ADDED'
  | 'DOMAIN_CREATED'
  | 'DOMAIN_UPDATED'
  | 'DOMAIN_DELETED'
  | 'YEAR_CREATED'
  | 'YEAR_UPDATED'
  | 'YEAR_DELETED'
  | 'YEAR_LOCK_CHANGED'
  | 'DEFAULT_YEAR_CHANGED'
  | 'EXAM_REMINDER_CREATED'
  | 'EXAM_REMINDER_UPDATED'
  | 'EXAM_REMINDER_COMPLETED'
  | 'EXAM_REMINDER_CANCELLED'
  | 'EXAM_REMINDER_NOTIFIED'
  | 'EXAM_REMINDER_IMPORTED'
  | 'INSPECTION_REMINDER_CREATED'
  | 'INSPECTION_REMINDER_UPDATED'
  | 'INSPECTION_REMINDER_COMPLETED'
  | 'INSPECTION_REMINDER_CANCELLED'
  | 'INSPECTION_REMINDER_NOTIFIED'
  | 'TEMPLATE_CREATED'
  | 'TEMPLATE_UPDATED'
  | 'TEMPLATE_DELETED'
  | 'DATA_RESTORED'
  | 'DATA_IMPORTED';

export interface ActivityLog {
  id: string;
  timestamp: string; // ISO datetime
  actionType: ActivityActionType;
  summary: string;
  details: string;
  taskId?: string;
  taskCode?: string;
  taskTitle?: string;
  domainId?: string;
  stageId?: string;
  stageTitle?: string;
  actorName: string;
}

export interface UserSettings {
  displayName: string;
  department: string;
  institution: string;
  defaultYear: number | null;
  defaultReminderDays: 2 | 3 | 5 | 7;
  defaultPriority: PriorityLevel;
  density: 'comfortable' | 'compact';
  defaultTaskView: TaskViewMode;
  browserNotifications: boolean;
}

export type NotificationCategory =
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'stage_due_soon'
  | 'stale'
  | 'exam_24h'
  | 'inspection_24h'
  | 'high_priority';

export interface SystemNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  subtitle: string;
  targetType: 'task' | 'exam' | 'inspection';
  taskId?: string;
  stageId?: string;
  reminderId?: string;
  dueDate?: string;
  urgencyRank: number; // lower = more urgent
  read: boolean;
  createdAt: string;
}

export type AnnualReportDateMode =
  | 'managementYear'
  | 'createdAt'
  | 'startDate'
  | 'actualCompletedDate'
  | 'initialDueDate'
  | 'currentDueDate';

export interface AnnualReportFilters {
  year: YearFilterValue;
  dateMode: AnnualReportDateMode;
  domainId: string; // 'ALL' or domain id
  status: string; // 'ALL' or TaskStatus
  priority: string; // 'ALL' or PriorityLevel
  completionFilter: 'ALL' | 'completed' | 'incomplete';
  fromDate: string;
  toDate: string;
}

export interface WordReportSections {
  overview: string;
  domainResults: Record<string, string>;
  incompleteAndCauses: string;
  carryoverNextYear: string;
  generalEvaluation: string;
}

export interface TaskYearCounter {
  id: string;
  year: number;
  lastSequence: number;
  updatedAt: string;
}

export interface AppWorkspaceState {
  domains: WorkDomain[];
  managedYears: ManagedYear[];
  tasks: WorkTask[];
  taskCounters?: Record<string, number>;
  templates: WorkTemplate[];
  examReminders: ExamReminder[];
  inspectionReminders: InspectionReminder[];
  activityLogs: ActivityLog[];
  settings: UserSettings;
  readNotificationIds: string[];
  lastUpdatedAt: string;
}
