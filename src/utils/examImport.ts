import * as XLSX from 'xlsx';
import { ExamReminder, WorkTask } from '../types/work';
import { formatDisplayDate } from './workRules';

export type ExamImportStatusLabel = 'Sắp diễn ra' | 'Đã hoàn thành' | 'Đã hủy';
export type ExamImportDuplicateMode = 'skip' | 'update' | 'add_new';

export type ExamImportFieldKey =
  | 'title'
  | 'examFormat'
  | 'examDate'
  | 'startTime'
  | 'endTime'
  | 'location'
  | 'proctor'
  | 'status'
  | 'notes'
  | 'linkedTaskCode';

export interface ExamImportFieldError {
  field: ExamImportFieldKey;
  label: string;
  message: string;
}

export interface ExamImportConflict {
  type: 'room' | 'proctor';
  source: 'existing' | 'file';
  message: string;
}

export interface ExamImportPreviewRow {
  rowKey: string;
  rowNumber: number; // 1-based row number in Excel sheet (or virtual)
  title: string;
  examFormat: string;
  examDateRaw: string; // Editable value (YYYY-MM-DD or user input)
  examDate: string; // Normalized YYYY-MM-DD if valid, else ''
  startTimeRaw: string;
  startTime: string; // Normalized HH:mm if valid, else ''
  endTimeRaw: string;
  endTime: string; // Normalized HH:mm if valid, else ''
  location: string;
  proctor: string;
  statusRaw: string;
  normalizedStatus: ExamImportStatusLabel | null;
  notes: string;
  linkedTaskCode: string;
  linkedTaskId: string;
  errors: ExamImportFieldError[];
  warnings: string[];
  conflicts: ExamImportConflict[];
  isValid: boolean;
  duplicateExistingId?: string;
  duplicateExistingTitle?: string;
  duplicateInFileRowNumber?: number;
}

export interface ExamImportCommitPlan {
  totalRows: number;
  toCreate: ExamReminder[];
  toUpdate: ExamReminder[];
  skippedCount: number;
  invalidCount: number;
  successCount: number;
}

export const EXAM_IMPORT_TEMPLATE_HEADERS = [
  'Tên kỳ thi / Môn thi *',
  'Hình thức thi',
  'Ngày thi * (dd/mm/yyyy)',
  'Giờ bắt đầu * (HH:mm)',
  'Giờ kết thúc (HH:mm)',
  'Phòng thi / Địa điểm',
  'Cán bộ coi thi',
  'Trạng thái',
  'Ghi chú',
  'Mã công việc liên kết',
] as const;

export const EXAM_IMPORT_FIELD_LABELS: Record<ExamImportFieldKey, string> = {
  title: 'Tên kỳ thi / Môn thi',
  examFormat: 'Hình thức thi',
  examDate: 'Ngày thi',
  startTime: 'Giờ bắt đầu',
  endTime: 'Giờ kết thúc',
  location: 'Phòng thi / Địa điểm',
  proctor: 'Cán bộ coi thi',
  status: 'Trạng thái',
  notes: 'Ghi chú',
  linkedTaskCode: 'Mã công việc liên kết',
};

function stripDiacriticsLower(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

function normalizeHeaderKey(header: string): string {
  return stripDiacriticsLower(header)
    .replace(/\*+/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mapHeaderToField(header: string): ExamImportFieldKey | null {
  const norm = normalizeHeaderKey(header);
  if (!norm) return null;
  if (
    norm.includes('ten ky thi') ||
    norm.includes('mon thi') ||
    norm === 'ten' ||
    norm === 'title' ||
    norm.includes('noi dung')
  ) {
    return 'title';
  }
  if (norm.includes('hinh thuc') || norm === 'format' || norm === 'examformat') {
    return 'examFormat';
  }
  if (norm.includes('ngay thi') || norm.includes('ngay to chuc') || norm === 'ngay' || norm === 'examdate') {
    return 'examDate';
  }
  if (norm.includes('gio bat dau') || norm === 'bat dau' || norm === 'starttime') {
    return 'startTime';
  }
  if (norm.includes('gio ket thuc') || norm === 'ket thuc' || norm === 'endtime') {
    return 'endTime';
  }
  if (norm.includes('phong thi') || norm.includes('dia diem') || norm === 'location' || norm === 'phong') {
    return 'location';
  }
  if (norm.includes('can bo coi thi') || norm.includes('coi thi') || norm.includes('giam thi') || norm === 'proctor') {
    return 'proctor';
  }
  if (norm.includes('trang thai') || norm === 'status') {
    return 'status';
  }
  if (norm.includes('ghi chu') || norm === 'notes' || norm === 'note') {
    return 'notes';
  }
  if (norm.includes('ma cong viec') || norm.includes('lien ket') || norm === 'linkedtaskcode') {
    return 'linkedTaskCode';
  }
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function normalizeExcelDateInput(raw: unknown): {
  iso: string;
  displayRaw: string;
  valid: boolean;
  empty: boolean;
} {
  if (raw === null || raw === undefined) {
    return { iso: '', displayRaw: '', valid: false, empty: true };
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (!isValidCalendarDate(y, m, d)) {
      return { iso: '', displayRaw: raw.toISOString(), valid: false, empty: false };
    }
    const iso = `${y}-${pad2(m)}-${pad2(d)}`;
    return { iso, displayRaw: formatDisplayDate(iso), valid: true, empty: false };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const serialInt = Math.floor(raw);
    if (serialInt <= 1 || serialInt >= 2958466 || serialInt === 60) {
      return { iso: '', displayRaw: String(raw), valid: false, empty: false };
    }
    const baseMs =
      serialInt < 60
        ? Date.UTC(1899, 11, 31)
        : Date.UTC(1899, 11, 30);
    const dt = new Date(baseMs + serialInt * 86_400_000);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    if (!isValidCalendarDate(y, m, d)) {
      return { iso: '', displayRaw: String(raw), valid: false, empty: false };
    }
    const iso = `${y}-${pad2(m)}-${pad2(d)}`;
    return { iso, displayRaw: formatDisplayDate(iso), valid: true, empty: false };
  }

  const text = String(raw).trim();
  if (!text) {
    return { iso: '', displayRaw: '', valid: false, empty: true };
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      return { iso, displayRaw: formatDisplayDate(iso), valid: true, empty: false };
    }
    return { iso: '', displayRaw: text, valid: false, empty: false };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      return { iso, displayRaw: formatDisplayDate(iso), valid: true, empty: false };
    }
    return { iso: '', displayRaw: text, valid: false, empty: false };
  }

  return { iso: '', displayRaw: text, valid: false, empty: false };
}

export function normalizeExcelTimeInput(raw: unknown): {
  time: string;
  displayRaw: string;
  valid: boolean;
  empty: boolean;
} {
  if (raw === null || raw === undefined) {
    return { time: '', displayRaw: '', valid: true, empty: true };
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const hh = raw.getHours();
    const mm = raw.getMinutes();
    const formatted = `${pad2(hh)}:${pad2(mm)}`;
    return { time: formatted, displayRaw: formatted, valid: true, empty: false };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel stores time as fraction of day [0, 1). Datetimes >= 1 with fractional component also occur.
    if (raw < 0 || (raw >= 1 && Math.abs(raw % 1) < 1e-9)) {
      return { time: '', displayRaw: String(raw), valid: false, empty: false };
    }
    const frac = raw >= 1 ? raw % 1 : raw;
    const totalMinutes = Math.round(frac * 24 * 60);
    if (totalMinutes < 0 || totalMinutes >= 24 * 60) {
      return { time: '', displayRaw: String(raw), valid: false, empty: false };
    }
    const hh = Math.floor(totalMinutes / 60);
    const mm = totalMinutes % 60;
    const formatted = `${pad2(hh)}:${pad2(mm)}`;
    return { time: formatted, displayRaw: formatted, valid: true, empty: false };
  }

  const text = String(raw).trim();
  if (!text) {
    return { time: '', displayRaw: '', valid: true, empty: true };
  }

  const match = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    return { time: '', displayRaw: text, valid: false, empty: false };
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = match[3] !== undefined ? Number(match[3]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return { time: '', displayRaw: text, valid: false, empty: false };
  }
  const formatted = `${pad2(hh)}:${pad2(mm)}`;
  return { time: formatted, displayRaw: text, valid: true, empty: false };
}

export function timeToMinutes(hhmm: string): number {
  const m = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function normalizeImportStatus(raw: string): ExamImportStatusLabel | null {
  const norm = stripDiacriticsLower(raw);
  if (
    !norm ||
    norm === 'sap dien ra' ||
    norm === 'cho thi' ||
    norm === 'cho to chuc' ||
    norm === 'dang cho' ||
    norm === 'upcoming' ||
    norm === 'active'
  ) {
    return 'Sắp diễn ra';
  }
  if (
    norm === 'da hoan thanh' ||
    norm === 'hoan thanh' ||
    norm === 'completed' ||
    norm === 'done'
  ) {
    return 'Đã hoàn thành';
  }
  if (
    norm === 'da huy' ||
    norm === 'huy' ||
    norm === 'huy lich' ||
    norm === 'cancelled' ||
    norm === 'canceled'
  ) {
    return 'Đã hủy';
  }
  return null;
}

function splitProctors(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;/|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildScheduleIdentityKey(title: string, examDate: string, startTime: string): string {
  return `${stripDiacriticsLower(title).replace(/\s+/g, ' ')}|${examDate}|${startTime}`;
}

function getTimeIntervalMinutes(startTime: string, endTime?: string): [number, number] | null {
  const startMin = timeToMinutes(startTime);
  if (startMin < 0) return null;
  if (endTime) {
    const endMin = timeToMinutes(endTime);
    if (endMin > startMin) return [startMin, endMin];
  }
  // Fallback standard exam duration (90 minutes) when endTime is omitted
  return [startMin, startMin + 90];
}

function intervalsOverlap(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

export function revalidateExamImportRows(
  rows: ExamImportPreviewRow[],
  existingReminders: ExamReminder[],
  examTasks: WorkTask[]
): ExamImportPreviewRow[] {
  const taskByCode = new Map(
    examTasks.map((t) => [t.code.trim().toLowerCase(), t])
  );
  const existingByIdentity = new Map<string, ExamReminder>();
  for (const rem of existingReminders) {
    const key = buildScheduleIdentityKey(rem.title, rem.examDate, rem.startTime);
    if (!existingByIdentity.has(key)) {
      existingByIdentity.set(key, rem);
    }
  }

  // Pass 1: per-row syntax & required validation + identity prep
  const pass1: ExamImportPreviewRow[] = rows.map((row) => {
    const errors: ExamImportFieldError[] = [];
    const warnings: string[] = [];

    const title = row.title.trim();
    if (!title) {
      errors.push({
        field: 'title',
        label: EXAM_IMPORT_FIELD_LABELS.title,
        message: 'Tên kỳ thi / môn thi không được để trống.',
      });
    } else if (title.length > 240) {
      errors.push({
        field: 'title',
        label: EXAM_IMPORT_FIELD_LABELS.title,
        message: 'Tên kỳ thi vượt quá 240 ký tự.',
      });
    }

    const dateRes = normalizeExcelDateInput(row.examDateRaw);
    if (dateRes.empty) {
      errors.push({
        field: 'examDate',
        label: EXAM_IMPORT_FIELD_LABELS.examDate,
        message: 'Ngày thi không được để trống.',
      });
    } else if (!dateRes.valid) {
      errors.push({
        field: 'examDate',
        label: EXAM_IMPORT_FIELD_LABELS.examDate,
        message: `Ngày thi "${row.examDateRaw}" không hợp lệ (nhập theo định dạng dd/mm/yyyy, ví dụ 08/12/2026).`,
      });
    }

    const startRes = normalizeExcelTimeInput(row.startTimeRaw);
    if (startRes.empty) {
      errors.push({
        field: 'startTime',
        label: EXAM_IMPORT_FIELD_LABELS.startTime,
        message: 'Giờ bắt đầu không được để trống.',
      });
    } else if (!startRes.valid) {
      errors.push({
        field: 'startTime',
        label: EXAM_IMPORT_FIELD_LABELS.startTime,
        message: `Giờ bắt đầu "${row.startTimeRaw}" không hợp lệ (định dạng HH:mm, 00:00–23:59).`,
      });
    }

    const endRes = normalizeExcelTimeInput(row.endTimeRaw);
    if (!endRes.empty && !endRes.valid) {
      errors.push({
        field: 'endTime',
        label: EXAM_IMPORT_FIELD_LABELS.endTime,
        message: `Giờ kết thúc "${row.endTimeRaw}" không hợp lệ (định dạng HH:mm, 00:00–23:59).`,
      });
    } else if (
      !endRes.empty &&
      endRes.valid &&
      !startRes.empty &&
      startRes.valid &&
      timeToMinutes(endRes.time) <= timeToMinutes(startRes.time)
    ) {
      errors.push({
        field: 'endTime',
        label: EXAM_IMPORT_FIELD_LABELS.endTime,
        message: `Giờ kết thúc (${endRes.time}) phải sau giờ bắt đầu (${startRes.time}).`,
      });
    }

    const normalizedStatus = normalizeImportStatus(row.statusRaw);
    if (!normalizedStatus) {
      errors.push({
        field: 'status',
        label: EXAM_IMPORT_FIELD_LABELS.status,
        message: `Trạng thái "${row.statusRaw}" không hợp lệ (nhận: Sắp diễn ra, Đã hoàn thành, Đã hủy).`,
      });
    }

    let linkedTaskId = '';
    const trimmedCode = row.linkedTaskCode.trim();
    if (trimmedCode) {
      const matched = taskByCode.get(trimmedCode.toLowerCase());
      if (matched) {
        linkedTaskId = matched.id;
      } else {
        warnings.push(`Không tìm thấy công việc Khảo thí có mã "${trimmedCode}" (vẫn có thể nhập không liên kết).`);
      }
    }

    let duplicateExistingId: string | undefined;
    let duplicateExistingTitle: string | undefined;
    if (title && dateRes.valid && startRes.valid) {
      const idKey = buildScheduleIdentityKey(title, dateRes.iso, startRes.time);
      const matchedExisting = existingByIdentity.get(idKey);
      if (matchedExisting) {
        duplicateExistingId = matchedExisting.id;
        duplicateExistingTitle = matchedExisting.title;
      }
    }

    return {
      ...row,
      examDate: dateRes.valid ? dateRes.iso : '',
      startTime: !startRes.empty && startRes.valid ? startRes.time : '',
      endTime: !endRes.empty && endRes.valid ? endRes.time : '',
      normalizedStatus,
      linkedTaskId,
      errors,
      warnings,
      conflicts: [],
      isValid: errors.length === 0,
      duplicateExistingId,
      duplicateExistingTitle,
      duplicateInFileRowNumber: undefined,
    };
  });

  // Pass 2: Intra-file duplicates + Schedule Conflicts (existing + intra-file)
  const seenInFile = new Map<string, number>();

  return pass1.map((row, idx) => {
    const conflicts: ExamImportConflict[] = [];
    const warnings = [...row.warnings];
    let duplicateInFileRowNumber: number | undefined;

    if (row.title.trim() && row.examDate && row.startTime) {
      const idKey = buildScheduleIdentityKey(row.title, row.examDate, row.startTime);
      const firstRowNum = seenInFile.get(idKey);
      if (firstRowNum !== undefined) {
        duplicateInFileRowNumber = firstRowNum;
        warnings.push(`Trùng lặp với dòng #${firstRowNum} trong cùng tệp Excel.`);
      } else {
        seenInFile.set(idKey, row.rowNumber);
      }
    }

    // Active schedule conflict checks (only when schedule is valid & not cancelled)
    if (row.isValid && row.normalizedStatus !== 'Đã hủy') {
      const rowInterval = getTimeIntervalMinutes(row.startTime, row.endTime);
      const rowLocNorm = stripDiacriticsLower(row.location).replace(/\s+/g, ' ');
      const rowProctors = splitProctors(row.proctor).map((p) => ({
        raw: p,
        norm: stripDiacriticsLower(p).replace(/\s+/g, ' '),
      }));

      if (rowInterval && (rowLocNorm || rowProctors.length > 0)) {
        // Against existing schedules
        for (const ex of existingReminders) {
          if (ex.cancelled) continue;
          if (ex.id === row.duplicateExistingId) continue;
          if (ex.examDate !== row.examDate) continue;

          const exInterval = getTimeIntervalMinutes(ex.startTime, ex.endTime);
          if (!exInterval || !intervalsOverlap(rowInterval, exInterval)) continue;

          const exTimeRange = ex.endTime ? `${ex.startTime}–${ex.endTime}` : ex.startTime;
          const exLocNorm = stripDiacriticsLower(ex.location || '').replace(/\s+/g, ' ');

          if (rowLocNorm && exLocNorm && rowLocNorm === exLocNorm) {
            conflicts.push({
              type: 'room',
              source: 'existing',
              message: `Trùng phòng thi "${row.location.trim()}" với lịch đã có "${ex.title}" (${exTimeRange} ngày ${formatDisplayDate(ex.examDate)}).`,
            });
          }

          if (rowProctors.length > 0 && ex.proctor) {
            const exProctorsNorm = new Set(
              splitProctors(ex.proctor).map((p) => stripDiacriticsLower(p).replace(/\s+/g, ' '))
            );
            const shared = rowProctors.filter((p) => exProctorsNorm.has(p.norm));
            if (shared.length > 0) {
              conflicts.push({
                type: 'proctor',
                source: 'existing',
                message: `Trùng cán bộ coi thi (${shared.map((s) => s.raw).join(', ')}) với lịch đã có "${ex.title}" (${exTimeRange}).`,
              });
            }
          }
        }

        // Against other rows in same Excel file
        for (let j = 0; j < pass1.length; j += 1) {
          if (j === idx) continue;
          const other = pass1[j];
          if (!other.isValid || other.normalizedStatus === 'Đã hủy') continue;
          if (other.examDate !== row.examDate) continue;

          // Ignore exact intra-file duplicate pair since duplicate warning handles it
          if (
            buildScheduleIdentityKey(other.title, other.examDate, other.startTime) ===
            buildScheduleIdentityKey(row.title, row.examDate, row.startTime)
          ) {
            continue;
          }

          const otherInterval = getTimeIntervalMinutes(other.startTime, other.endTime);
          if (!otherInterval || !intervalsOverlap(rowInterval, otherInterval)) continue;

          const otherTimeRange = other.endTime ? `${other.startTime}–${other.endTime}` : other.startTime;
          const otherLocNorm = stripDiacriticsLower(other.location).replace(/\s+/g, ' ');

          if (rowLocNorm && otherLocNorm && rowLocNorm === otherLocNorm) {
            conflicts.push({
              type: 'room',
              source: 'file',
              message: `Trùng phòng thi "${row.location.trim()}" với dòng #${other.rowNumber} ("${other.title.trim()}" · ${otherTimeRange}).`,
            });
          }

          if (rowProctors.length > 0 && other.proctor.trim()) {
            const otherProctorsNorm = new Set(
              splitProctors(other.proctor).map((p) => stripDiacriticsLower(p).replace(/\s+/g, ' '))
            );
            const shared = rowProctors.filter((p) => otherProctorsNorm.has(p.norm));
            if (shared.length > 0) {
              conflicts.push({
                type: 'proctor',
                source: 'file',
                message: `Trùng cán bộ coi thi (${shared.map((s) => s.raw).join(', ')}) với dòng #${other.rowNumber} (${otherTimeRange}).`,
              });
            }
          }
        }
      }
    }

    return {
      ...row,
      warnings,
      conflicts,
      duplicateInFileRowNumber,
    };
  });
}

export function createExamScheduleTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const sampleRows = [
    [
      'Coi thi học phần Dược lý lâm sàng K76',
      'Trắc nghiệm trực tuyến',
      '08/12/2026',
      '07:30',
      '09:00',
      'Phòng thi máy P201 – Nhà C',
      'Bùi Minh Đức, Nguyễn Thị Lan',
      'Sắp diễn ra',
      'Kiểm tra danh sách thí sinh trước 30 phút.',
      'KT-2026-01',
    ],
    [
      'Tổ chức thi vấn đáp Thực hành Dược khoa',
      'Vấn đáp',
      '09/12/2026',
      '13:30',
      '16:30',
      'Giảng đường B2 – Nhà A',
      'Bùi Minh Đức',
      'Sắp diễn ra',
      'Chuẩn bị phiếu chấm điểm hội đồng.',
      '',
    ],
    [
      'Chấm phúc khảo học phần Hóa dược 1',
      'Tự luận',
      '20/11/2026',
      '08:00',
      '11:00',
      'Phòng Khảo thí P102',
      'Trần Văn Hùng',
      'Đã hoàn thành',
      'Đã bàn giao biên bản điểm về phòng Đào tạo.',
      '',
    ],
  ];

  const mainSheetData = [
    [...EXAM_IMPORT_TEMPLATE_HEADERS],
    ...sampleRows,
  ];
  const wsMain = XLSX.utils.aoa_to_sheet(mainSheetData);
  wsMain['!cols'] = [
    { wch: 38 },
    { wch: 24 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 28 },
    { wch: 28 },
    { wch: 16 },
    { wch: 36 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'Lich_thi_coi_thi');

  const guideData = [
    ['Cột dữ liệu', 'Bắt buộc', 'Định dạng & Quy tắc nhập', 'Ví dụ chuẩn'],
    ['Tên kỳ thi / Môn thi *', 'Bắt buộc', 'Chuỗi văn bản (tối đa 240 ký tự). Không được để trống.', 'Coi thi học phần Dược lý 1'],
    ['Hình thức thi', 'Không', 'Gợi ý: Trắc nghiệm trực tuyến, Tự luận, Vấn đáp, Thực hành, Kết hợp.', 'Trắc nghiệm trực tuyến'],
    ['Ngày thi *', 'Bắt buộc', 'Định dạng dd/mm/yyyy (Ngày/Tháng/Năm) hoặc ô kiểu Date trong Excel. Phải là ngày hợp lệ theo lịch.', '08/12/2026'],
    ['Giờ bắt đầu *', 'Bắt buộc', 'Định dạng 24 giờ HH:mm (từ 00:00 đến 23:59).', '07:30'],
    ['Giờ kết thúc', 'Không', 'Định dạng 24 giờ HH:mm. Nếu nhập thì bắt buộc phải lớn hơn Giờ bắt đầu.', '09:00'],
    ['Phòng thi / Địa điểm', 'Không', 'Tên phòng thi / địa điểm. Hệ thống kiểm tra trùng phòng khi trùng khung giờ cùng ngày.', 'Phòng thi máy P201 – Nhà C'],
    ['Cán bộ coi thi', 'Không', 'Tên một hoặc nhiều cán bộ (ngăn cách bằng dấu phẩy ","). Hệ thống kiểm tra trùng lịch coi thi.', 'Bùi Minh Đức, Nguyễn Thị Lan'],
    ['Trạng thái', 'Không', 'Chỉ nhận: Sắp diễn ra (mặc định nếu để trống), Đã hoàn thành, Đã hủy. Lịch Đã hủy không tạo nhắc 24h.', 'Sắp diễn ra'],
    ['Ghi chú', 'Không', 'Ghi chú tổ chức thi, coi thi (tối đa 2000 ký tự).', 'Chuẩn bị túi đề và danh sách phòng thi'],
    ['Mã công việc liên kết', 'Không', 'Mã công việc thuộc mảng Khảo thí trong hệ thống (nếu muốn liên kết tự động).', 'CV-2026-004'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideData);
  wsGuide['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 62 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong_dan_nhap');

  return wb;
}

export function downloadExamScheduleExcelTemplate() {
  const wb = createExamScheduleTemplateWorkbook();
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Mau_nhap_lich_thi_coi_thi_HUP.xlsx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseExamSchedulesFromArrayBuffer(
  buffer: ArrayBuffer,
  existingReminders: ExamReminder[],
  examTasks: WorkTask[]
): { ok: boolean; rows: ExamImportPreviewRow[]; sheetName?: string; error?: string } {
  try {
    const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
    if (!wb.SheetNames || wb.SheetNames.length === 0) {
      return { ok: false, rows: [], error: 'Tệp Excel không chứa trang tính (sheet) nào.' };
    }

    const preferredSheet =
      wb.SheetNames.find((s) => stripDiacriticsLower(s) === 'lich_thi_coi_thi') ||
      wb.SheetNames.find((s) => !stripDiacriticsLower(s).includes('huong_dan')) ||
      wb.SheetNames[0];

    const sheet = wb.Sheets[preferredSheet];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    if (!matrix || matrix.length === 0) {
      return { ok: false, rows: [], error: `Trang tính "${preferredSheet}" không có dữ liệu.` };
    }

    // Locate header row (first non-empty row with recognizable columns)
    let headerRowIdx = -1;
    const colFieldMap = new Map<number, ExamImportFieldKey>();

    for (let r = 0; r < Math.min(matrix.length, 10); r += 1) {
      const rowCells = matrix[r] || [];
      const tempMap = new Map<number, ExamImportFieldKey>();
      rowCells.forEach((cell, colIdx) => {
        const mapped = mapHeaderToField(String(cell ?? ''));
        if (mapped && !Array.from(tempMap.values()).includes(mapped)) {
          tempMap.set(colIdx, mapped);
        }
      });
      if (tempMap.has(0) || tempMap.size >= 2) {
        headerRowIdx = r;
        tempMap.forEach((v, k) => colFieldMap.set(k, v));
        break;
      }
    }

    if (headerRowIdx === -1 || colFieldMap.size === 0) {
      return {
        ok: false,
        rows: [],
        error:
          'Không nhận diện được hàng tiêu đề hợp lệ. Vui lòng sử dụng file Excel mẫu ("Lich_thi_coi_thi") để nhập dữ liệu.',
      };
    }

    const rawRows: ExamImportPreviewRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
      const cells = matrix[r] || [];
      const getFieldRaw = (field: ExamImportFieldKey): unknown => {
        for (const [colIdx, mappedField] of colFieldMap.entries()) {
          if (mappedField === field) return cells[colIdx];
        }
        return '';
      };

      const titleVal = String(getFieldRaw('title') ?? '').trim();
      const examFormatVal = String(getFieldRaw('examFormat') ?? '').trim();
      const rawDateCell = getFieldRaw('examDate');
      const rawStartCell = getFieldRaw('startTime');
      const rawEndCell = getFieldRaw('endTime');
      const locationVal = String(getFieldRaw('location') ?? '').trim();
      const proctorVal = String(getFieldRaw('proctor') ?? '').trim();
      const statusVal = String(getFieldRaw('status') ?? '').trim();
      const notesVal = String(getFieldRaw('notes') ?? '').trim();
      const linkedTaskCodeVal = String(getFieldRaw('linkedTaskCode') ?? '').trim();

      const hasAnyValue = [
        titleVal,
        examFormatVal,
        String(rawDateCell ?? '').trim(),
        String(rawStartCell ?? '').trim(),
        String(rawEndCell ?? '').trim(),
        locationVal,
        proctorVal,
        statusVal,
        notesVal,
        linkedTaskCodeVal,
      ].some(Boolean);

      if (!hasAnyValue) continue;

      const dateNorm = normalizeExcelDateInput(rawDateCell);
      const startNorm = normalizeExcelTimeInput(rawStartCell);
      const endNorm = normalizeExcelTimeInput(rawEndCell);

      rawRows.push({
        rowKey: `import-row-${r + 1}-${Math.random().toString(36).slice(2, 6)}`,
        rowNumber: r + 1,
        title: titleVal,
        examFormat: examFormatVal || 'Trắc nghiệm trực tuyến',
        examDateRaw: dateNorm.displayRaw,
        examDate: dateNorm.valid ? dateNorm.iso : '',
        startTimeRaw: startNorm.valid && !startNorm.empty ? startNorm.time : startNorm.displayRaw,
        startTime: startNorm.valid && !startNorm.empty ? startNorm.time : '',
        endTimeRaw: endNorm.valid && !endNorm.empty ? endNorm.time : endNorm.displayRaw,
        endTime: endNorm.valid && !endNorm.empty ? endNorm.time : '',
        location: locationVal,
        proctor: proctorVal,
        statusRaw: statusVal || 'Sắp diễn ra',
        normalizedStatus: normalizeImportStatus(statusVal || 'Sắp diễn ra'),
        notes: notesVal,
        linkedTaskCode: linkedTaskCodeVal,
        linkedTaskId: '',
        errors: [],
        warnings: [],
        conflicts: [],
        isValid: false,
      });
    }

    if (rawRows.length === 0) {
      return {
        ok: false,
        rows: [],
        error: `Không có dòng dữ liệu lịch thi nào bên dưới tiêu đề trong trang "${preferredSheet}".`,
      };
    }

    const validated = revalidateExamImportRows(rawRows, existingReminders, examTasks);
    return { ok: true, rows: validated, sheetName: preferredSheet };
  } catch {
    return {
      ok: false,
      rows: [],
      error: 'Không thể đọc tệp Excel. Vui lòng kiểm tra tệp đúng định dạng .xlsx hoặc .xls và không bị đặt mật khẩu.',
    };
  }
}

export function buildExamImportCommitPlan(
  rows: ExamImportPreviewRow[],
  existingReminders: ExamReminder[],
  duplicateMode: ExamImportDuplicateMode,
  nowIso: string = new Date().toISOString()
): ExamImportCommitPlan {
  const existingMap = new Map(existingReminders.map((r) => [r.id, r]));
  const toCreate: ExamReminder[] = [];
  const toUpdate: ExamReminder[] = [];
  const updatedIds = new Set<string>();
  const batchSeenIdentities = new Set<string>();

  let skippedCount = 0;
  let invalidCount = 0;

  rows.forEach((row, index) => {
    if (!row.isValid || !row.normalizedStatus) {
      invalidCount += 1;
      return;
    }

    const isCancelled = row.normalizedStatus === 'Đã hủy';
    const isCompleted = row.normalizedStatus === 'Đã hoàn thành';
    const idKey = buildScheduleIdentityKey(row.title, row.examDate, row.startTime);

    const existingMatch = row.duplicateExistingId ? existingMap.get(row.duplicateExistingId) : undefined;
    const isDuplicate = Boolean(existingMatch) || batchSeenIdentities.has(idKey);

    if (isDuplicate && duplicateMode === 'skip') {
      skippedCount += 1;
      return;
    }

    if (existingMatch && duplicateMode === 'update' && !updatedIds.has(existingMatch.id)) {
      updatedIds.add(existingMatch.id);
      const scheduleChanged =
        existingMatch.examDate !== row.examDate ||
        existingMatch.startTime !== row.startTime ||
        (existingMatch.cancelled && !isCancelled);

      toUpdate.push({
        ...existingMatch,
        title: row.title.trim(),
        examFormat: row.examFormat.trim(),
        examDate: row.examDate,
        startTime: row.startTime,
        endTime: row.endTime || '',
        location: row.location.trim(),
        proctor: row.proctor.trim(),
        notes: row.notes.trim(),
        linkedTaskId: row.linkedTaskId || '',
        cancelled: isCancelled,
        completed: isCompleted,
        completedAt: isCompleted ? existingMatch.completedAt || nowIso : '',
        seen: scheduleChanged ? false : existingMatch.seen,
        notifiedKey: scheduleChanged ? '' : existingMatch.notifiedKey,
        updatedAt: nowIso,
      });
      batchSeenIdentities.add(idKey);
      return;
    }

    if (isDuplicate && duplicateMode === 'update') {
      // Another row in the same file already updated this DB record; treat subsequent identical row as skipped
      skippedCount += 1;
      return;
    }

    batchSeenIdentities.add(idKey);
    toCreate.push({
      id: `rem-imp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      title: row.title.trim(),
      examFormat: row.examFormat.trim(),
      examDate: row.examDate,
      startTime: row.startTime,
      endTime: row.endTime || '',
      location: row.location.trim(),
      proctor: row.proctor.trim(),
      notes: row.notes.trim(),
      linkedTaskId: row.linkedTaskId || '',
      seen: false,
      cancelled: isCancelled,
      completed: isCompleted,
      completedAt: isCompleted ? nowIso : '',
      notifiedKey: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  return {
    totalRows: rows.length,
    toCreate,
    toUpdate,
    skippedCount,
    invalidCount,
    successCount: toCreate.length + toUpdate.length,
  };
}
