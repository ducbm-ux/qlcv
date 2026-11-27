import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, FileText, Lock, Printer, RefreshCw } from 'lucide-react';
import { useWork } from '../context/WorkContext';
import {
  AnnualReportDateMode,
  AnnualReportFilters,
  WordReportSections,
  YearFilterValue,
} from '../types/work';
import {
  buildDefaultAdministrativeReportSections,
  calculateTaskProgress,
  computeAnnualReportSummary,
  filterTasksForAnnualReport,
  formatDisplayDate,
  formatIsoDateLocal,
  getPeriodDateRange,
  getTaskSnapshotForYear,
  isYearLocked,
  ReportPeriodType,
  sortManagedYearsNewestFirst,
} from '../utils/workRules';
import {
  exportPdfReport,
  exportTasksToExcel,
  exportWordReport,
} from '../utils/exporters';
import { ProgressBar } from './StatusBadge';

export const ReportsView: React.FC = () => {
  const { state, selectedYear, setSelectedYear, openTaskDetail, pushToast } = useWork();
  const todayStr = formatIsoDateLocal(new Date());
  const pdfCaptureRef = useRef<HTMLDivElement>(null);

  const [filters, setFilters] = useState<AnnualReportFilters>({
    year: selectedYear,
    dateMode: 'managementYear',
    domainId: 'ALL',
    status: 'ALL',
    priority: 'ALL',
    completionFilter: 'ALL',
    fromDate: '',
    toDate: '',
  });

  const [periodType, setPeriodType] = useState<ReportPeriodType>('year');
  const [periodValue, setPeriodValue] = useState<number>(1);

  useEffect(() => {
    setFilters((prev) => ({ ...prev, year: selectedYear }));
  }, [selectedYear]);

  const applyReportPeriod = (
    nextYear: YearFilterValue,
    nextType: ReportPeriodType,
    nextValue: number
  ) => {
    setPeriodType(nextType);
    setPeriodValue(nextValue);
    if (nextType === 'year' || nextYear === 'ALL' || nextYear === null) {
      setFilters((p) => ({ ...p, year: nextYear, fromDate: '', toDate: '' }));
      return;
    }
    const range = getPeriodDateRange(nextYear, nextType, nextValue);
    setFilters((p) => ({
      ...p,
      year: nextYear,
      fromDate: range.fromDate,
      toDate: range.toDate,
    }));
  };

  const sortedManagedYears = useMemo(
    () => sortManagedYearsNewestFirst(state.managedYears),
    [state.managedYears]
  );

  const reportYearLocked =
    typeof filters.year === 'number' && isYearLocked(filters.year, state.managedYears);
  const periodSuffixUpper =
    typeof filters.year === 'number' && periodType !== 'year'
      ? ` (${getPeriodDateRange(filters.year, periodType, periodValue).label.toUpperCase()})`
      : '';
  const yearHeadingUpper =
    (filters.year === 'ALL'
      ? 'TẤT CẢ CÁC NĂM'
      : filters.year === null
      ? 'CHƯA CHỌN NĂM MẶC ĐỊNH'
      : `NĂM ${filters.year}`) + periodSuffixUpper;
  const yearLabelLower =
    filters.year === 'ALL'
      ? 'tất cả các năm'
      : filters.year === null
      ? 'năm chưa thiết lập'
      : `năm ${filters.year}`;
  const yearFileSlug =
    filters.year === 'ALL'
      ? 'Tat_ca_cac_nam'
      : filters.year === null
      ? 'Chua_chon_nam'
      : String(filters.year);

  const filteredTasks = useMemo(
    () => filterTasksForAnnualReport(state.tasks, filters),
    [state.tasks, filters]
  );

  const summary = useMemo(
    () => computeAnnualReportSummary(filteredTasks, state.domains, filters.year, todayStr),
    [filteredTasks, state.domains, filters.year, todayStr]
  );

  const generatedSections = useMemo(
    () =>
      buildDefaultAdministrativeReportSections(
        filteredTasks,
        state.domains,
        summary,
        filters.year
      ),
    [filteredTasks, state.domains, summary, filters.year]
  );

  const [editableSections, setEditableSections] = useState<WordReportSections>(generatedSections);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);

  // Sync editable sections when filters change
  useEffect(() => {
    setEditableSections(generatedSections);
  }, [generatedSections]);

  const domainMap = useMemo(
    () => new Map(state.domains.map((d) => [d.id, d.name])),
    [state.domains]
  );

  const handleExportPdf = async () => {
    if (!pdfCaptureRef.current) return;
    setExportingPdf(true);
    try {
      await exportPdfReport(
        pdfCaptureRef.current,
        `Bao_cao_tong_hop_cong_viec_${yearFileSlug}_BuiMinhDuc.pdf`
      );
      pushToast('success', `Đã xuất báo cáo PDF ${yearLabelLower}.`);
    } catch (err) {
      pushToast('error', `Lỗi xuất PDF: ${err instanceof Error ? err.message : 'Không xác định'}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportWord = async () => {
    setExportingWord(true);
    try {
      await exportWordReport(
        editableSections,
        summary,
        filteredTasks,
        state.domains,
        filters.year
      );
      pushToast('success', `Đã xuất báo cáo Word (.docx) ${yearLabelLower}.`);
    } catch (err) {
      pushToast('error', `Lỗi xuất Word: ${err instanceof Error ? err.message : 'Không xác định'}`);
    } finally {
      setExportingWord(false);
    }
  };

  const handleExportExcel = () => {
    exportTasksToExcel(filteredTasks, state.domains, summary, filters.year);
    pushToast('success', `Đã xuất bảng tổng hợp Excel (.xlsx) ${yearLabelLower}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-[#3E2723]">
                BÁO CÁO CÔNG VIỆC &amp; THỐNG KÊ TỔNG KẾT {yearHeadingUpper}
              </h2>
              {reportYearLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155]">
                  <Lock className="w-3 h-3" />
                  <span>Đã khóa — Chế độ chỉ xem &amp; xuất báo cáo</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Số liệu tổng hợp 100% từ dữ liệu thực tế; hỗ trợ chỉnh sửa văn bản hành chính trước khi xuất Excel, PDF hoặc Word.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#15803D] text-[#15803D] bg-[#F0FDF4] rounded-lg hover:bg-[#DCFCE7] whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#5C4033] text-[#5C4033] bg-white rounded-lg hover:bg-[#F6F5F2] disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{exportingPdf ? 'Đang tạo PDF...' : 'Xuất PDF (.pdf)'}</span>
            </button>
            <button
              type="button"
              disabled={exportingWord}
              onClick={handleExportWord}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingWord ? 'Đang tạo Word...' : 'Xuất Word (.docx)'}</span>
            </button>
          </div>
        </div>

        {/* Bộ lọc báo cáo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[#F1F0EC]">
          <div>
            <label htmlFor="rep-year" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Năm báo cáo
            </label>
            <select
              id="rep-year"
              value={
                filters.year === 'ALL'
                  ? 'ALL'
                  : filters.year === null
                  ? ''
                  : String(filters.year)
              }
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) return;
                const nextYear: YearFilterValue = raw === 'ALL' ? 'ALL' : Number(raw);
                setSelectedYear(nextYear);
                applyReportPeriod(nextYear, periodType, periodValue);
              }}
              className={`w-full px-2.5 py-1.5 text-xs border rounded-lg font-mono ${
                filters.year === null
                  ? 'bg-[#FFFBEB] border-[#D97706] text-[#92400E]'
                  : 'bg-white border-[#DCD8CF]'
              }`}
            >
              {filters.year === null && (
                <option value="" disabled>
                  -- Chưa chọn năm mặc định --
                </option>
              )}
              <option value="ALL">Tất cả các năm</option>
              {sortedManagedYears.map((y) => (
                <option key={y.id} value={String(y.year)}>
                  {y.name}
                  {y.year === state.settings.defaultYear ? ' (Mặc định)' : ''}
                  {y.status === 'Đã khóa' ? ' (Đã khóa)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-period" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Kỳ báo cáo (Tháng / Quý / Năm)
            </label>
            <div className="flex items-center gap-1.5">
              <select
                id="rep-period"
                disabled={filters.year === 'ALL' || filters.year === null}
                value={periodType}
                onChange={(e) =>
                  applyReportPeriod(filters.year, e.target.value as ReportPeriodType, 1)
                }
                className="w-full px-2 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg disabled:opacity-50"
              >
                <option value="year">Cả năm</option>
                <option value="quarter">Theo Quý</option>
                <option value="month">Theo Tháng</option>
              </select>
              {typeof filters.year === 'number' && periodType === 'quarter' && (
                <select
                  aria-label="Chọn quý báo cáo"
                  value={periodValue}
                  onChange={(e) =>
                    applyReportPeriod(filters.year, 'quarter', Number(e.target.value))
                  }
                  className="px-2 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
                >
                  {[1, 2, 3, 4].map((q) => (
                    <option key={q} value={q}>
                      Q{q}
                    </option>
                  ))}
                </select>
              )}
              {typeof filters.year === 'number' && periodType === 'month' && (
                <select
                  aria-label="Chọn tháng báo cáo"
                  value={periodValue}
                  onChange={(e) =>
                    applyReportPeriod(filters.year, 'month', Number(e.target.value))
                  }
                  className="px-2 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      T{m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="rep-datemode" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Chế độ thống kê theo năm
            </label>
            <select
              id="rep-datemode"
              value={filters.dateMode}
              onChange={(e) =>
                setFilters((p) => ({ ...p, dateMode: e.target.value as AnnualReportDateMode }))
              }
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="managementYear">Năm quản lý công việc (Mặc định)</option>
              <option value="createdAt">Năm tạo công việc</option>
              <option value="startDate">Năm bắt đầu thực hiện</option>
              <option value="actualCompletedDate">Năm hoàn thành thực tế</option>
              <option value="initialDueDate">Năm thời hạn ban đầu</option>
              <option value="currentDueDate">Năm thời hạn sau gia hạn</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-domain" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Mảng công việc
            </label>
            <select
              id="rep-domain"
              value={filters.domainId}
              onChange={(e) => setFilters((p) => ({ ...p, domainId: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="ALL">Tất cả mảng</option>
              {state.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-status" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Trạng thái
            </label>
            <select
              id="rep-status"
              value={filters.status}
              onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="ALL">Mọi trạng thái</option>
              <option value="Chưa thực hiện">Chưa thực hiện</option>
              <option value="Đang thực hiện">Đang thực hiện</option>
              <option value="Chờ xử lý">Chờ xử lý</option>
              <option value="Hoàn thành">Hoàn thành</option>
              <option value="Tạm hoãn">Tạm hoãn</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-prio" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Mức độ ưu tiên
            </label>
            <select
              id="rep-prio"
              value={filters.priority}
              onChange={(e) => setFilters((p) => ({ ...p, priority: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="ALL">Mọi mức độ</option>
              <option value="Cao">Cao</option>
              <option value="Trung bình">Trung bình</option>
              <option value="Thấp">Thấp</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-comp" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Tình trạng hoàn thành
            </label>
            <select
              id="rep-comp"
              value={filters.completionFilter}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  completionFilter: e.target.value as AnnualReportFilters['completionFilter'],
                }))
              }
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="ALL">Tất cả</option>
              <option value="completed">Đã hoàn thành</option>
              <option value="incomplete">Chưa hoàn thành</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-from" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Từ ngày
            </label>
            <input
              id="rep-from"
              type="date"
              value={filters.fromDate}
              onChange={(e) => setFilters((p) => ({ ...p, fromDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="rep-to" className="block text-[11px] font-medium text-[#5C4033] mb-1">
              Đến ngày
            </label>
            <input
              id="rep-to"
              type="date"
              value={filters.toDate}
              onChange={(e) => setFilters((p) => ({ ...p, toDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            />
          </div>
        </div>
      </section>

      {/* Printable / PDF Capturable Annual Summary & Charts */}
      <div
        ref={pdfCaptureRef}
        className="bg-white border border-[#E2E1DC] rounded-xl p-6 space-y-6"
      >
        <div className="border-b border-[#E2E1DC] pb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#6F4E37]">
              TRƯỜNG ĐẠI HỌC DƯỢC HÀ NỘI · PHÒNG ĐẢM BẢO CHẤT LƯỢNG VÀ KHẢO THÍ
            </p>
            <h3 className="font-display text-lg font-bold text-[#3E2723] mt-0.5">
              BÁO CÁO TỔNG HỢP CÔNG VIỆC {yearHeadingUpper} – CÁN BỘ: {state.settings.displayName.toUpperCase()}
            </h3>
          </div>
          <span className="font-mono text-xs text-[#64748B] tabular-nums">
            Ngày trích xuất: {formatDisplayDate(todayStr)}
          </span>
        </div>

        {/* 10.2 Báo cáo tổng hợp năm */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Tổng số công việc</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#3E2723]">
              {summary.total}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Đã hoàn thành</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#15803D]">
              {summary.completed}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Đang thực hiện</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#1D4ED8]">
              {summary.inProgress}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Quá hạn</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#DC2626]">
              {summary.overdue}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Tỷ lệ hoàn thành</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#5C4033]">
              {summary.completionRate}%
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Chưa thực hiện</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#64748B]">
              {summary.notStarted}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Chờ xử lý / Tạm hoãn</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#5C4033]">
              {summary.pending} / {summary.paused}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Hoàn thành đúng hạn</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#15803D]">
              {summary.completedOnTime}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Xong sau gia hạn</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#B45309]">
              {summary.completedAfterExtension}
            </span>
          </div>
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Tổng số lần gia hạn</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-[#3E2723]">
              {summary.totalExtensions}
            </span>
          </div>
        </div>

        {/* Kết quả theo 04 mảng + Biểu đồ thanh trực quan */}
        <div className="space-y-3">
          <h4 className="font-display text-sm font-semibold text-[#3E2723]">
            Kết quả thực hiện theo mảng công việc
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E1DC] text-[#5C4033]">
                  <th className="py-2 pr-3">Mảng công việc</th>
                  <th className="py-2 px-3 text-right">Tổng số</th>
                  <th className="py-2 px-3 text-right">Hoàn thành</th>
                  <th className="py-2 px-3 text-right">Đang thực hiện</th>
                  <th className="py-2 px-3 text-right">Quá hạn</th>
                  <th className="py-2 pl-3 w-48">Tỷ lệ hoàn thành</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F0EC]">
                {summary.byDomain.map((d) => (
                  <tr key={d.domain.id}>
                    <td className="py-2.5 pr-3 font-medium text-[#231F1D]">{d.domain.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{d.total}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D]">
                      {d.completed}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1D4ED8]">
                      {d.inProgress}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#DC2626]">
                      {d.overdue}
                    </td>
                    <td className="py-2.5 pl-3">
                      <ProgressBar value={d.completionRate} status="Đang thực hiện" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 10.3 Báo cáo chi tiết */}
        <div className="space-y-3">
          <h4 className="font-display text-sm font-semibold text-[#3E2723]">
            Bảng chi tiết công việc trong kỳ báo cáo ({filteredTasks.length})
          </h4>
          {filteredTasks.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4">
              Không có công việc nào khớp bộ lọc trong {yearLabelLower}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[980px]">
                <thead>
                  <tr className="border-b border-[#E2E1DC] bg-[#FAF9F6] text-[#5C4033]">
                    <th className="py-2.5 px-2.5 min-w-[210px]">Mã / Tên công việc</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">Mảng</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">Bắt đầu</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">Hạn gốc</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">Hạn gia hạn</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">Hoàn thành thực tế</th>
                    <th className="py-2.5 px-2.5 min-w-[180px]">Công đoạn &amp; Kết quả</th>
                    <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Tiến độ</th>
                    <th className="py-2.5 px-2.5 min-w-[180px]">Gia hạn / Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F0EC]">
                  {filteredTasks.map((t) => {
                    const snap = getTaskSnapshotForYear(t, filters.year);
                    const prog = calculateTaskProgress(t);
                    const latestExt =
                      t.extensions.length > 0 ? t.extensions[t.extensions.length - 1] : null;
                    const latestNote =
                      t.workNotes.length > 0 ? t.workNotes[t.workNotes.length - 1] : null;
                    return (
                      <tr key={t.id} className="align-top hover:bg-[#FAF9F6]">
                        <td className="py-2.5 px-2.5 max-w-[240px]">
                          <button
                            type="button"
                            onClick={() => openTaskDetail(t.id)}
                            className="text-left font-medium text-[#231F1D] hover:text-[#5C4033] hover:underline"
                          >
                            <span className="font-mono text-[#6F4E37] mr-1">[{t.code}]</span>
                            {t.title}
                          </button>
                          {t.description && (
                            <p className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2">
                              {t.description}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap text-[#44403C]">
                          {domainMap.get(t.domainId) || 'Khác'}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatDisplayDate(t.startDate)}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatDisplayDate(t.initialDueDate)}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatDisplayDate(t.currentDueDate)}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          {snap.effectiveStatus === 'Hoàn thành' && t.actualCompletedDate ? (
                            <span className="font-mono tabular-nums text-[#15803D] font-medium">
                              {formatDisplayDate(t.actualCompletedDate)}
                            </span>
                          ) : (
                            <span className="text-[#44403C]">{snap.effectiveStatus}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 max-w-[200px] text-[11px] text-[#44403C]">
                          {t.stages.length === 0 ? (
                            <span>Không chia công đoạn</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {t.stages.map((s) => (
                                <li key={s.id} className="truncate">
                                  {s.order}. {s.title} ({s.status})
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold">
                          {prog}%
                        </td>
                        <td className="py-2.5 px-2.5 max-w-[220px] text-[11px] text-[#57534E] space-y-0.5">
                          <p>
                            Số lần gia hạn: <strong className="font-mono">{t.extensions.length}</strong>
                          </p>
                          {latestExt && <p>Lý do: {latestExt.reason}</p>}
                          {(latestNote?.achievedResult || t.notesSummary) && (
                            <p>Kết quả: {latestNote?.achievedResult || t.notesSummary}</p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 10.5 Trình chỉnh sửa nội dung Báo cáo Word hành chính trước khi xuất */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#3E2723]">
              Biên tập nội dung Báo cáo tổng kết (Mẫu văn phong hành chính – xuất Word .docx)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dữ liệu được tổng hợp trực tiếp từ hồ sơ công việc và ghi chú thực tế. Bạn có thể rà soát, bổ sung nhận định trước khi xuất file Word.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditableSections(generatedSections)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tổng hợp lại từ dữ liệu</span>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#3E2723] mb-1">
              I. TỔNG QUAN TÌNH HÌNH THỰC HIỆN CÔNG VIỆC
            </label>
            <textarea
              rows={3}
              value={editableSections.overview}
              onChange={(e) =>
                setEditableSections((prev) => ({ ...prev, overview: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-[#3E2723]">
              II. KẾT QUẢ THỰC HIỆN THEO MẢNG CÔNG VIỆC
            </p>
            {state.domains.map((d, idx) => (
              <div key={d.id}>
                <label className="block text-xs font-semibold text-[#5C4033] mb-1">
                  {idx + 1}. {d.name}
                </label>
                <textarea
                  rows={3}
                  value={editableSections.domainResults[d.id] || ''}
                  onChange={(e) =>
                    setEditableSections((prev) => ({
                      ...prev,
                      domainResults: { ...prev.domainResults, [d.id]: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-[#3E2723] mb-1">
              III. CÁC CÔNG VIỆC CHƯA HOÀN THÀNH VÀ NGUYÊN NHÂN
            </label>
            <textarea
              rows={3}
              value={editableSections.incompleteAndCauses}
              onChange={(e) =>
                setEditableSections((prev) => ({ ...prev, incompleteAndCauses: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#3E2723] mb-1">
              IV. CÁC CÔNG VIỆC CHUYỂN TIẾP SANG NĂM SAU
            </label>
            <textarea
              rows={3}
              value={editableSections.carryoverNextYear}
              onChange={(e) =>
                setEditableSections((prev) => ({ ...prev, carryoverNextYear: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#3E2723] mb-1">
              V. ĐÁNH GIÁ CHUNG
            </label>
            <textarea
              rows={3}
              value={editableSections.generalEvaluation}
              onChange={(e) =>
                setEditableSections((prev) => ({ ...prev, generalEvaluation: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>
        </div>
      </section>
    </div>
  );
};
