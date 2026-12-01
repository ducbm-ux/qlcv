import * as XLSX from 'xlsx';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import {
  AppWorkspaceState,
  ExamReminder,
  InspectionReminder,
  PriorityLevel,
  TaskStatus,
  WordReportSections,
  WorkDomain,
  WorkTask,
  YearFilterValue,
} from '../types/work';
import {
  AnnualReportSummary,
  calculateTaskProgress,
  formatDisplayDate,
  getTaskManagementYear,
  getTaskSnapshotForYear,
  getVietnamCurrentYear,
  getVietnamTodayIso,
  isValidCalendarDateParts,
  isValidIsoCalendarDate,
  parseVietnameseDateInput,
} from './workRules';
import { allocateNextTaskCode, reconcileTaskCounters } from './taskCode';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports comprehensive Excel (.xlsx) workbook with Summary, Tasks Detail, and Stages/Extensions sheets.
 */
export function exportTasksToExcel(
  tasks: WorkTask[],
  domains: WorkDomain[],
  summary: AnnualReportSummary,
  year: YearFilterValue,
  filenamePrefix = 'Bao_cao_cong_viec'
) {
  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const yearHeader =
    year === 'ALL'
      ? 'TẤT CẢ CÁC NĂM'
      : year === null
      ? 'CHƯA CHỌN NĂM MẶC ĐỊNH'
      : `NĂM ${year}`;
  const fileYearSuffix =
    year === 'ALL' ? 'Tat_ca_cac_nam' : year === null ? 'Chua_chon_nam' : String(year);

  const summaryRows = [
    ['BÁO CÁO TỔNG HỢP CÔNG VIỆC CÁ NHÂN', yearHeader],
    ['Cán bộ thực hiện', 'Bùi Minh Đức'],
    ['Đơn vị', 'Phòng Đảm bảo chất lượng và Khảo thí – Trường Đại học Dược Hà Nội'],
    [],
    ['Chỉ tiêu tổng hợp', 'Giá trị'],
    ['Tổng số công việc', summary.total],
    ['Số công việc đã hoàn thành', summary.completed],
    ['Số công việc đang thực hiện', summary.inProgress],
    ['Số công việc chờ xử lý', summary.pending],
    ['Số công việc chưa thực hiện', summary.notStarted],
    ['Số công việc tạm hoãn', summary.paused],
    ['Số công việc quá hạn', summary.overdue],
    ['Hoàn thành đúng hạn ban đầu', summary.completedOnTime],
    ['Hoàn thành sau khi gia hạn', summary.completedAfterExtension],
    ['Tỷ lệ hoàn thành chung (%)', `${summary.completionRate}%`],
    ['Tổng số lần gia hạn', summary.totalExtensions],
    [],
    ['Kết quả theo mảng công việc', 'Tổng số', 'Hoàn thành', 'Đang thực hiện', 'Quá hạn', 'Tỷ lệ hoàn thành (%)'],
    ...summary.byDomain.map((d) => [
      d.domain.name,
      d.total,
      d.completed,
      d.inProgress,
      d.overdue,
      `${d.completionRate}%`,
    ]),
  ];

  const taskRows = tasks.map((t, idx) => {
    const snap = getTaskSnapshotForYear(t, year);
    const latestExt = t.extensions.length > 0 ? t.extensions[t.extensions.length - 1] : null;
    const latestNote = t.workNotes.length > 0 ? t.workNotes[t.workNotes.length - 1] : null;
    return {
      STT: idx + 1,
      'Mã công việc': t.code,
      'Năm quản lý': getTaskManagementYear(t),
      'Tên công việc': t.title,
      'Mảng công việc': domainMap.get(t.domainId) || 'Khác',
      'Nội dung công việc': t.description,
      'Ngày bắt đầu': formatDisplayDate(t.startDate),
      'Hạn ban đầu': formatDisplayDate(t.initialDueDate),
      'Hạn sau gia hạn': formatDisplayDate(t.currentDueDate),
      'Ngày hoàn thành thực tế': t.actualCompletedDate ? formatDisplayDate(t.actualCompletedDate) : '—',
      'Trạng thái': snap.effectiveStatus,
      'Ưu tiên': t.priority,
      'Tiến độ (%)': calculateTaskProgress(t),
      'Số công đoạn': t.stages.length,
      'Công đoạn hoàn thành': t.stages.filter((s) => s.status === 'Hoàn thành').length,
      'Số lần gia hạn': t.extensions.length,
      'Lý do gia hạn gần nhất': latestExt ? latestExt.reason : '',
      'Kết quả / Ghi chú': latestNote?.achievedResult || t.notesSummary || '',
    };
  });

  const stageRows: Record<string, string | number>[] = [];
  for (const t of tasks) {
    for (const s of t.stages) {
      stageRows.push({
        'Mã công việc': t.code,
        'Năm quản lý': getTaskManagementYear(t),
        'Tên công việc': t.title,
        'Thứ tự': s.order,
        'Tên công đoạn': s.title,
        'Nội dung công đoạn': s.description,
        'Bắt đầu': formatDisplayDate(s.startDate),
        'Hạn ban đầu': formatDisplayDate(s.initialDueDate),
        'Hạn hiện tại': formatDisplayDate(s.currentDueDate),
        'Ngày hoàn thành thực tế': s.actualCompletedDate ? formatDisplayDate(s.actualCompletedDate) : '—',
        'Trạng thái': s.status,
        'Ưu tiên': s.priority,
        'Ghi chú': s.notes,
      });
    }
  }

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  const wsTasks = XLSX.utils.json_to_sheet(
    taskRows.length > 0
      ? taskRows
      : [{ 'Thông báo': `Không có công việc nào trong phạm vi lọc (${yearHeader})` }]
  );
  const wsStages = XLSX.utils.json_to_sheet(
    stageRows.length > 0 ? stageRows : [{ 'Thông báo': 'Chưa có công đoạn chi tiết' }]
  );

  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tong_hop');
  XLSX.utils.book_append_sheet(wb, wsTasks, 'Chi_tiet_cong_viec');
  XLSX.utils.book_append_sheet(wb, wsStages, 'Chi_tiet_cong_doan');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${filenamePrefix}_${fileYearSuffix}.xlsx`);
}

/**
 * Downloads an Excel template for importing tasks.
 */
export function downloadExcelTemplate(domains: WorkDomain[]) {
  const sampleRows = [
    {
      'Tên công việc': 'Rà soát đề cương chi tiết học phần Dược lâm sàng',
      'Mảng công việc': domains[0]?.name || 'Đảm bảo chất lượng',
      'Năm quản lý': 2026,
      'Nội dung công việc': 'Cập nhật chuẩn đầu ra CLO theo chương trình đào tạo mới',
      'Ngày bắt đầu (dd/mm/yyyy)': '28/11/2026',
      'Hạn hoàn thành (dd/mm/yyyy)': '20/12/2026',
      'Mức độ ưu tiên (Cao/Trung bình/Thấp)': 'Cao',
      'Trạng thái': 'Chưa thực hiện',
      'Ghi chú': 'Phối hợp Bộ môn Dược lâm sàng',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Mau_nhap_cong_viec');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    'Mau_nhap_cong_viec_PWM.xlsx'
  );
}

/**
 * Parses and validates an uploaded Excel (.xlsx/.xls) file into WorkTask records.
 */
export async function importTasksFromExcel(
  file: File,
  domains: WorkDomain[],
  existingTasks: WorkTask[],
  existingCounters?: Record<string, number>
): Promise<{ imported: WorkTask[]; errors: string[]; nextCounters: Record<string, number> }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return {
      imported: [],
      errors: ['Tệp Excel không có sheet dữ liệu nào.'],
      nextCounters: reconcileTaskCounters(existingCounters, existingTasks),
    };
  }
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheetName]);
  if (rows.length === 0) {
    return {
      imported: [],
      errors: ['Sheet dữ liệu trống, không có dòng công việc nào.'],
      nextCounters: reconcileTaskCounters(existingCounters, existingTasks),
    };
  }

  const imported: WorkTask[] = [];
  const errors: string[] = [];
  const runningTasks = [...existingTasks];
  let runningCounters = reconcileTaskCounters(existingCounters, existingTasks);
  const validPriorities: PriorityLevel[] = ['Cao', 'Trung bình', 'Thấp'];
  const validStatuses: TaskStatus[] = [
    'Chưa thực hiện',
    'Đang thực hiện',
    'Chờ xử lý',
    'Hoàn thành',
    'Tạm hoãn',
  ];

  const parseExcelTaskDate = (
    val: unknown
  ): { empty: boolean; valid: boolean; iso: string; error?: string } => {
    if (val === null || val === undefined || String(val).trim() === '') {
      return { empty: true, valid: true, iso: '' };
    }
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = val.getMonth() + 1;
      const d = val.getDate();
      if (!isValidCalendarDateParts(y, m, d)) {
        return { empty: false, valid: false, iso: '', error: 'Giá trị ngày trong Excel không hợp lệ.' };
      }
      return {
        empty: false,
        valid: true,
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      };
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      const serialInt = Math.floor(val);
      if (serialInt <= 1 || serialInt >= 2958466 || serialInt === 60) {
        return { empty: false, valid: false, iso: '', error: `Giá trị ngày Excel (${val}) không hợp lệ.` };
      }
      const baseMs = serialInt < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
      const dt = new Date(baseMs + serialInt * 86_400_000);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      if (!isValidCalendarDateParts(y, m, d)) {
        return { empty: false, valid: false, iso: '', error: `Giá trị ngày Excel (${val}) không hợp lệ.` };
      }
      return {
        empty: false,
        valid: true,
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      };
    }
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      if (isValidIsoCalendarDate(str)) {
        return { empty: false, valid: true, iso: str };
      }
      return { empty: false, valid: false, iso: '', error: `Ngày "${str}" không tồn tại trong lịch.` };
    }
    const parsedVn = parseVietnameseDateInput(str);
    if (parsedVn.ok && parsedVn.iso) {
      return { empty: false, valid: true, iso: parsedVn.iso };
    }
    return {
      empty: false,
      valid: false,
      iso: '',
      error: parsedVn.error || `Ngày "${str}" không đúng định dạng dd/mm/yyyy.`,
    };
  };

  rows.forEach((row, index) => {
    const title = String(row['Tên công việc'] ?? row['title'] ?? '').trim();
    if (!title) {
      errors.push(`Dòng ${index + 2}: Thiếu "Tên công việc".`);
      return;
    }

    const domainRaw = String(row['Mảng công việc'] ?? row['domain'] ?? '').trim().toLowerCase();
    const matchedDomain =
      domains.find(
        (d) =>
          d.name.toLowerCase() === domainRaw ||
          d.code.toLowerCase() === domainRaw ||
          d.name.toLowerCase().includes(domainRaw)
      ) || domains[3] || domains[0];

    const rawStartVal =
      row['Ngày bắt đầu (dd/mm/yyyy)'] ??
      row['Ngày bắt đầu (DD/MM/YYYY)'] ??
      row['Ngày bắt đầu (YYYY-MM-DD)'] ??
      row['Ngày bắt đầu'] ??
      row['startDate'];
    const parsedStart = parseExcelTaskDate(rawStartVal);
    if (!parsedStart.valid) {
      errors.push(`Dòng ${index + 2}: Ngày bắt đầu không hợp lệ — ${parsedStart.error}`);
      return;
    }
    const startDate = parsedStart.empty ? getVietnamTodayIso() : parsedStart.iso;

    const rawDueVal =
      row['Hạn hoàn thành (dd/mm/yyyy)'] ??
      row['Hạn hoàn thành (DD/MM/YYYY)'] ??
      row['Hạn hoàn thành (YYYY-MM-DD)'] ??
      row['Hạn hoàn thành'] ??
      row['dueDate'];
    const parsedDue = parseExcelTaskDate(rawDueVal);
    if (!parsedDue.valid) {
      errors.push(`Dòng ${index + 2}: Hạn hoàn thành không hợp lệ — ${parsedDue.error}`);
      return;
    }
    const dueDate = parsedDue.empty ? startDate : parsedDue.iso;

    if (dueDate < startDate) {
      errors.push(
        `Dòng ${index + 2}: Hạn hoàn thành (${formatDisplayDate(dueDate)}) phải lớn hơn hoặc bằng ngày bắt đầu (${formatDisplayDate(startDate)}).`
      );
      return;
    }

    const prioRaw = String(
      row['Mức độ ưu tiên (Cao/Trung bình/Thấp)'] ?? row['Mức độ ưu tiên'] ?? row['Ưu tiên'] ?? ''
    ).trim();
    const priority: PriorityLevel = validPriorities.includes(prioRaw as PriorityLevel)
      ? (prioRaw as PriorityLevel)
      : 'Trung bình';

    const statusRaw = String(row['Trạng thái'] ?? '').trim();
    const status: TaskStatus = validStatuses.includes(statusRaw as TaskStatus)
      ? (statusRaw as TaskStatus)
      : 'Chưa thực hiện';

    const rawMgmtYear = Number(row['Năm quản lý'] ?? row['managementYear']);
    const startYear = Number(startDate.slice(0, 4)) || getVietnamCurrentYear();
    const managementYear =
      Number.isFinite(rawMgmtYear) && rawMgmtYear >= 1900 && rawMgmtYear <= 2199
        ? rawMgmtYear
        : startYear;
    const alloc = allocateNextTaskCode(managementYear, runningCounters, runningTasks);
    const code = alloc.code;
    runningCounters = alloc.nextCounters;
    const nowIso = new Date().toISOString();

    const newTask: WorkTask = {
      id: `task-imp-${Date.now()}-${index}`,
      code,
      title,
      domainId: matchedDomain.id,
      managementYear,
      description: String(row['Nội dung công việc'] ?? row['description'] ?? '').trim(),
      startDate,
      initialDueDate: dueDate,
      currentDueDate: dueDate,
      actualCompletedDate: status === 'Hoàn thành' ? dueDate : undefined,
      priority,
      status,
      manualProgress: status === 'Hoàn thành' ? 100 : status === 'Đang thực hiện' ? 50 : 0,
      notesSummary: String(row['Ghi chú'] ?? row['notes'] ?? '').trim(),
      stages: [],
      extensions: [],
      workNotes: [],
      pauseHistory: [],
      attachments: [],
      createdAt: new Date(`${startDate}T08:00:00+07:00`).toISOString(),
      updatedAt: nowIso,
    };

    runningTasks.push(newTask);
    imported.push(newTask);
  });

  return { imported, errors, nextCounters: runningCounters };
}

/**
 * Exports formal Vietnamese administrative Word (.docx) report with sections I..V + summary table.
 */
export async function exportWordReport(
  sections: WordReportSections,
  summary: AnnualReportSummary,
  tasks: WorkTask[],
  domains: WorkDomain[],
  year: YearFilterValue
) {
  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const yearTitle =
    year === 'ALL'
      ? 'TẤT CẢ CÁC NĂM'
      : year === null
      ? 'CHƯA CHỌN NĂM MẶC ĐỊNH'
      : `NĂM ${year}`;
  const yearSuffix =
    year === 'ALL' ? 'Tat_ca_cac_nam' : year === null ? 'Chua_chon_nam' : String(year);

  const makeParagraphsFromMultiline = (text: string) =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map(
        (line) =>
          new Paragraph({
            spacing: { after: 120, line: 276 },
            children: [new TextRun({ text: line, size: 24, font: 'Times New Roman' })],
          })
      );

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 1, color: 'CCCCCC' },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CCCCCC' },
    left: { style: BorderStyle.SINGLE, size: 1, color: 'CCCCCC' },
    right: { style: BorderStyle.SINGLE, size: 1, color: 'CCCCCC' },
  };

  const taskTableRows = [
    new TableRow({
      tableHeader: true,
      children: ['STT', 'Mã', 'Tên công việc', 'Mảng', 'Hạn hiện tại', 'Tiến độ', 'Trạng thái'].map(
        (header) =>
          new TableCell({
            borders: cellBorder,
            shading: { fill: 'F1F0EC' },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: header, bold: true, size: 20, font: 'Times New Roman' }),
                ],
              }),
            ],
          })
      ),
    }),
    ...tasks.map((t, idx) => {
      const snap = getTaskSnapshotForYear(t, year);
      const cells = [
        String(idx + 1),
        t.code,
        t.title,
        domainMap.get(t.domainId) || 'Khác',
        formatDisplayDate(t.currentDueDate),
        `${calculateTaskProgress(t)}%`,
        snap.effectiveStatus,
      ];
      return new TableRow({
        children: cells.map(
          (val) =>
            new TableCell({
              borders: cellBorder,
              children: [
                new Paragraph({
                  children: [new TextRun({ text: val, size: 20, font: 'Times New Roman' })],
                }),
              ],
            })
        ),
      });
    }),
  ];

  const docChildren: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'TRƯỜNG ĐẠI HỌC DƯỢC HÀ NỘI',
          bold: true,
          size: 24,
          font: 'Times New Roman',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: 'PHÒNG ĐẢM BẢO CHẤT LƯỢNG VÀ KHẢO THÍ',
          bold: true,
          size: 24,
          font: 'Times New Roman',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `BÁO CÁO TỔNG KẾT CÔNG VIỆC CÁ NHÂN ${yearTitle}`,
          bold: true,
          size: 30,
          font: 'Times New Roman',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 320 },
      children: [
        new TextRun({
          text: 'Cán bộ thực hiện: Bùi Minh Đức',
          italics: true,
          size: 24,
          font: 'Times New Roman',
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 160, after: 120 },
      children: [
        new TextRun({
          text: 'I. TỔNG QUAN TÌNH HÌNH THỰC HIỆN CÔNG VIỆC',
          bold: true,
          size: 26,
          font: 'Times New Roman',
        }),
      ],
    }),
    ...makeParagraphsFromMultiline(sections.overview),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 120 },
      children: [
        new TextRun({
          text: 'II. KẾT QUẢ THỰC HIỆN THEO MẢNG CÔNG VIỆC',
          bold: true,
          size: 26,
          font: 'Times New Roman',
        }),
      ],
    }),
  ];

  domains.forEach((d, idx) => {
    docChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140, after: 80 },
        children: [
          new TextRun({
            text: `${idx + 1}. ${d.name}`,
            bold: true,
            size: 24,
            font: 'Times New Roman',
          }),
        ],
      })
    );
    const domainBody =
      sections.domainResults[d.id] ||
      `Chưa có nội dung tổng hợp cho mảng ${d.name} (${
        year === 'ALL' ? 'tất cả các năm' : year === null ? 'chưa chọn năm mặc định' : `năm ${year}`
      }).`;
    docChildren.push(...makeParagraphsFromMultiline(domainBody));
  });

  docChildren.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 120 },
      children: [
        new TextRun({
          text: 'III. CÁC CÔNG VIỆC CHƯA HOÀN THÀNH VÀ NGUYÊN NHÂN',
          bold: true,
          size: 26,
          font: 'Times New Roman',
        }),
      ],
    }),
    ...makeParagraphsFromMultiline(sections.incompleteAndCauses),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 120 },
      children: [
        new TextRun({
          text: 'IV. CÁC CÔNG VIỆC CHUYỂN TIẾP SANG NĂM SAU',
          bold: true,
          size: 26,
          font: 'Times New Roman',
        }),
      ],
    }),
    ...makeParagraphsFromMultiline(sections.carryoverNextYear),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 120 },
      children: [
        new TextRun({
          text: 'V. ĐÁNH GIÁ CHUNG',
          bold: true,
          size: 26,
          font: 'Times New Roman',
        }),
      ],
    }),
    ...makeParagraphsFromMultiline(sections.generalEvaluation),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
      children: [
        new TextRun({
          text: `PHỤ LỤC: DANH MỤC ${tasks.length} CÔNG VIỆC TRONG KỲ BÁO CÁO (${summary.completionRate}% HOÀN THÀNH)`,
          bold: true,
          size: 24,
          font: 'Times New Roman',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: taskTableRows,
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `Bao_cao_tong_ket_cong_viec_${yearSuffix}_BuiMinhDuc.docx`);
}

/**
 * Exports crisp multi-page Vietnamese PDF report including charts via html2canvas-pro + jsPDF.
 */
export async function exportPdfReport(containerElement: HTMLElement, filename: string) {
  const canvas = await html2canvas(containerElement, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#FFFFFF',
    logging: false,
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + margin;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  pdf.save(filename);
}

/**
 * Generates an .ics calendar event with a 24h VALARM reminder for Google Calendar / Outlook.
 */
export function exportExamReminderIcs(reminder: ExamReminder) {
  const cleanDate = reminder.examDate.replace(/-/g, '');
  const cleanTime = `${reminder.startTime.replace(':', '')}00`;
  const startDt = `${cleanDate}T${cleanTime}`;

  let endDt = '';
  if (reminder.endTime && /^\d{2}:\d{2}$/.test(reminder.endTime)) {
    endDt = `${cleanDate}T${reminder.endTime.replace(':', '')}00`;
  } else {
    const startDateObj = new Date(`${reminder.examDate}T${reminder.startTime}:00+07:00`);
    const endDateObj = new Date(startDateObj.getTime() + 90 * 60 * 1000 + 7 * 60 * 60 * 1000);
    endDt = `${endDateObj.getUTCFullYear()}${String(endDateObj.getUTCMonth() + 1).padStart(
      2,
      '0'
    )}${String(endDateObj.getUTCDate()).padStart(2, '0')}T${String(
      endDateObj.getUTCHours()
    ).padStart(2, '0')}${String(endDateObj.getUTCMinutes()).padStart(2, '0')}00`;
  }

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const descParts = [
    reminder.proctor ? `Cán bộ coi thi: ${reminder.proctor}` : '',
    reminder.notes || 'Lịch tổ chức thi / coi thi - Phòng ĐBCL&KT',
  ].filter(Boolean);

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Personal Work Management//HUP//VI',
    'BEGIN:VEVENT',
    `UID:${reminder.id}@hup-pwm`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART:${startDt}`,
    `DTEND:${endDt}`,
    `SUMMARY:${escapeIcs(reminder.title)}`,
    `LOCATION:${escapeIcs(reminder.location || 'Trường Đại học Dược Hà Nội')}`,
    `DESCRIPTION:${escapeIcs(descParts.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:Nhắc trước 24 giờ: ${escapeIcs(reminder.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  triggerDownload(blob, `Lich_thi_${reminder.examDate}_${reminder.id}.ics`);
}

/**
 * Generates an .ics calendar event with a 24h VALARM reminder for an inspection schedule.
 */
export function exportInspectionReminderIcs(reminder: InspectionReminder) {
  const cleanDate = reminder.inspectionDate.replace(/-/g, '');
  const cleanTime = `${reminder.startTime.replace(':', '')}00`;
  const startDt = `${cleanDate}T${cleanTime}`;

  let endDt = '';
  if (reminder.endTime && /^\d{2}:\d{2}$/.test(reminder.endTime)) {
    endDt = `${cleanDate}T${reminder.endTime.replace(':', '')}00`;
  } else {
    const startDateObj = new Date(`${reminder.inspectionDate}T${reminder.startTime}:00+07:00`);
    const endDateObj = new Date(startDateObj.getTime() + 90 * 60 * 1000 + 7 * 60 * 60 * 1000);
    endDt = `${endDateObj.getUTCFullYear()}${String(endDateObj.getUTCMonth() + 1).padStart(
      2,
      '0'
    )}${String(endDateObj.getUTCDate()).padStart(2, '0')}T${String(
      endDateObj.getUTCHours()
    ).padStart(2, '0')}${String(endDateObj.getUTCMinutes()).padStart(2, '0')}00`;
  }

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const descParts = [
    reminder.content ? `Nội dung thanh tra: ${reminder.content}` : '',
    reminder.inspectedUnit ? `Đơn vị/Đối tượng: ${reminder.inspectedUnit}` : '',
    reminder.participants ? `Thành phần tham gia: ${reminder.participants}` : '',
    reminder.notes || 'Lịch thanh tra - Phòng ĐBCL&KT',
  ].filter(Boolean);

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Personal Work Management//HUP//VI',
    'BEGIN:VEVENT',
    `UID:${reminder.id}@hup-pwm`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART:${startDt}`,
    `DTEND:${endDt}`,
    `SUMMARY:${escapeIcs(`Thanh tra: ${reminder.title}`)}`,
    `LOCATION:${escapeIcs(reminder.location || 'Trường Đại học Dược Hà Nội')}`,
    `DESCRIPTION:${escapeIcs(descParts.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:Nhắc trước 24 giờ lịch thanh tra: ${escapeIcs(reminder.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  triggerDownload(blob, `Lich_thanh_tra_${reminder.inspectionDate}_${reminder.id}.ics`);
}

export function exportBackupJson(state: AppWorkspaceState) {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'QUẢN LÝ CÔNG VIỆC',
    version: 1,
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `Sao_luu_PWM_BuiMinhDuc_${getVietnamTodayIso()}.json`);
}

export function parseBackupJson(rawText: string): { ok: boolean; state?: AppWorkspaceState; error?: string } {
  try {
    const parsed = JSON.parse(rawText);
    const candidate = parsed?.data ? parsed.data : parsed;
    if (
      !candidate ||
      !Array.isArray(candidate.domains) ||
      !Array.isArray(candidate.tasks) ||
      !Array.isArray(candidate.examReminders) ||
      !Array.isArray(candidate.activityLogs) ||
      !candidate.settings
    ) {
      return {
        ok: false,
        error: 'Cấu trúc tệp sao lưu không hợp lệ hoặc thiếu dữ liệu mảng/công việc.',
      };
    }
    const normalizedTasks = (candidate.tasks as WorkTask[]).map((t) => ({
      ...t,
      managementYear: getTaskManagementYear(t),
    }));
    const existingYears: Array<{ year: number }> = Array.isArray(candidate.managedYears)
      ? candidate.managedYears
      : [];
    const seenYears = new Set(existingYears.map((y) => y.year));
    const derivedYears = [...(Array.isArray(candidate.managedYears) ? candidate.managedYears : [])];
    for (const t of normalizedTasks) {
      if (!seenYears.has(t.managementYear)) {
        seenYears.add(t.managementYear);
        derivedYears.push({
          id: `year-${t.managementYear}`,
          year: t.managementYear,
          name: `Năm ${t.managementYear}`,
          startDate: `${t.managementYear}-01-01`,
          endDate: `${t.managementYear}-12-31`,
          status: 'Đang hoạt động',
          notes: 'Khởi tạo tự động khi khôi phục dữ liệu.',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return {
      ok: true,
      state: {
        ...candidate,
        tasks: normalizedTasks,
        taskCounters: reconcileTaskCounters(candidate.taskCounters, normalizedTasks, derivedYears),
        managedYears: derivedYears,
        inspectionReminders: Array.isArray(candidate.inspectionReminders)
          ? candidate.inspectionReminders
          : [],
      } as AppWorkspaceState,
    };
  } catch {
    return { ok: false, error: 'Không thể đọc tệp JSON. Vui lòng kiểm tra định dạng tệp sao lưu.' };
  }
}
