import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildExamImportCommitPlan,
  createExamScheduleTemplateWorkbook,
  EXAM_IMPORT_TEMPLATE_HEADERS,
  normalizeExcelDateInput,
  normalizeExcelTimeInput,
  parseExamSchedulesFromArrayBuffer,
  revalidateExamImportRows,
} from './examImport';
import { evaluateExamReminder, getActiveHeaderExamReminders } from './workRules';
import { ExamReminder, WorkTask } from '../types/work';

function makeWorkbookArrayBuffer(rows: unknown[][], sheetName = 'Lich_thi_coi_thi'): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}

const existingReminder: ExamReminder = {
  id: 'rem-existing-1',
  title: 'Coi thi Dược lý 1',
  examFormat: 'Trắc nghiệm trực tuyến',
  examDate: '2026-12-08',
  startTime: '07:30',
  endTime: '09:00',
  location: 'Phòng thi máy P201',
  proctor: 'Bùi Minh Đức, Nguyễn Thị Lan',
  notes: '',
  linkedTaskId: '',
  seen: false,
  cancelled: false,
  completed: false,
  notifiedKey: '',
  createdAt: '2026-11-01T08:00:00.000Z',
  updatedAt: '2026-11-01T08:00:00.000Z',
};

const sampleExamTask: WorkTask = {
  id: 'task-kt-1',
  code: 'KT-2026-01',
  title: 'Tổ chức thi K76',
  domainId: 'domain-exam',
  managementYear: 2026,
  description: '',
  startDate: '2026-11-01',
  initialDueDate: '2026-12-20',
  currentDueDate: '2026-12-20',
  priority: 'Cao',
  status: 'Đang thực hiện',
  manualProgress: 50,
  notesSummary: '',
  stages: [],
  extensions: [],
  workNotes: [],
  pauseHistory: [],
  attachments: [],
  createdAt: '2026-11-01T08:00:00.000Z',
  updatedAt: '2026-11-01T08:00:00.000Z',
};

test('createExamScheduleTemplateWorkbook produces valid main & guide sheets that round-trip cleanly', () => {
  const wb = createExamScheduleTemplateWorkbook();
  assert.deepEqual(wb.SheetNames, ['Lich_thi_coi_thi', 'Huong_dan_nhap']);

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  const buf = out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;

  const parsed = parseExamSchedulesFromArrayBuffer(buf, [], [sampleExamTask]);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.rows.every((r) => r.isValid), true);
  assert.equal(parsed.rows[0].linkedTaskId, 'task-kt-1');
  assert.equal(parsed.rows[0].examDateRaw, '08/12/2026');
  assert.equal(parsed.rows[1].examDate, '2026-12-09');
  assert.equal(parsed.rows[2].normalizedStatus, 'Đã hoàn thành');
});

test('normalizeExcelDateInput and normalizeExcelTimeInput support strings and Excel numeric serials accurately', () => {
  assert.equal(normalizeExcelDateInput('2026-12-05').iso, '2026-12-05');
  assert.equal(normalizeExcelDateInput('2026-12-05').displayRaw, '05/12/2026');
  assert.equal(normalizeExcelDateInput('05/12/2026').iso, '2026-12-05');
  assert.equal(normalizeExcelDateInput(46361).iso, '2026-12-05'); // 2026-12-05 Excel serial
  assert.equal(normalizeExcelDateInput('30/02/2026').valid, false);
  assert.equal(normalizeExcelDateInput('12/25/2026').valid, false);
  assert.equal(normalizeExcelDateInput('2026-13-01').valid, false);

  assert.equal(normalizeExcelTimeInput('7:30').time, '07:30');
  assert.equal(normalizeExcelTimeInput('14:45:00').time, '14:45');
  assert.equal(normalizeExcelTimeInput(0.3125).time, '07:30');
  assert.equal(normalizeExcelTimeInput('25:10').valid, false);
  assert.equal(normalizeExcelTimeInput('07:99').valid, false);
  assert.equal(normalizeExcelTimeInput(15).valid, false);
});

test('parseExamSchedulesFromArrayBuffer detects required missing fields, endTime <= startTime, bad date, duplicates, and room/proctor conflicts', () => {
  const buf = makeWorkbookArrayBuffer([
    [...EXAM_IMPORT_TEMPLATE_HEADERS],
    // Row 2: Duplicate of existingReminder (update/skip candidate)
    ['Coi thi Dược lý 1', 'Trắc nghiệm trực tuyến', '2026-12-08', '07:30', '09:30', 'Phòng thi máy P201', 'Bùi Minh Đức', 'Sắp diễn ra', 'Cập nhật ghi chú', ''],
    // Row 3: Invalid endTime <= startTime + missing title
    ['', 'Tự luận', '2026-12-08', '10:00', '09:30', 'P102', 'Nguyễn An', 'Sắp diễn ra', '', ''],
    // Row 4: Valid row with ROOM conflict (08:00-10:00 overlaps P201) + PROCTOR conflict (Bùi Minh Đức)
    ['Coi thi Hóa dược 2', 'Tự luận', '08/12/2026', '08:00', '10:00', 'Phòng thi máy P201', 'Bùi Minh Đức', 'Sắp diễn ra', '', ''],
    // Row 5: Invalid date 31/02/2026 & invalid status
    ['Thi Vấn đáp K77', 'Vấn đáp', '31/02/2026', '13:30', '15:00', 'P301', '', 'Sai trạng thái', '', ''],
    // Row 6: Valid cancelled schedule overlapping same room -> cancelled schedules must NOT conflict or trigger 24h alerts
    ['Ca thi đã hủy', 'Tự luận', '2026-12-08', '08:00', '09:30', 'Phòng thi máy P201', 'Bùi Minh Đức', 'Đã hủy', '', ''],
  ]);

  const parsed = parseExamSchedulesFromArrayBuffer(buf, [existingReminder], [sampleExamTask]);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rows.length, 5);

  const [rDup, rInvalidTime, rConflict, rBadDate, rCancelled] = parsed.rows;
  assert.equal(rDup.isValid, true);
  assert.equal(rDup.duplicateExistingId, 'rem-existing-1');

  assert.equal(rInvalidTime.isValid, false);
  assert.equal(rInvalidTime.errors.some((e) => e.field === 'title'), true);
  assert.equal(rInvalidTime.errors.some((e) => e.field === 'endTime'), true);

  assert.equal(rConflict.isValid, true);
  assert.equal(rConflict.conflicts.some((c) => c.type === 'room'), true);
  assert.equal(rConflict.conflicts.some((c) => c.type === 'proctor'), true);

  assert.equal(rBadDate.isValid, false);
  assert.equal(rBadDate.errors.some((e) => e.field === 'examDate'), true);
  assert.equal(rBadDate.errors.some((e) => e.field === 'status'), true);

  assert.equal(rCancelled.isValid, true);
  assert.equal(rCancelled.conflicts.length, 0);
  assert.equal(rCancelled.normalizedStatus, 'Đã hủy');

  // Inline edit fixes Row 3 -> becomes valid upon revalidation
  const fixedRows = revalidateExamImportRows(
    parsed.rows.map((r) =>
      r.rowKey === rInvalidTime.rowKey ? { ...r, title: 'Coi thi Bào chế 1', endTimeRaw: '11:30' } : r
    ),
    [existingReminder],
    [sampleExamTask]
  );
  assert.equal(fixedRows[1].isValid, true);
  assert.equal(fixedRows[1].endTime, '11:30');
});

test('buildExamImportCommitPlan respects skip / update / add_new and excludes cancelled reminders from 24h Header alerts', () => {
  const buf = makeWorkbookArrayBuffer([
    [...EXAM_IMPORT_TEMPLATE_HEADERS],
    ['Coi thi Dược lý 1', 'Trắc nghiệm trực tuyến', '2026-12-08', '07:30', '09:30', 'Phòng thi máy P201', 'Bùi Minh Đức', 'Sắp diễn ra', 'Đã cập nhật', ''],
    ['Lịch thi mới trong 24h', 'Thực hành', '2026-11-28', '08:00', '10:00', 'Phòng Lab 1', 'Bùi Minh Đức', 'Sắp diễn ra', '', ''],
    ['Lịch thi bị hủy trong 24h', 'Vấn đáp', '2026-11-28', '09:00', '11:00', 'Phòng P105', 'Nguyễn An', 'Đã hủy', '', ''],
    ['', 'Tự luận', '2026-12-10', '07:30', '09:00', 'P101', '', 'Sắp diễn ra', '', ''], // invalid missing title
  ]);

  const parsed = parseExamSchedulesFromArrayBuffer(buf, [existingReminder], [sampleExamTask]);
  assert.equal(parsed.ok, true);

  const skipPlan = buildExamImportCommitPlan(parsed.rows, [existingReminder], 'skip', '2026-11-27T10:00:00.000Z');
  assert.equal(skipPlan.totalRows, 4);
  assert.equal(skipPlan.toCreate.length, 2); // new + cancelled (invalid skipped)
  assert.equal(skipPlan.toUpdate.length, 0);
  assert.equal(skipPlan.skippedCount, 1);
  assert.equal(skipPlan.invalidCount, 1);

  const updatePlan = buildExamImportCommitPlan(parsed.rows, [existingReminder], 'update', '2026-11-27T10:00:00.000Z');
  assert.equal(updatePlan.toCreate.length, 2);
  assert.equal(updatePlan.toUpdate.length, 1);
  assert.equal(updatePlan.toUpdate[0].id, 'rem-existing-1');
  assert.equal(updatePlan.toUpdate[0].endTime, '09:30');
  assert.equal(updatePlan.skippedCount, 0);

  const addNewPlan = buildExamImportCommitPlan(parsed.rows, [existingReminder], 'add_new', '2026-11-27T10:00:00.000Z');
  assert.equal(addNewPlan.toCreate.length, 3);
  assert.equal(addNewPlan.toUpdate.length, 0);

  // Sync check: Header 24h alerts trigger ONLY for active upcoming imported schedule, never cancelled
  const now = new Date('2026-11-27T12:00:00+07:00');
  const activeAlerts = getActiveHeaderExamReminders(skipPlan.toCreate, now);
  assert.equal(activeAlerts.length, 1);
  assert.equal(activeAlerts[0].reminder.title, 'Lịch thi mới trong 24h');
  assert.equal(evaluateExamReminder(skipPlan.toCreate[1], now).isWithin24hWindow, false);
});
