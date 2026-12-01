import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  buildTemplateFromTask,
  calculateTaskProgress,
  canDeleteDomain,
  canDeleteManagedYear,
  canPauseTask,
  checkSequentialStageWarning,
  computeAnnualReportSummary,
  computeDashboardMetrics,
  computeTodayWorkGroups,
  deriveStatusFromProgress,
  doesDateMatchYearFilter,
  evaluateExamReminder,
  evaluateInspectionReminder,
  filterExamReminders,
  filterInspectionReminders,
  filterTasksByManagementYear,
  filterTasksForAnnualReport,
  formatDisplayDate,
  formatDisplayDateTime,
  formatHeaderExamReminderText,
  formatHeaderInspectionReminderText,
  generateSystemNotifications,
  getActiveHeaderExamReminders,
  getActiveHeaderInspectionReminders,
  getDeadlineStatus,
  getEffectiveCreationYear,
  getExamScheduleBucket,
  getInspectionScheduleBucket,
  getPeriodDateRange,
  getResumedStatusFromProgress,
  getTaskSnapshotForYear,
  getUnifiedActiveHeaderReminders,
  getVietnamIsoDateFromTimestamp,
  getVietnamTodayIso,
  instantiateDraftStagesFromTemplate,
  isValidIsoCalendarDate,
  isYearLocked,
  parseVietnameseDateInput,
  recalculateDraftStagesForStartDate,
  resolveActiveDefaultYear,
  sortManagedYearsNewestFirst,
  validateYearInput,
} from './workRules';
import {
  ExamReminder,
  InspectionReminder,
  ManagedYear,
  WorkDomain,
  WorkStage,
  WorkTask,
  WorkTemplate,
} from '../types/work';

function makeStage(overrides: Partial<WorkStage> = {}): WorkStage {
  return {
    id: 'st-1',
    order: 1,
    title: 'Công đoạn 1',
    description: '',
    startDate: '2026-11-01',
    initialDueDate: '2026-11-10',
    currentDueDate: '2026-11-10',
    status: 'Chưa thực hiện',
    priority: 'Trung bình',
    sequential: true,
    notes: '',
    extensions: [],
    workNotes: [],
    ...overrides,
  };
}

function makeTask(overrides: Partial<WorkTask> = {}): WorkTask {
  return {
    id: 'task-1',
    code: 'CV-2026-001',
    title: 'Nhiệm vụ mẫu',
    domainId: 'domain-qa',
    managementYear: 2026,
    description: '',
    startDate: '2026-11-01',
    initialDueDate: '2026-11-30',
    currentDueDate: '2026-11-30',
    priority: 'Trung bình',
    status: 'Chưa thực hiện',
    manualProgress: 0,
    notesSummary: '',
    stages: [],
    extensions: [],
    workNotes: [],
    pauseHistory: [],
    attachments: [],
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-26T08:00:00.000Z',
    ...overrides,
  };
}

function makeYear(overrides: Partial<ManagedYear> = {}): ManagedYear {
  return {
    id: 'year-2026',
    year: 2026,
    name: 'Năm 2026',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    status: 'Đang hoạt động',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('calculateTaskProgress computes stage ratio (e.g. 5/8 = 62.5%) and ignores manual override when stages exist', () => {
  const stages = Array.from({ length: 8 }, (_, idx) =>
    makeStage({
      id: `st-${idx + 1}`,
      order: idx + 1,
      status: idx < 5 ? 'Hoàn thành' : 'Chưa thực hiện',
    })
  );
  const task = makeTask({ stages, manualProgress: 10 });
  assert.equal(calculateTaskProgress(task), 62.5);
});

test('calculateTaskProgress uses clamped manualProgress when no stages exist', () => {
  assert.equal(calculateTaskProgress(makeTask({ stages: [], manualProgress: 45 })), 45);
  assert.equal(calculateTaskProgress(makeTask({ stages: [], manualProgress: 150 })), 100);
});

test('deriveStatusFromProgress and pause/resume preserve progress and enforce business rules', () => {
  assert.equal(deriveStatusFromProgress(0, 'Chưa thực hiện'), 'Chưa thực hiện');
  assert.equal(deriveStatusFromProgress(62.5, 'Chưa thực hiện'), 'Đang thực hiện');
  assert.equal(deriveStatusFromProgress(100, 'Đang thực hiện'), 'Hoàn thành');
  assert.equal(deriveStatusFromProgress(62.5, 'Tạm hoãn'), 'Tạm hoãn');

  assert.equal(canPauseTask({ status: 'Hoàn thành' }, 'Lý do').ok, false);
  assert.equal(canPauseTask({ status: 'Đang thực hiện' }, '  ').ok, false);
  assert.equal(canPauseTask({ status: 'Đang thực hiện' }, 'Chờ ý kiến lãnh đạo').ok, true);

  assert.equal(getResumedStatusFromProgress(0), 'Chưa thực hiện');
  assert.equal(getResumedStatusFromProgress(62.5), 'Đang thực hiện');
  assert.equal(getResumedStatusFromProgress(100), 'Hoàn thành');
});

test('getDeadlineStatus distinguishes all 6 deadline states accurately', () => {
  const today = '2026-11-26';
  assert.equal(getDeadlineStatus('2026-11-20', true, today), 'Đã hoàn thành');
  assert.equal(getDeadlineStatus('2026-11-25', false, today), 'Quá hạn');
  assert.equal(getDeadlineStatus('2026-11-26', false, today), 'Đến hạn hôm nay');
  assert.equal(getDeadlineStatus('2026-11-28', false, today), 'Sắp đến hạn gấp');
  assert.equal(getDeadlineStatus('2026-12-02', false, today), 'Sắp đến hạn');
  assert.equal(getDeadlineStatus('2026-12-10', false, today), 'Còn trên 7 ngày');
});

test('checkSequentialStageWarning warns when earlier sequential stage is unfinished', () => {
  const stages = [
    makeStage({ id: 's1', order: 1, title: 'Thu thập dữ liệu', status: 'Đang thực hiện', sequential: true }),
    makeStage({ id: 's2', order: 2, title: 'Dự thảo báo cáo', status: 'Chưa thực hiện', sequential: true }),
  ];
  const warning = checkSequentialStageWarning(stages, 's2');
  assert.ok(warning && warning.includes('Thu thập dữ liệu'));

  stages[0].status = 'Hoàn thành';
  assert.equal(checkSequentialStageWarning(stages, 's2'), null);
});

test('canDeleteDomain blocks deletion when tasks remain and returns exact message', () => {
  const tasks = [makeTask({ domainId: 'domain-qa' })];
  const blocked = canDeleteDomain('domain-qa', tasks);
  assert.equal(blocked.ok, false);
  assert.equal(
    blocked.error,
    'Không thể xóa mảng công việc này vì vẫn còn công việc bên trong. Vui lòng xóa toàn bộ công việc thuộc mảng trước khi thực hiện.'
  );
  assert.equal(canDeleteDomain('domain-empty', tasks).ok, true);
});

test('evaluateExamReminder triggers exactly inside 24h window and deduplicates via scheduleKey', () => {
  const reminder: ExamReminder = {
    id: 'rem-1',
    title: 'Coi thi Dược lý 1',
    examDate: '2026-11-28',
    startTime: '07:30',
    location: 'Giảng đường A1',
    notes: '',
    seen: false,
    cancelled: false,
    notifiedKey: '',
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-20T08:00:00.000Z',
  };

  // Before 24h window (2026-11-27 07:00 UTC+7)
  const before = evaluateExamReminder(reminder, new Date('2026-11-27T07:00:00+07:00'));
  assert.equal(before.isWithin24hWindow, false);
  assert.equal(before.shouldTrigger24hNotification, false);

  // Inside 24h window (2026-11-27 07:30 UTC+7)
  const inside = evaluateExamReminder(reminder, new Date('2026-11-27T07:30:00+07:00'));
  assert.equal(inside.isWithin24hWindow, true);
  assert.equal(inside.shouldTrigger24hNotification, true);

  // Already notified for this exact schedule -> no duplicate
  const alreadyNotified = evaluateExamReminder(
    { ...reminder, notifiedKey: '2026-11-28_07:30' },
    new Date('2026-11-27T10:00:00+07:00')
  );
  assert.equal(alreadyNotified.shouldTrigger24hNotification, false);

  // Exam date changed -> scheduleKey changes -> notifies again
  const rescheduled = evaluateExamReminder(
    { ...reminder, examDate: '2026-11-29', notifiedKey: '2026-11-28_07:30' },
    new Date('2026-11-28T08:00:00+07:00')
  );
  assert.equal(rescheduled.shouldTrigger24hNotification, true);
});

test('multi-year annual report keeps historical unfinished state for tasks completed in a later year', () => {
  const multiYearTask = makeTask({
    id: 't-multi',
    managementYear: 2025,
    createdAt: '2025-09-01T08:00:00.000Z',
    startDate: '2025-09-05',
    initialDueDate: '2025-12-20',
    currentDueDate: '2026-03-15',
    status: 'Hoàn thành',
    actualCompletedDate: '2026-03-10',
  });

  const snap2025 = getTaskSnapshotForYear(multiYearTask, 2025);
  assert.equal(snap2025.effectiveStatus, 'Đang thực hiện');
  assert.equal(snap2025.carriedOverToNextYear, true);

  const snap2026 = getTaskSnapshotForYear(multiYearTask, 2026);
  assert.equal(snap2026.effectiveStatus, 'Hoàn thành');
  assert.equal(snap2026.carriedOverToNextYear, false);

  const domains: WorkDomain[] = [
    {
      id: 'domain-qa',
      code: 'MCV-01',
      name: 'Đảm bảo chất lượng',
      description: '',
      colorKey: 'brown',
      isCore: true,
      order: 1,
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
    },
  ];
  const filtered2025 = filterTasksForAnnualReport([multiYearTask], {
    year: 2025,
    dateMode: 'createdAt',
    domainId: 'ALL',
    status: 'ALL',
    priority: 'ALL',
    completionFilter: 'ALL',
    fromDate: '',
    toDate: '',
  });
  assert.equal(filtered2025.length, 1);
  const summary2025 = computeAnnualReportSummary(filtered2025, domains, 2025, '2026-11-26');
  assert.equal(summary2025.completed, 0);
  assert.equal(summary2025.overdue, 0); // currentDueDate is 2026-03-15, refDate is 2025-12-31
});

test('validateYearInput prevents duplicate year/name and invalid date ranges, while allowing future years', () => {
  const existing = [makeYear({ id: 'y-2026', year: 2026, name: 'Năm 2026' })];

  const dupByYear = validateYearInput(
    { name: 'Năm công tác 2026', startDate: '2026-01-01', endDate: '2026-12-31' },
    existing
  );
  assert.equal(dupByYear.ok, false);

  const invalidDate = validateYearInput(
    { name: 'Năm 2028', startDate: '2028-12-31', endDate: '2028-01-01' },
    existing
  );
  assert.equal(invalidDate.ok, false);

  const validFuture = validateYearInput(
    { name: 'Năm 2028', startDate: '2028-01-01', endDate: '2028-12-31', status: 'Lập kế hoạch' },
    existing
  );
  assert.equal(validFuture.ok, true);
  assert.equal(validFuture.year, 2028);

  // Editing same year record allows keeping same year number
  const validEdit = validateYearInput(
    { name: 'Năm 2026 (Điều chỉnh)', startDate: '2026-01-01', endDate: '2026-12-31' },
    existing,
    'y-2026'
  );
  assert.equal(validEdit.ok, true);
  assert.equal(validEdit.year, 2026);
});

test('canDeleteManagedYear enforces default-year and linked-task guards accurately', () => {
  const years = [
    makeYear({ id: 'y-2025', year: 2025, name: 'Năm 2025' }),
    makeYear({ id: 'y-2026', year: 2026, name: 'Năm 2026' }),
    makeYear({ id: 'y-2027', year: 2027, name: 'Năm 2027' }),
  ];
  const tasks = [makeTask({ managementYear: 2025, currentDueDate: '2026-04-01' })];

  // Default year cannot be deleted even with 0 tasks
  const defCheck = canDeleteManagedYear(years[1], tasks, 2026);
  assert.equal(defCheck.ok, false);
  assert.ok(defCheck.error?.includes('năm mặc định'));

  // Year with linked tasks cannot be deleted and reports exact count
  const linkedCheck = canDeleteManagedYear(years[0], tasks, 2026);
  assert.equal(linkedCheck.ok, false);
  assert.equal(linkedCheck.linkedCount, 1);
  assert.ok(linkedCheck.error?.includes('1 công việc liên kết'));

  // Empty non-default year can be deleted
  const emptyCheck = canDeleteManagedYear(years[2], tasks, 2026);
  assert.equal(emptyCheck.ok, true);
  assert.equal(emptyCheck.linkedCount, 0);
});

test('year locking, newest-first sorting, managementYear separation, and ALL-year filtering', () => {
  const years = [
    makeYear({ id: 'y-2025', year: 2025, name: 'Năm 2025', status: 'Đã khóa' }),
    makeYear({ id: 'y-2027', year: 2027, name: 'Năm 2027', status: 'Lập kế hoạch' }),
    makeYear({ id: 'y-2026', year: 2026, name: 'Năm 2026', status: 'Đang hoạt động' }),
  ];

  const sorted = sortManagedYearsNewestFirst(years);
  assert.deepEqual(sorted.map((y) => y.year), [2027, 2026, 2025]);

  assert.equal(isYearLocked(2025, years), true);
  assert.equal(isYearLocked(2026, years), false);
  assert.equal(getEffectiveCreationYear(2025, 2026, years), 2026);
  assert.equal(getEffectiveCreationYear('ALL', 2026, years), 2026);
  assert.equal(getEffectiveCreationYear(2027, 2026, years), 2027);

  // Task assigned to managementYear 2025 stays in 2025 even when currentDueDate spans into 2026
  const task2025 = makeTask({
    id: 't-2025',
    managementYear: 2025,
    startDate: '2025-11-01',
    currentDueDate: '2026-03-01',
  });
  const task2026 = makeTask({ id: 't-2026', managementYear: 2026 });

  assert.equal(filterTasksByManagementYear([task2025, task2026], 2025).length, 1);
  assert.equal(filterTasksByManagementYear([task2025, task2026], 2026).length, 1);
  assert.equal(filterTasksByManagementYear([task2025, task2026], 'ALL').length, 2);

  const metricsAll = computeDashboardMetrics([task2025, task2026], [], 'ALL', '2026-11-26', 2, years);
  assert.equal(metricsAll.total, 2);
});

test('getVietnamTodayIso and getVietnamIsoDateFromTimestamp respect UTC+7 rollover', () => {
  // 2026-11-26T18:30:00Z is 2026-11-27 01:30 in Vietnam (UTC+7)
  const utcEvening = new Date('2026-11-26T18:30:00.000Z');
  assert.equal(getVietnamTodayIso(utcEvening), '2026-11-27');
  assert.equal(getVietnamIsoDateFromTimestamp('2026-11-26T18:30:00.000Z'), '2026-11-27');

  // 2026-11-26T16:59:59Z is 2026-11-26 23:59:59 in Vietnam
  assert.equal(getVietnamIsoDateFromTimestamp('2026-11-26T16:59:59.000Z'), '2026-11-26');
  assert.equal(addDaysToIsoDate('2026-11-27', 2), '2026-11-29');
});

test('computeTodayWorkGroups classifies all 5 groups accurately, deduplicates per group, and uses extended currentDueDate', () => {
  const now = new Date('2026-11-27T02:00:00.000Z'); // 09:00 UTC+7 on 2026-11-27

  const taskToday = makeTask({
    id: 't-today',
    code: 'CV-2026-101',
    title: 'Hạn hôm nay',
    currentDueDate: '2026-11-27',
    updatedAt: '2026-11-10T03:00:00.000Z',
  });

  const taskDueSoonStage = makeTask({
    id: 't-soon',
    code: 'CV-2026-102',
    title: 'Có nhiều công đoạn sắp đến hạn',
    currentDueDate: '2026-12-15',
    updatedAt: '2026-11-26T08:00:00.000Z',
    stages: [
      makeStage({ id: 's1', order: 1, title: 'CĐ ngày mai', currentDueDate: '2026-11-28', status: 'Đang thực hiện' }),
      makeStage({ id: 's2', order: 2, title: 'CĐ ngày kia', currentDueDate: '2026-11-29', status: 'Chưa thực hiện' }),
    ],
  });

  // Extended task: initialDueDate is past, currentDueDate was extended into the future -> NOT overdue!
  const taskExtendedNotOverdue = makeTask({
    id: 't-ext-ok',
    code: 'CV-2026-103',
    title: 'Đã gia hạn hợp lệ',
    initialDueDate: '2026-11-20',
    currentDueDate: '2026-12-05',
    updatedAt: '2026-11-26T10:00:00.000Z',
  });

  const taskOverdue = makeTask({
    id: 't-overdue',
    code: 'CV-2026-104',
    title: 'Quá hạn 3 ngày',
    currentDueDate: '2026-11-24',
    priority: 'Cao',
    updatedAt: '2026-11-12T05:00:00.000Z',
  });

  const taskPending = makeTask({
    id: 't-pending',
    code: 'CV-2026-105',
    title: 'Đang chờ duyệt',
    status: 'Chờ xử lý',
    waitingReason: 'Chờ Hiệu trưởng ký duyệt',
    waitingSince: '2026-11-25T09:00:00.000Z',
    currentDueDate: '2026-12-10',
    updatedAt: '2026-11-25T09:00:00.000Z',
  });

  const taskCompleted = makeTask({
    id: 't-done',
    code: 'CV-2026-106',
    title: 'Đã hoàn thành hôm nay',
    status: 'Hoàn thành',
    currentDueDate: '2026-11-27',
    updatedAt: '2026-11-27T01:00:00.000Z',
  });

  const groups = computeTodayWorkGroups(
    [taskToday, taskDueSoonStage, taskExtendedNotOverdue, taskOverdue, taskPending, taskCompleted],
    2026,
    now
  );

  assert.equal(groups.todayVn, '2026-11-27');
  assert.deepEqual(groups.today.map((i) => i.task.id), ['t-today']);
  // taskDueSoonStage matches 2 stages in 2-day window, appears only once in due_soon_2d
  assert.deepEqual(groups.due_soon_2d.map((i) => i.task.id), ['t-soon']);
  assert.equal(groups.due_soon_2d[0].matchedStagesCount, 2);

  // Overdue excludes taskExtendedNotOverdue and taskCompleted
  assert.deepEqual(groups.overdue.map((i) => i.task.id), ['t-overdue']);
  assert.equal(groups.overdue[0].daysDelta, -3);

  // Pending includes waitingReasonText
  assert.deepEqual(groups.pending.map((i) => i.task.id), ['t-pending']);
  assert.equal(groups.pending[0].waitingReasonText, 'Chờ Hiệu trưởng ký duyệt');

  // Recently updated (within 7 days of 2026-11-27): t-ext-ok (26th), t-soon (26th), t-pending (25th); excludes completed & stale
  assert.deepEqual(
    groups.recently_updated.map((i) => i.task.id),
    ['t-ext-ok', 't-soon', 't-pending']
  );

  // Domain filtering works
  const otherDomainTask = makeTask({
    id: 't-exam',
    domainId: 'domain-exam',
    currentDueDate: '2026-11-27',
    updatedAt: '2026-11-27T01:00:00.000Z',
  });
  const filteredGroups = computeTodayWorkGroups([taskToday, otherDomainTask], 2026, now, {
    domainFilter: 'domain-exam',
  });
  assert.deepEqual(filteredGroups.today.map((i) => i.task.id), ['t-exam']);
});

test('buildTemplateFromTask strips runtime completion/history and instantiates + recalculates stages cleanly', () => {
  const sourceTask = makeTask({
    id: 't-source',
    title: 'Tổ chức coi thi học kỳ',
    domainId: 'domain-exam',
    startDate: '2026-11-01',
    priority: 'Cao',
    notesSummary: 'Lưu ý chung',
    status: 'Hoàn thành',
    stages: [
      makeStage({
        id: 'st-a',
        order: 1,
        title: 'Lập danh sách phòng thi',
        description: 'Xuất danh sách từ phần mềm đào tạo',
        currentDueDate: '2026-11-04', // +3 days from 2026-11-01
        status: 'Hoàn thành',
        notes: 'Đối chiếu phòng đào tạo',
        sequential: true,
      }),
      makeStage({
        id: 'st-b',
        order: 2,
        title: 'Phân công cán bộ coi thi',
        currentDueDate: '2026-11-09', // +8 days from 2026-11-01
        status: 'Hoàn thành',
        sequential: false,
      }),
    ],
    extensions: [
      {
        id: 'ext-1',
        targetType: 'task',
        targetId: 't-source',
        targetTitle: 'Tổ chức coi thi',
        previousDueDate: '2026-11-10',
        initialDueDate: '2026-11-10',
        newDueDate: '2026-11-12',
        reason: 'Lý do cũ',
        extendedAt: '2026-11-09',
        notes: '',
        createdAt: '2026-11-09T00:00:00.000Z',
      },
    ],
    workNotes: [
      {
        id: 'wn-1',
        targetType: 'task',
        targetId: 't-source',
        createdAt: '2026-11-05T00:00:00.000Z',
        performedContent: 'Nhật ký cũ không được sao chép',
        achievedResult: '',
        difficulties: '',
        nextSteps: '',
        attachments: [],
      },
    ],
  });

  const tpl: WorkTemplate = buildTemplateFromTask(sourceTask, 'Quy trình coi thi chuẩn', 'domain-exam');
  assert.equal(tpl.name, 'Quy trình coi thi chuẩn');
  assert.equal(tpl.defaultPriority, 'Cao');
  assert.equal(tpl.defaultNotes, 'Lưu ý chung');
  assert.equal(tpl.stages.length, 2);
  assert.equal(tpl.stages[0].offsetDays, 3);
  assert.equal(tpl.stages[1].offsetDays, 8);
  assert.equal(tpl.stages[1].sequential, false);

  const drafts = instantiateDraftStagesFromTemplate(tpl, '2027-01-10');
  assert.equal(drafts[0].dueDate, '2027-01-13');
  assert.equal(drafts[1].dueDate, '2027-01-18');
  assert.equal(drafts[0].notes, 'Đối chiếu phòng đào tạo');

  const recalc = recalculateDraftStagesForStartDate(drafts, '2027-02-01');
  assert.equal(recalc[0].dueDate, '2027-02-04');
  assert.equal(recalc[1].dueDate, '2027-02-09');
});

test('getActiveHeaderExamReminders filters 24h window, excludes completed/cancelled, and formats header text', () => {
  const now = new Date('2026-11-27T08:00:00+07:00');
  const reminders: ExamReminder[] = [
    {
      id: 'r1',
      title: 'Coi thi Dược lý 1',
      examFormat: 'Trắc nghiệm trực tuyến',
      examDate: '2026-11-27',
      startTime: '14:00',
      location: 'Phòng P201 – Nhà C',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'r2',
      title: 'Tổ chức thi Hóa dược 2',
      examFormat: 'Tự luận',
      examDate: '2026-11-28',
      startTime: '07:30',
      location: 'Giảng đường A1',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'r3-completed',
      title: 'Ca thi sáng đã xong',
      examFormat: 'Vấn đáp',
      examDate: '2026-11-27',
      startTime: '10:00',
      location: 'P101',
      notes: '',
      seen: false,
      cancelled: false,
      completed: true,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'r4-cancelled',
      title: 'Ca thi đã hủy',
      examFormat: 'Tự luận',
      examDate: '2026-11-27',
      startTime: '16:00',
      location: 'P102',
      notes: '',
      seen: false,
      cancelled: true,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'r5-future',
      title: 'Ca thi tuần sau',
      examFormat: 'Tự luận',
      examDate: '2026-12-03',
      startTime: '09:00',
      location: 'P202',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
  ];

  const active = getActiveHeaderExamReminders(reminders, now);
  assert.deepEqual(
    active.map((a) => a.reminder.id),
    ['r1', 'r2']
  );

  const text = formatHeaderExamReminderText(active[0].reminder);
  assert.equal(
    text,
    'Nhắc lịch: Bạn có lịch tổ chức thi, coi thi Coi thi Dược lý 1 vào ngày 27/11/2026 lúc 14:00 tại Phòng P201 – Nhà C.'
  );

  assert.equal(getExamScheduleBucket(reminders[2], now), 'past');
  assert.equal(getExamScheduleBucket(reminders[3], now), 'past');
  assert.equal(getExamScheduleBucket(reminders[4], now), 'upcoming');

  const onlyOnline = filterExamReminders(reminders, { examFormat: 'Trắc nghiệm trực tuyến' }, now);
  assert.deepEqual(onlyOnline.map((r) => r.id), ['r1']);

  const q4 = getPeriodDateRange(2026, 'quarter', 4);
  assert.deepEqual(q4, { fromDate: '2026-10-01', toDate: '2026-12-31', label: 'Quý 4/2026' });
  const feb2026 = getPeriodDateRange(2026, 'month', 2);
  assert.deepEqual(feb2026, { fromDate: '2026-02-01', toDate: '2026-02-28', label: 'Tháng 02/2026' });
});

test('QUY ĐỊNH VỀ BỘ LỌC NĂM: resolveActiveDefaultYear, doesDateMatchYearFilter, and null-year isolation', () => {
  const years = [
    makeYear({ id: 'y-2025', year: 2025, name: 'Năm 2025', startDate: '2025-01-01', endDate: '2025-12-31' }),
    makeYear({ id: 'y-2026', year: 2026, name: 'Năm 2026', startDate: '2026-01-01', endDate: '2026-12-31' }),
  ];

  // Default year resolution never falls back to 'ALL' or arbitrary year when missing/unset
  assert.equal(resolveActiveDefaultYear(2026, years), 2026);
  assert.equal(resolveActiveDefaultYear(null, years), null);
  assert.equal(resolveActiveDefaultYear(undefined, years), null);
  assert.equal(resolveActiveDefaultYear(2099, years), null);

  // Schedule/date matching respects selected year, 'ALL', and unset null
  assert.equal(doesDateMatchYearFilter('2026-11-27', 2026, years), true);
  assert.equal(doesDateMatchYearFilter('2025-12-31', 2026, years), false);
  assert.equal(doesDateMatchYearFilter('2025-12-31', 'ALL', years), true);
  assert.equal(doesDateMatchYearFilter('2026-11-27', null, years), false);
  assert.equal(doesDateMatchYearFilter('', 2026, years), false);

  // Unset default year (null) yields empty scoped results instead of silently showing ALL tasks
  const tasks = [
    makeTask({ id: 't-2025', managementYear: 2025, currentDueDate: '2026-11-27' }),
    makeTask({ id: 't-2026', managementYear: 2026, currentDueDate: '2026-11-27' }),
  ];
  assert.deepEqual(filterTasksByManagementYear(tasks, null), []);

  const metricsNull = computeDashboardMetrics(tasks, [], null, '2026-11-27', 2, years);
  assert.equal(metricsNull.total, 0);

  const todayNull = computeTodayWorkGroups(tasks, null, new Date('2026-11-27T02:00:00.000Z'));
  assert.deepEqual(todayNull.today, []);
  assert.deepEqual(todayNull.overdue, []);

  const reportNull = filterTasksForAnnualReport(tasks, {
    year: null,
    dateMode: 'managementYear',
    domainId: 'ALL',
    status: 'ALL',
    priority: 'ALL',
    completionFilter: 'ALL',
    fromDate: '',
    toDate: '',
  });
  assert.deepEqual(reportNull, []);

  // When defaultYear is null, empty non-linked years can still be deleted
  const empty2027 = makeYear({ id: 'y-2027', year: 2027, name: 'Năm 2027' });
  assert.equal(canDeleteManagedYear(empty2027, tasks, null).ok, true);
});

test('ĐỊNH DẠNG NGÀY dd/mm/yyyy: parseVietnameseDateInput, formatDisplayDate, formatDisplayDateTime (UTC+7)', () => {
  // Valid Vietnamese dd/mm/yyyy and single-digit d/m/yyyy
  assert.deepEqual(parseVietnameseDateInput('05/12/2026'), {
    ok: true,
    iso: '2026-12-05',
  });
  assert.deepEqual(parseVietnameseDateInput('5/1/2026'), {
    ok: true,
    iso: '2026-01-05',
  });

  // Leap year validation
  assert.equal(parseVietnameseDateInput('29/02/2024').ok, true);
  assert.equal(parseVietnameseDateInput('29/02/2025').ok, false);
  assert.equal(parseVietnameseDateInput('31/02/2026').ok, false);
  assert.equal(parseVietnameseDateInput('31/04/2026').ok, false);

  // Never swaps mm/dd/yyyy into dd/mm/yyyy (month 25 must fail, not become Dec 25)
  assert.equal(parseVietnameseDateInput('12/25/2026').ok, false);

  // Rejects ISO yyyy-mm-dd text in Vietnamese date input
  assert.equal(parseVietnameseDateInput('2026-12-05').ok, false);
  assert.equal(parseVietnameseDateInput('').ok, false);

  // Strict ISO calendar check
  assert.equal(isValidIsoCalendarDate('2026-02-29'), false);
  assert.equal(isValidIsoCalendarDate('2024-02-29'), true);

  // validateYearInput rejects invalid calendar dates
  assert.equal(
    validateYearInput({ name: 'Năm 2029', startDate: '2029-02-30', endDate: '2029-12-31' }, []).ok,
    false
  );

  // Display formatting always returns dd/mm/yyyy and converts ISO timestamps to UTC+7
  assert.equal(formatDisplayDate('2026-12-05'), '05/12/2026');
  assert.equal(formatDisplayDate('2026-11-26T18:30:00.000Z'), '27/11/2026');
  assert.equal(formatDisplayDateTime('2026-11-26T18:30:00.000Z'), '27/11/2026 01:30');
  assert.equal(formatDisplayDateTime('2026-12-05T07:15:00+07:00'), '05/12/2026 07:15');
});

test('LỊCH THANH TRA & THÔNG BÁO HỢP NHẤT TRÊN HEADER: multiple simultaneous Exam + Inspection 24h reminders', () => {
  // Now: 2026-11-27 08:00 UTC+7
  const now = new Date('2026-11-27T01:00:00.000Z');

  const examReminders: ExamReminder[] = [
    {
      id: 'ex-1',
      title: 'Coi thi Hóa dược 1',
      examFormat: 'Tự luận',
      examDate: '2026-11-27',
      startTime: '14:00',
      location: 'Giảng đường A1',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'ex-2-cancelled',
      title: 'Coi thi đã hủy',
      examFormat: 'Tự luận',
      examDate: '2026-11-27',
      startTime: '15:00',
      location: 'P101',
      notes: '',
      seen: false,
      cancelled: true,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
  ];

  const inspectionReminders: InspectionReminder[] = [
    {
      id: 'in-1',
      title: 'Kiểm tra công tác coi thi phòng A1',
      content: 'Kiểm tra niêm phong túi đề',
      inspectionDate: '2026-11-27',
      startTime: '14:00', // Exact same date & time as ex-1
      endTime: '15:30',
      location: 'Giảng đường A1',
      inspectedUnit: 'Tổ coi thi số 1',
      participants: 'Đoàn thanh tra nội bộ',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'in-2',
      title: 'Thanh tra hồ sơ lưu trữ',
      content: 'Kiểm tra hồ sơ',
      inspectionDate: '2026-11-28',
      startTime: '07:30', // +23.5h -> within 24h
      location: 'Phòng Hành chính',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'in-3-completed',
      title: 'Lịch thanh tra đã hoàn thành',
      content: '',
      inspectionDate: '2026-11-27',
      startTime: '16:00',
      location: 'Phòng B2',
      notes: '',
      seen: true,
      cancelled: false,
      completed: true,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'in-4-future',
      title: 'Lịch thanh tra tuần sau',
      content: '',
      inspectionDate: '2026-12-05',
      startTime: '09:00',
      location: 'Phòng C3',
      notes: '',
      seen: false,
      cancelled: false,
      completed: false,
      notifiedKey: '',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
  ];

  // Active inspection reminders in 24h window
  const activeInspections = getActiveHeaderInspectionReminders(inspectionReminders, now);
  assert.deepEqual(
    activeInspections.map((a) => a.reminder.id),
    ['in-1', 'in-2']
  );

  // Header text formatting for Inspection
  assert.equal(
    formatHeaderInspectionReminderText(inspectionReminders[0]),
    'Nhắc lịch: Bạn có lịch thanh tra Kiểm tra công tác coi thi phòng A1 vào ngày 27/11/2026 lúc 14:00 tại Giảng đường A1.'
  );

  // Unified header reminders must preserve ALL simultaneous items (exam + multiple inspections) without dropping/overwriting
  const unified = getUnifiedActiveHeaderReminders(examReminders, inspectionReminders, now);
  assert.equal(unified.length, 3);
  assert.deepEqual(
    unified.map((u) => `${u.kind}:${u.id}`),
    ['exam:ex-1', 'inspection:in-1', 'inspection:in-2']
  );
  assert.equal(unified[0].typeLabel, 'Lịch tổ chức thi, coi thi');
  assert.equal(unified[1].typeLabel, 'Lịch thanh tra');

  // Bucket & search filtering
  assert.equal(getInspectionScheduleBucket(inspectionReminders[2], now), 'past');
  assert.equal(getInspectionScheduleBucket(inspectionReminders[3], now), 'upcoming');
  const filtered = filterInspectionReminders(inspectionReminders, { search: 'Bào chế' });
  assert.equal(filtered.length, 0);
  const filteredByUnit = filterInspectionReminders(inspectionReminders, { search: 'Tổ coi thi' });
  assert.deepEqual(filteredByUnit.map((i) => i.id), ['in-1']);

  // System notifications include both exam_24h and inspection_24h
  const notifs = generateSystemNotifications(
    [],
    examReminders,
    2,
    now,
    new Set<string>(),
    inspectionReminders
  );
  assert.equal(notifs.filter((n) => n.category === 'exam_24h').length, 1);
  assert.equal(notifs.filter((n) => n.category === 'inspection_24h').length, 2);
});





