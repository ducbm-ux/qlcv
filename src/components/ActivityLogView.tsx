import React, { useEffect, useMemo, useState } from 'react';
import { History, Search, ExternalLink } from 'lucide-react';
import { useWork } from '../context/WorkContext';
import {
  formatDisplayDateTime,
  getTaskManagementYear,
  getVietnamIsoDateFromTimestamp,
  getVietnamTodayIso,
} from '../utils/workRules';
import { SystemYearFilter } from './SystemYearFilter';

export const ActivityLogView: React.FC = () => {
  const { state, selectedYear, openTaskDetail } = useWork();
  const [periodFilter, setPeriodFilter] = useState<'all' | 'day' | 'week' | 'month' | 'year'>('all');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const todayStr = getVietnamTodayIso();

  const taskYearMap = useMemo(
    () => new Map(state.tasks.map((t) => [t.id, getTaskManagementYear(t)])),
    [state.tasks]
  );

  const filteredLogs = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();
    return state.activityLogs.filter((log) => {
      if (selectedYear === null) return false;
      if (selectedYear !== 'ALL') {
        const linkedYear = log.taskId ? taskYearMap.get(log.taskId) : undefined;
        if (linkedYear !== undefined) {
          if (linkedYear !== selectedYear) return false;
        } else {
          const tsYear = Number(getVietnamIsoDateFromTimestamp(log.timestamp).slice(0, 4));
          if (tsYear !== selectedYear) return false;
        }
      }
      if (domainFilter !== 'ALL' && log.domainId !== domainFilter) return false;

      const logDate = getVietnamIsoDateFromTimestamp(log.timestamp);
      if (periodFilter === 'day' && logDate !== todayStr) return false;
      if (periodFilter === 'week') {
        const d = new Date(log.timestamp);
        const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays > 7) return false;
      }
      if (periodFilter === 'month' && logDate.slice(0, 7) !== todayStr.slice(0, 7)) return false;
      if (periodFilter === 'year' && logDate.slice(0, 4) !== todayStr.slice(0, 4)) return false;

      if (q) {
        const hay = `${log.summary} ${log.details} ${log.taskCode || ''} ${log.taskTitle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.activityLogs, selectedYear, taskYearMap, domainFilter, periodFilter, search, todayStr]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [selectedYear, periodFilter, domainFilter, search, pageSize]);

  const domainMap = useMemo(
    () => new Map(state.domains.map((d) => [d.id, d.name])),
    [state.domains]
  );

  return (
    <div className="space-y-5">
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#3E2723] flex items-center gap-2">
              <History className="w-4 h-4 text-[#5C4033]" />
              <span>Nhật ký công việc &amp; Lịch sử xử lý bất biến</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Lưu vết đầy đủ quá trình tạo, sửa, cập nhật công đoạn, gia hạn, tạm hoãn và hoàn thành. Không cho phép sửa xóa âm thầm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SystemYearFilter id="logs-year-select" label="Lọc năm:" />
            <span className="font-mono text-xs tabular-nums text-[#5C4033]">
              {filteredLogs.length} bản ghi
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#F1F0EC]">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm trong nhật ký theo mã, tên việc hoặc nội dung..."
              aria-label="Tìm kiếm nhật ký"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
            />
          </div>

          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as typeof periodFilter)}
            aria-label="Lọc nhật ký theo thời gian"
            className="px-3 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
          >
            <option value="all">Toàn bộ thời gian</option>
            <option value="day">Hôm nay</option>
            <option value="week">7 ngày gần nhất</option>
            <option value="month">Tháng này</option>
            <option value="year">Năm nay</option>
          </select>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            aria-label="Lọc nhật ký theo mảng"
            className="px-3 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
          >
            <option value="ALL">Tất cả mảng công việc</option>
            {state.domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="bg-white border border-[#E2E1DC] rounded-xl divide-y divide-[#F1F0EC]">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            Không có bản ghi nhật ký nào phù hợp với bộ lọc.
          </div>
        ) : (
          paginatedLogs.map((log) => (
            <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                    {formatDisplayDateTime(log.timestamp)}
                  </span>
                  {log.domainId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#6F4E37] font-medium">
                        {domainMap.get(log.domainId) || 'Hệ thống'}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="text-[#78716C]">{log.actorName}</span>
                </div>
                <p className="text-xs font-semibold text-[#231F1D]">{log.summary}</p>
                <p className="text-xs text-[#57534E] leading-relaxed">{log.details}</p>
              </div>

              {log.taskId && state.tasks.some((t) => t.id === log.taskId) && (
                <button
                  type="button"
                  onClick={() => openTaskDetail(log.taskId!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2] shrink-0 whitespace-nowrap"
                >
                  <span>Mở [{log.taskCode}]</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          ))
        )}

        {filteredLogs.length > 0 && (
          <div
            data-testid="logs-pagination-controls"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FAF9F6] text-xs text-[#57534E]"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums">
                Hiển thị {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredLogs.length)} / {filteredLogs.length} bản ghi
              </span>
              <select
                aria-label="Số bản ghi nhật ký mỗi trang"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1 text-xs bg-white border border-[#D6D3CD] rounded"
              >
                <option value={20}>20 / trang</option>
                <option value={50}>50 / trang</option>
                <option value={100}>100 / trang</option>
              </select>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-[#D6D3CD] rounded bg-white hover:bg-[#F1F0EC] disabled:opacity-40"
                >
                  Trước
                </button>
                <span className="font-mono tabular-nums px-2">
                  Trang {safePage}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 border border-[#D6D3CD] rounded bg-white hover:bg-[#F1F0EC] disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
