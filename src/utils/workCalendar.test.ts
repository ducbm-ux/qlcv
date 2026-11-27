import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarDeadlineEntries,
  buildCalendarPeriodCells,
  collectAllExtensionHistoryEntries,
  computeCalendarFeasibility,
  getActiveTasksSpanningDate,
  isValidIsoDate,
  shiftCalendarCursor,
} from './workCalendar';
import { WorkDomain, WorkTask } from '../types/work';

const DOMAINS: WorkDomain[] = [
  {
    id: 'domain-qa',
    code: 'MCV-01',
    name: 'Đảm bảo chất lượng',
    description: '',
    colorKey: 'brown',
    isCore: true,
    order: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'domain-exam',
    code: 'MCV-02',
    name: 'Khảo thí',
    description: '',
    colorKey: 'gold',
    isCore: true,
    order: 2,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'domain-inspect',
    code: 'MCV-03',
    name: 'Thanh tra',
    description: '',
    colorKey: 'silver',
    isCore: true,
    order: 3,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

function makeTask(overrides: Partial<WorkTask> = {}): WorkTask {
  return {
    id: 'task-1',
    code: 'CV-2026-001',
    title: 'Công việc mẫu',
    domainId: 'domain-qa',
    managementYear: 2026,
    description: '',
    startDate: '2026-11-10',
    initialDueDate: '2026-11-28',
    currentDueDate: '2026-11-28',
    priority: 'Cao',
    status: 'Đang thực hiện',
    manualProgress: 50,
    notesSummary: '',
    stages: [],
    extensions: [],
    workNotes: [],
    pauseHistory: [],
    attachments: [],
    createdAt: '2026-11-10T08:00:00Z',
    updatedAt: '2026-11-25T08:00:00Z',
    ...overrides,
  };
}

test('syncs main tasks and individual stage deadlines without fabricating missing dates', () => {
  const tasks: WorkTask[] = [
    makeTask({
      id: 't1',
      code: 'CV-2026-001',
      title: 'Kiểm định CTĐT',
      startDate: '2026-11-01',
      initialDueDate: '2026-11-30',
      currentDueDate: '2026-11-30',
      stages: [
        {
          id: 'st-1',
          order: 1,
          title: 'Thu thập minh chứng',
          description: '',
          startDate: '2026-11-01',
          initialDueDate: '2026-11-26',
          currentDueDate: '2026-11-26',
          status: 'Hoàn thành',
          actualCompletedDate: '2026-11-25',
          priority: 'Cao',
          sequential: true,
          notes: '',
          extensions: [],
          workNotes: [],
        },
        {
          id: 'st-2',
          order: 2,
          title: 'Viết báo cáo tự đánh giá',
          description: '',
          startDate: '', // user did not provide startDate
          initialDueDate: '2026-11-28',
          currentDueDate: '2026-11-28',
          status: 'Đang thực hiện',
          priority: 'Cao',
          sequential: true,
          notes: '',
          extensions: [],
          workNotes: [],
        },
        {
          id: 'st-3',
          order: 3,
          title: 'Công đoạn chưa đặt hạn',
          description: '',
          startDate: '',
          initialDueDate: '',
          currentDueDate: '', // blank due date -> must NOT fabricate today
          status: 'Chưa thực hiện',
          priority: 'Thấp',
          sequential: false,
          notes: '',
          extensions: [],
          workNotes: [],
        },
      ],
    }),
  ];

  const now = new Date('2026-11-27T02:00:00Z'); // 09:00 VN on 2026-11-27
  const entries = buildCalendarDeadlineEntries(tasks, DOMAINS, 2026, now, 2);

  assert.equal(entries.length, 3); // 1 main task + 2 stages with valid due dates (st-3 omitted)
  const st2 = entries.find((e) => e.id === 'stage-t1-st-2');
  assert.ok(st2);
  assert.equal(st2.startDate, '');
  assert.equal(st2.dueDate, '2026-11-28');
  assert.equal(st2.calendarState, 'due_soon');

  const st1 = entries.find((e) => e.id === 'stage-t1-st-1');
  assert.ok(st1);
  assert.equal(st1.calendarState, 'completed');
});

test('extended task/stage uses latest currentDueDate and does not warn on old initialDueDate', () => {
  const tasks: WorkTask[] = [
    makeTask({
      id: 't-ext',
      code: 'CV-2026-010',
      title: 'Gia hạn kế hoạch',
      initialDueDate: '2026-11-20', // old date (would be overdue on 2026-11-27)
      currentDueDate: '2026-12-10', // extended to Dec 10
      extensions: [
        {
          id: 'ext-1',
          targetType: 'task',
          targetId: 't-ext',
          targetTitle: 'Gia hạn kế hoạch',
          initialDueDate: '2026-11-20',
          previousDueDate: '2026-11-20',
          newDueDate: '2026-12-10',
          reason: 'Chờ số liệu từ Bộ môn',
          extendedAt: '2026-11-19',
          notes: '',
          createdAt: '2026-11-19T08:00:00Z',
        },
      ],
    }),
  ];

  const now = new Date('2026-11-27T02:00:00Z');
  const entries = buildCalendarDeadlineEntries(tasks, DOMAINS, 2026, now, 2);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].dueDate, '2026-12-10');
  assert.equal(entries[0].isExtended, true);
  assert.equal(entries[0].calendarState, 'in_progress');

  const feasibility = computeCalendarFeasibility(entries);
  assert.equal(feasibility.overdueEntries.length, 0);
  assert.equal(feasibility.nearDeadlineEntries.length, 0);

  const history = collectAllExtensionHistoryEntries(tasks, DOMAINS, 2026);
  assert.equal(history.length, 1);
  assert.equal(history[0].newDueDate, '2026-12-10');
});

test('feasibility detects duplicate deadlines, overdue, and near deadlines in UTC+7 while excluding completed items', () => {
  // 2026-11-27T18:00:00Z is 2026-11-28 01:00 in Vietnam (UTC+7)!
  const now = new Date('2026-11-27T18:00:00Z');
  const tasks: WorkTask[] = [
    makeTask({
      id: 't-a',
      code: 'CV-2026-001',
      domainId: 'domain-qa',
      currentDueDate: '2026-11-29', // +1 day from 2026-11-28 VN
      status: 'Đang thực hiện',
    }),
    makeTask({
      id: 't-b',
      code: 'CV-2026-002',
      domainId: 'domain-exam',
      currentDueDate: '2026-11-29', // same deadline as t-a -> duplicate!
      status: 'Chưa thực hiện',
    }),
    makeTask({
      id: 't-done',
      code: 'CV-2026-003',
      domainId: 'domain-inspect',
      currentDueDate: '2026-11-27', // old date, but completed -> excluded from warnings!
      status: 'Hoàn thành',
      actualCompletedDate: '2026-11-26',
    }),
    makeTask({
      id: 't-late',
      code: 'CV-2026-004',
      domainId: 'domain-exam',
      currentDueDate: '2026-11-27', // overdue on 2026-11-28 VN!
      status: 'Đang thực hiện',
    }),
  ];

  const entries = buildCalendarDeadlineEntries(tasks, DOMAINS, 2026, now, 2);
  const feasibility = computeCalendarFeasibility(entries);

  assert.equal(feasibility.duplicateDeadlineDates.length, 1);
  assert.equal(feasibility.duplicateDeadlineDates[0].date, '2026-11-29');
  assert.equal(feasibility.duplicateDeadlineDates[0].count, 2);
  assert.equal(feasibility.overdueEntries.length, 1);
  assert.equal(feasibility.overdueEntries[0].task.id, 't-late');
  assert.equal(feasibility.nearDeadlineEntries.length, 2); // t-a & t-b on 2026-11-29
  assert.equal(feasibility.completedEntries.length, 1);
});

test('completed parent task prevents incomplete stage entries from appearing in active warnings', () => {
  const now = new Date('2026-11-27T02:00:00Z');
  const tasks: WorkTask[] = [
    makeTask({
      id: 't-parent-done',
      status: 'Hoàn thành',
      currentDueDate: '2026-11-20',
      stages: [
        {
          id: 'st-sub',
          order: 1,
          title: 'Bước con',
          description: '',
          startDate: '2026-11-10',
          initialDueDate: '2026-11-18',
          currentDueDate: '2026-11-18',
          status: 'Đang thực hiện',
          priority: 'Cao',
          sequential: true,
          notes: '',
          extensions: [],
          workNotes: [],
        },
      ],
    }),
  ];
  const entries = buildCalendarDeadlineEntries(tasks, DOMAINS, 2026, now, 2);
  const feasibility = computeCalendarFeasibility(entries);
  assert.equal(feasibility.overdueEntries.length, 0);
  assert.equal(feasibility.completedEntries.length, 2);
});

test('calendar filters isolate domain, status, priority, entryType, and year accurately', () => {
  const now = new Date('2026-11-27T02:00:00Z');
  const tasks: WorkTask[] = [
    makeTask({
      id: 't-2026-qa',
      managementYear: 2026,
      domainId: 'domain-qa',
      priority: 'Cao',
      currentDueDate: '2026-11-28',
    }),
    makeTask({
      id: 't-2027-exam',
      managementYear: 2027,
      domainId: 'domain-exam',
      priority: 'Thấp',
      currentDueDate: '2027-02-10',
    }),
  ];

  const scoped2026 = buildCalendarDeadlineEntries(tasks, DOMAINS, 2026, now, 2);
  assert.equal(scoped2026.length, 1);
  assert.equal(scoped2026[0].task.id, 't-2026-qa');

  const allYearsHigh = buildCalendarDeadlineEntries(tasks, DOMAINS, 'ALL', now, 2, {
    priorityFilter: 'Cao',
    domainId: 'domain-qa',
  });
  assert.equal(allYearsHigh.length, 1);
  assert.equal(allYearsHigh[0].domainCode, 'MCV-01');
});

test('period grid builders and date validation work accurately across month, week, and day', () => {
  assert.equal(isValidIsoDate('2026-11-27'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate(''), false);

  const week = buildCalendarPeriodCells('week', '2026-11-27', '2026-11-27');
  assert.equal(week.cells.length, 7);
  assert.equal(week.rangeStart, '2026-11-23'); // Mon
  assert.equal(week.rangeEnd, '2026-11-29'); // Sun

  const month = buildCalendarPeriodCells('month', '2026-11-27', '2026-11-27');
  assert.equal(month.cells.length % 7, 0);
  assert.equal(month.cells[0].dateStr, '2026-10-26'); // Mon of week containing Nov 1, 2026 (Sun)

  assert.equal(shiftCalendarCursor('month', '2026-11-27', 1), '2026-12-01');
  assert.equal(shiftCalendarCursor('week', '2026-11-27', -1), '2026-11-20');
  assert.equal(shiftCalendarCursor('day', '2026-11-27', 1), '2026-11-28');

  const spanning = getActiveTasksSpanningDate(
    [
      makeTask({ id: 'span-yes', startDate: '2026-11-20', currentDueDate: '2026-11-30' }),
      makeTask({ id: 'span-no-start', startDate: '', currentDueDate: '2026-11-30' }),
    ],
    DOMAINS,
    2026,
    '2026-11-27'
  );
  assert.equal(spanning.length, 1);
  assert.equal(spanning[0].task.id, 'span-yes');
});
