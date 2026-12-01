import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { ExamReminder, WorkTask } from '../types/work';
import {
  buildExamImportCommitPlan,
  downloadExamScheduleExcelTemplate,
  ExamImportDuplicateMode,
  ExamImportFieldKey,
  ExamImportPreviewRow,
  parseExamSchedulesFromArrayBuffer,
  revalidateExamImportRows,
} from '../utils/examImport';

interface ImportResultSummary {
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  invalidCount: number;
  fileName: string;
}

interface ExamImportModalProps {
  open: boolean;
  existingReminders: ExamReminder[];
  examTasks: WorkTask[];
  onConfirmImport: (
    plan: ReturnType<typeof buildExamImportCommitPlan>,
    fileName: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    invalidCount: number;
  }>;
  onClose: () => void;
}

const DUPLICATE_MODE_OPTIONS: Array<{
  id: ExamImportDuplicateMode;
  label: string;
  desc: string;
}> = [
  {
    id: 'skip',
    label: 'Bỏ qua dữ liệu đã tồn tại',
    desc: 'Giữ nguyên các lịch đã có trong hệ thống và bỏ qua các dòng trùng lặp.',
  },
  {
    id: 'update',
    label: 'Cập nhật lịch đã tồn tại',
    desc: 'Ghi đè thông tin mới cho lịch trùng khớp (giờ kết thúc, phòng thi, cán bộ coi thi, trạng thái).',
  },
  {
    id: 'add_new',
    label: 'Giữ nguyên dữ liệu cũ và thêm lịch mới',
    desc: 'Vẫn giữ các lịch cũ và tạo thêm bản ghi lịch mới độc lập.',
  },
];

export const ExamImportModal: React.FC<ExamImportModalProps> = ({
  open,
  existingReminders,
  examTasks,
  onConfirmImport,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sheetName, setSheetName] = useState<string>('');
  const [parseError, setParseError] = useState<string>('');
  const [rows, setRows] = useState<ExamImportPreviewRow[]>([]);
  const [duplicateMode, setDuplicateMode] = useState<ExamImportDuplicateMode>('skip');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [commitError, setCommitError] = useState('');
  const [summary, setSummary] = useState<ImportResultSummary | null>(null);

  const stats = useMemo(() => {
    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;
    let conflictCount = 0;

    for (const r of rows) {
      if (r.isValid) validCount += 1;
      else invalidCount += 1;
      if (r.duplicateExistingId || r.duplicateInFileRowNumber) duplicateCount += 1;
      if (r.conflicts.length > 0) conflictCount += 1;
    }

    return {
      total: rows.length,
      validCount,
      invalidCount,
      duplicateCount,
      conflictCount,
    };
  }, [rows]);

  const commitPreviewPlan = useMemo(
    () => buildExamImportCommitPlan(rows, existingReminders, duplicateMode),
    [rows, existingReminders, duplicateMode]
  );

  if (!open) return null;

  const resetModalState = () => {
    setFileName('');
    setSheetName('');
    setParseError('');
    setRows([]);
    setDuplicateMode('skip');
    setIsSubmitting(false);
    setCommitError('');
    setSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setParseError('');
    setCommitError('');
    setSummary(null);
    setFileName(file.name);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setRows([]);
      setParseError('Vui lòng chọn tệp Excel đúng định dạng .xlsx hoặc .xls.');
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const res = parseExamSchedulesFromArrayBuffer(buf, existingReminders, examTasks);
      if (!res.ok) {
        setRows([]);
        setParseError(res.error || 'Không đọc được dữ liệu từ tệp Excel.');
        return;
      }
      setSheetName(res.sheetName || '');
      setRows(res.rows);
    } catch {
      setRows([]);
      setParseError('Không thể đọc tệp Excel đã chọn.');
    }
  };

  const handleCellChange = (
    rowKey: string,
    field:
      | 'title'
      | 'examFormat'
      | 'examDateRaw'
      | 'startTimeRaw'
      | 'endTimeRaw'
      | 'location'
      | 'proctor'
      | 'statusRaw'
      | 'notes',
    value: string
  ) => {
    setRows((prev) => {
      const updated = prev.map((r) => (r.rowKey === rowKey ? { ...r, [field]: value } : r));
      return revalidateExamImportRows(updated, existingReminders, examTasks);
    });
  };

  const handleRemoveRow = (rowKey: string) => {
    setRows((prev) => {
      const remaining = prev.filter((r) => r.rowKey !== rowKey);
      return revalidateExamImportRows(remaining, existingReminders, examTasks);
    });
  };

  const hasFieldError = (row: ExamImportPreviewRow, field: ExamImportFieldKey) =>
    row.errors.some((e) => e.field === field);

  const handleConfirm = async () => {
    if (rows.length === 0 || isSubmitting) return;
    setCommitError('');
    setIsSubmitting(true);
    try {
      const plan = buildExamImportCommitPlan(rows, existingReminders, duplicateMode);
      const res = await onConfirmImport(plan, fileName);
      if (!res.ok) {
        setCommitError(res.error || 'Không thể hoàn tất nhập dữ liệu.');
        setIsSubmitting(false);
        return;
      }
      setSummary({
        totalRows: plan.totalRows,
        createdCount: res.createdCount,
        updatedCount: res.updatedCount,
        skippedCount: res.skippedCount,
        invalidCount: res.invalidCount,
        fileName,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-import-modal-title"
        className="w-full max-w-6xl bg-white border border-[#DCD8CF] rounded-xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#EFECE6] bg-[#FAF9F6] flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#B8860B]">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>KHẢO THÍ · NHẬP EXCEL LỊCH THI, COI THI</span>
            </div>
            <h3 id="exam-import-modal-title" className="text-base font-bold text-[#3E2723]">
              Nhập danh sách lịch tổ chức thi, coi thi từ file Excel (.xlsx, .xls)
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Đóng cửa sổ nhập Excel"
            className="p-1.5 rounded-lg text-[#78716C] hover:bg-[#EFECE6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Post-Import Summary Screen */}
          {summary ? (
            <div className="space-y-4 py-2" data-testid="exam-import-summary">
              <div className="p-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-[#15803D]">
                    Hoàn tất nhập dữ liệu lịch tổ chức thi, coi thi
                  </p>
                  <p className="text-[#166534]">
                    Tệp nguồn: <strong>{summary.fileName}</strong>. Các lịch hợp lệ có trạng thái &ldquo;Sắp diễn ra&rdquo; đã được hiển thị ngay trên Lịch thi và đồng bộ nhắc trước 24 giờ lên thanh tiêu đề.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg border border-[#E2E1DC] bg-[#FAF9F6]">
                  <span className="text-[11px] text-[#64748B] block">Tổng số dòng trong file</span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#3E2723]">
                    {summary.totalRows}
                  </span>
                </div>
                <div className="p-3.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]">
                  <span className="text-[11px] text-[#15803D] block">Số lịch nhập thành công</span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#15803D]">
                    {summary.createdCount + summary.updatedCount}
                  </span>
                  <span className="text-[11px] text-[#166534] block mt-0.5">
                    ({summary.createdCount} thêm mới · {summary.updatedCount} cập nhật)
                  </span>
                </div>
                <div className="p-3.5 rounded-lg border border-[#EAD8A6] bg-[#FBF7EB]">
                  <span className="text-[11px] text-[#92400E] block">Số dòng bị bỏ qua</span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#B45309]">
                    {summary.skippedCount}
                  </span>
                </div>
                <div className="p-3.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2]">
                  <span className="text-[11px] text-[#B91C1C] block">Số dòng không hợp lệ</span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#DC2626]">
                    {summary.invalidCount}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Download Template & Upload File */}
              {rows.length === 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl border border-[#E2E1DC] bg-[#FAF9F6] flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[#3E2723]">
                        Bước 1: Tải file Excel mẫu chuẩn của hệ thống
                      </p>
                      <p className="text-xs text-[#64748B] leading-relaxed">
                        File mẫu gồm đầy đủ cột thông tin (Ngày thi, Giờ bắt đầu/kết thúc, Phòng thi, Cán bộ coi thi, Trạng thái...) kèm sheet <strong>Huong_dan_nhap</strong> chi tiết.
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => downloadExamScheduleExcelTemplate()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F1F0EC]"
                      >
                        <Download className="w-3.5 h-3.5 text-[#B8860B]" />
                        <span>Tải file Excel mẫu (.xlsx)</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-dashed border-[#B8860B]/60 bg-[#FBF7EB]/60 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[#3E2723]">
                        Bước 2: Chọn tệp Excel dữ liệu lịch thi (.xlsx, .xls)
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Hệ thống sẽ đọc, kiểm tra lỗi/trùng lịch và hiển thị bảng xem trước. Chưa ghi dữ liệu cho đến khi bạn bấm Xác nhận nhập.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        ref={fileInputRef}
                        id="exam-excel-file-input"
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Chọn file Excel từ máy</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="px-3.5 py-2.5 rounded-xl border border-[#E2E1DC] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#3E2723] min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-[#B8860B] shrink-0" />
                    <span className="font-semibold truncate max-w-[280px]">{fileName}</span>
                    {sheetName && (
                      <span className="text-[11px] text-[#64748B]">· Sheet &ldquo;{sheetName}&rdquo;</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      id="exam-excel-file-input"
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => downloadExamScheduleExcelTemplate()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F1F0EC]"
                    >
                      <Download className="w-3.5 h-3.5 text-[#B8860B]" />
                      <span>Tải file mẫu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Chọn tệp Excel khác</span>
                    </button>
                  </div>
                </div>
              )}

              {parseError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-start gap-2"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              {commitError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-start gap-2"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{commitError}</span>
                </div>
              )}

              {/* Preview Stats, Duplicate Rule, and Editable Grid */}
              {rows.length > 0 && (
                <div className="space-y-4">
                  {/* Validation Summary Counters */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-2.5 rounded-lg border border-[#E2E1DC] bg-[#FAF9F6]">
                      <span className="text-[11px] text-[#64748B] block">Tổng số dòng</span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#3E2723]">
                        {stats.total}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]">
                      <span className="text-[11px] text-[#15803D] block">Hợp lệ</span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#15803D]">
                        {stats.validCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2]">
                      <span className="text-[11px] text-[#B91C1C] block">Dòng có lỗi</span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#DC2626]">
                        {stats.invalidCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg border border-[#EAD8A6] bg-[#FBF7EB]">
                      <span className="text-[11px] text-[#92400E] block">Trùng lặp dữ liệu</span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#B45309]">
                        {stats.duplicateCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg border border-[#FED7AA] bg-[#FFF7ED]">
                      <span className="text-[11px] text-[#C2410C] block">Cảnh báo trùng lịch</span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#EA580C]">
                        {stats.conflictCount}
                      </span>
                    </div>
                  </div>

                  {/* Duplicate Handling Options */}
                  <div className="p-3.5 rounded-xl border border-[#E2E1DC] bg-[#FAF9F6] space-y-2">
                    <p className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[#B8860B]" />
                      <span>Tùy chọn xử lý khi phát hiện lịch trùng lặp với dữ liệu đã có:</span>
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {DUPLICATE_MODE_OPTIONS.map((opt) => (
                        <label
                          key={opt.id}
                          className={`p-2.5 rounded-lg border cursor-pointer transition-colors flex items-start gap-2 text-xs ${
                            duplicateMode === opt.id
                              ? 'border-[#B8860B] bg-[#FBF7EB]'
                              : 'border-[#DCD8CF] bg-white hover:bg-[#F6F5F2]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="exam-import-dup-mode"
                            value={opt.id}
                            checked={duplicateMode === opt.id}
                            onChange={() => setDuplicateMode(opt.id)}
                            className="mt-0.5 accent-[#B8860B]"
                          />
                          <div>
                            <span className="font-semibold text-[#3E2723] block">{opt.label}</span>
                            <span className="text-[11px] text-[#64748B] block mt-0.5">
                              {opt.desc}
                            </span>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {stats.invalidCount > 0 && (
                    <div className="p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#991B1B] flex items-start gap-2">
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <span>
                        Có <strong>{stats.invalidCount} dòng lỗi</strong> (được tô đỏ bên dưới). Bạn có thể chỉnh sửa trực tiếp các ô bị lỗi hoặc xóa dòng lỗi trước khi bấm Xác nhận. Nếu giữ nguyên, các dòng lỗi sẽ KHÔNG được nhập vào hệ thống.
                      </span>
                    </div>
                  )}

                  {stats.conflictCount > 0 && (
                    <div className="p-3 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] text-xs text-[#9A3412] flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#EA580C]" />
                      <span>
                        Phát hiện <strong>{stats.conflictCount} dòng trùng lịch</strong> (trùng khung giờ cùng ngày với cùng phòng thi hoặc cùng cán bộ coi thi). Vui lòng kiểm tra cột Cảnh báo / Lỗi để điều chỉnh nếu cần.
                      </span>
                    </div>
                  )}

                  {/* Editable Preview Table */}
                  <div className="border border-[#DCD8CF] rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-[380px]">
                      <table className="w-full text-left border-collapse text-xs min-w-[1490px]">
                        <thead className="bg-[#EFECE6] text-[#3E2723] sticky top-0 z-10 border-b border-[#DCD8CF]">
                          <tr>
                            <th className="px-2.5 py-2 font-semibold min-w-[52px] text-center">Dòng</th>
                            <th className="px-2.5 py-2 font-semibold min-w-[220px]">
                              Tên kỳ thi / Môn thi *
                            </th>
                            <th className="px-2.5 py-2 font-semibold min-w-[155px]">Hình thức thi</th>
                            <th className="px-2.5 py-2 font-semibold min-w-[132px]">
                              Ngày thi * (dd/mm/yyyy)
                            </th>
                            <th className="px-2.5 py-2 font-semibold min-w-[88px]">Giờ BĐ *</th>
                            <th className="px-2.5 py-2 font-semibold min-w-[88px]">Giờ KT</th>
                            <th className="px-2.5 py-2 font-semibold min-w-[175px]">
                              Phòng thi / Địa điểm
                            </th>
                            <th className="px-2.5 py-2 font-semibold min-w-[170px]">
                              Cán bộ coi thi
                            </th>
                            <th className="px-2.5 py-2 font-semibold min-w-[125px]">Trạng thái</th>
                            <th className="px-2.5 py-2 font-semibold min-w-[260px]">
                              Kiểm tra / Cảnh báo
                            </th>
                            <th className="px-2 py-2 font-semibold min-w-[48px] text-center">Xóa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE6] bg-white">
                          {rows.map((row) => {
                            const rowBg = !row.isValid
                              ? 'bg-[#FEF2F2]/60'
                              : row.conflicts.length > 0
                              ? 'bg-[#FFF7ED]/70'
                              : row.duplicateExistingId || row.duplicateInFileRowNumber
                              ? 'bg-[#FBF7EB]/60'
                              : 'bg-white';

                            return (
                              <tr key={row.rowKey} className={rowBg}>
                                <td className="px-2.5 py-2 font-mono text-center text-[11px] font-semibold text-[#64748B] align-top">
                                  #{row.rowNumber}
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.title}
                                    aria-label={`Dòng ${row.rowNumber} Tên kỳ thi`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'title', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 text-xs rounded border bg-white focus:outline-none ${
                                      hasFieldError(row, 'title')
                                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30'
                                        : 'border-[#D6D3CD] focus:border-[#B8860B]'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.examFormat}
                                    aria-label={`Dòng ${row.rowNumber} Hình thức thi`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'examFormat', e.target.value)
                                    }
                                    className="w-full px-2 py-1 text-xs rounded border border-[#D6D3CD] bg-white focus:outline-none focus:border-[#B8860B]"
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.examDateRaw}
                                    placeholder="dd/mm/yyyy"
                                    aria-label={`Dòng ${row.rowNumber} Ngày thi`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'examDateRaw', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 font-mono text-xs rounded border bg-white focus:outline-none ${
                                      hasFieldError(row, 'examDate')
                                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30'
                                        : 'border-[#D6D3CD] focus:border-[#B8860B]'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.startTimeRaw}
                                    placeholder="HH:mm"
                                    aria-label={`Dòng ${row.rowNumber} Giờ bắt đầu`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'startTimeRaw', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 font-mono text-xs rounded border bg-white focus:outline-none ${
                                      hasFieldError(row, 'startTime')
                                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30'
                                        : 'border-[#D6D3CD] focus:border-[#B8860B]'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.endTimeRaw}
                                    placeholder="HH:mm"
                                    aria-label={`Dòng ${row.rowNumber} Giờ kết thúc`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'endTimeRaw', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 font-mono text-xs rounded border bg-white focus:outline-none ${
                                      hasFieldError(row, 'endTime')
                                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30'
                                        : 'border-[#D6D3CD] focus:border-[#B8860B]'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.location}
                                    aria-label={`Dòng ${row.rowNumber} Phòng thi`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'location', e.target.value)
                                    }
                                    className="w-full px-2 py-1 text-xs rounded border border-[#D6D3CD] bg-white focus:outline-none focus:border-[#B8860B]"
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.proctor}
                                    aria-label={`Dòng ${row.rowNumber} Cán bộ coi thi`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'proctor', e.target.value)
                                    }
                                    className="w-full px-2 py-1 text-xs rounded border border-[#D6D3CD] bg-white focus:outline-none focus:border-[#B8860B]"
                                  />
                                </td>
                                <td className="px-2 py-1.5 align-top">
                                  <input
                                    type="text"
                                    value={row.statusRaw}
                                    aria-label={`Dòng ${row.rowNumber} Trạng thái`}
                                    onChange={(e) =>
                                      handleCellChange(row.rowKey, 'statusRaw', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 text-xs rounded border bg-white focus:outline-none ${
                                      hasFieldError(row, 'status')
                                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30'
                                        : 'border-[#D6D3CD] focus:border-[#B8860B]'
                                    }`}
                                  />
                                </td>
                                <td className="px-2.5 py-1.5 align-top space-y-1 text-[11px]">
                                  {row.isValid &&
                                    !row.duplicateExistingId &&
                                    !row.duplicateInFileRowNumber &&
                                    row.conflicts.length === 0 &&
                                    row.warnings.length === 0 && (
                                      <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>Hợp lệ</span>
                                      </span>
                                    )}

                                  {row.errors.map((err, eIdx) => (
                                    <div
                                      key={eIdx}
                                      className="text-[#DC2626] font-medium flex items-start gap-1"
                                    >
                                      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                      <span>
                                        <strong>[{err.label}]</strong> {err.message}
                                      </span>
                                    </div>
                                  ))}

                                  {row.duplicateExistingId && (
                                    <div className="text-[#B45309] font-medium flex items-start gap-1">
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                      <span>
                                        Trùng với lịch đã có (&ldquo;{row.duplicateExistingTitle}&rdquo;)
                                      </span>
                                    </div>
                                  )}

                                  {row.conflicts.map((cf, cIdx) => (
                                    <div
                                      key={cIdx}
                                      className="text-[#C2410C] font-medium flex items-start gap-1"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                      <span>{cf.message}</span>
                                    </div>
                                  ))}

                                  {row.warnings.map((w, wIdx) => (
                                    <div
                                      key={wIdx}
                                      className="text-[#92400E] flex items-start gap-1"
                                    >
                                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                      <span>{w}</span>
                                    </div>
                                  ))}
                                </td>
                                <td className="px-2 py-1.5 text-center align-top">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveRow(row.rowKey)}
                                    title="Xóa dòng này khỏi danh sách nhập"
                                    aria-label={`Xóa dòng #${row.rowNumber}`}
                                    className="p-1 rounded text-[#DC2626] hover:bg-red-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#EFECE6] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-3 shrink-0">
          {summary ? (
            <>
              <span className="text-xs text-[#64748B]">
                Dữ liệu đã được đồng bộ với danh sách lịch thi và nhắc lịch tự động.
              </span>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs font-semibold bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
              >
                Đóng &amp; Xem lịch thi
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-[#57534E]">
                {rows.length > 0 ? (
                  <span>
                    Dự kiến sau xác nhận:{' '}
                    <strong className="text-[#15803D]">
                      +{commitPreviewPlan.toCreate.length} thêm mới
                    </strong>
                    {commitPreviewPlan.toUpdate.length > 0 && (
                      <>
                        {' · '}
                        <strong className="text-[#B8860B]">
                          {commitPreviewPlan.toUpdate.length} cập nhật
                        </strong>
                      </>
                    )}
                    {commitPreviewPlan.skippedCount > 0 && (
                      <> · {commitPreviewPlan.skippedCount} bỏ qua trùng</>
                    )}
                    {commitPreviewPlan.invalidCount > 0 && (
                      <>
                        {' · '}
                        <strong className="text-[#DC2626]">
                          {commitPreviewPlan.invalidCount} dòng lỗi bị giữ lại không nhập
                        </strong>
                      </>
                    )}
                  </span>
                ) : (
                  <span>Chưa có dữ liệu xem trước. Vui lòng chọn tệp Excel (.xlsx, .xls).</span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                >
                  Hủy thao tác
                </button>
                <button
                  type="button"
                  disabled={
                    isSubmitting || rows.length === 0 || commitPreviewPlan.successCount === 0
                  }
                  onClick={handleConfirm}
                  className="px-4 py-2 text-xs font-semibold bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting
                    ? 'Đang nhập dữ liệu...'
                    : `Xác nhận nhập (${commitPreviewPlan.successCount} lịch hợp lệ)`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
