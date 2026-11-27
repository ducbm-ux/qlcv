import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Layers,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import {
  buildCalendarDeadlineEntries,
  buildCalendarPeriodCells,
  CalendarDeadlineEntry,
  CalendarEntryTypeFilter,
  CalendarSubMode,
  collectAllExtensionHistoryEntries,
  computeCalendarFeasibility,
  getActiveTasksSpanningDate,
  shiftCalendarCursor,
} from '../utils/workCalendar';
import { formatDisplayDate, getVietnamTodayIso, isYearLocked } from '../utils/workRules';
import { getDomainStyle, PriorityDisplay } from './StatusBadge';
import { SystemYearFilter } from './SystemYearFilter';

interface WorkCalendarViewProps {
  onOpenNewTask: (defaultDomainId?: string) => void;
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function getStateDisplayMeta(entry: CalendarDeadlineEntry): {
  textColor: string;
  surfaceBg: string;
  borderColor: string;
  icon: React.ReactNode;
} {
  switch (entry.calendarState) {
    case 'completed':
      return {
        textColor: 'text-[#15803D]',
        surfaceBg: 'bg-[#F0FDF4]',
        borderColor: 'border-[#BBF7D0]',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#15803D]" aria-hidden="true" />,
      };
    case 'paused':
      return {
        textColor: 'text-[#64748B]',
        surfaceBg: 'bg-[#F8FAFC]',
        borderColor: 'border-[#CBD5E1]',
        icon: <PauseCircle className="w-3.5 h-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />,
      };
    case 'overdue':
      return {
        textColor: 'text-[#B91C1C]',
        surfaceBg: 'bg-[#FEF2F2]',
        borderColor: 'border-[#FECACA]',
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#DC2626]" aria-hidden="true" />,
      };
    case 'due_soon':
      return {
        textColor: 'text-[#B45309]',
        surfaceBg: 'bg-[#FFFBEB]',
        borderColor: 'border-[#FDE68A]',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#D97706]" aria-hidden="true" />,
      };
    default:
      return {
        textColor: 'text-[#1D4ED8]',
        surfaceBg: 'bg-[#EFF6FF]',
        borderColor: 'border-[#BFDBFE]',
        icon: <Clock className="w-3.5 h-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />,
      };
  }
}

export const WorkCalendarView: React.FC<WorkCalendarViewProps> = ({ onOpenNewTask }) => {
  const { state, selectedYear, nowTick, openTaskDetail } = useWork();
  const todayVn = getVietnamTodayIso(nowTick);

  const [subMode, setSubMode] = useState<CalendarSubMode>('month');
  const [cursorDate, setCursorDate] = useState<string>(todayVn);
  const [selectedDate, setSelectedDate] = useState<string>(todayVn);

  // Filters
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [entryTypeFilter, setEntryTypeFilter] = useState<CalendarEntryTypeFilter>('ALL');

  // Side inspection panel tab
  const [panelTab, setPanelTab] = useState<'day_detail' | 'extension_history'>('day_detail');
  const [historySearch, setHistorySearch] = useState('');

  const selectedYearLocked =
    typeof selectedYear === 'number' && isYearLocked(selectedYear, state.managedYears);

  const filterOptions = useMemo(
    () => ({
      domainId: domainFilter,
      statusFilter,
      priorityFilter,
      entryTypeFilter,
      search,
    }),
    [domainFilter, statusFilter, priorityFilter, entryTypeFilter, search]
  );

  // Synchronized task & stage deadlines strictly from state.tasks
  const filteredEntries = useMemo(
    () =>
      buildCalendarDeadlineEntries(
        state.tasks,
        state.domains,
        selectedYear,
        nowTick,
        state.settings.defaultReminderDays,
        filterOptions
      ),
    [
      state.tasks,
      state.domains,
      selectedYear,
      nowTick,
      state.settings.defaultReminderDays,
      filterOptions,
    ]
  );

  // Feasibility summary across current filtered entries (UTC+7)
  const feasibility = useMemo(
    () => computeCalendarFeasibility(filteredEntries),
    [filteredEntries]
  );

  // Index entries by dueDate for fast O(1) cell lookup
  const entriesByDate = useMemo(() => {
    const map = new Map<string, CalendarDeadlineEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.dueDate) || [];
      list.push(entry);
      map.set(entry.dueDate, list);
    }
    return map;
  }, [filteredEntries]);

  const periodGrid = useMemo(
    () => buildCalendarPeriodCells(subMode, cursorDate, selectedDate),
    [subMode, cursorDate, selectedDate]
  );

  const selectedDayEntries = useMemo(
    () => entriesByDate.get(selectedDate) || [],
    [entriesByDate, selectedDate]
  );

  const selectedDayDuplicateCount = feasibility.duplicateDateMap[selectedDate]?.length || 0;

  const spanningTasksOnSelectedDay = useMemo(
    () =>
      getActiveTasksSpanningDate(
        state.tasks,
        state.domains,
        selectedYear,
        selectedDate,
        filterOptions
      ),
    [state.tasks, state.domains, selectedYear, selectedDate, filterOptions]
  );

  const extensionHistoryItems = useMemo(
    () =>
      collectAllExtensionHistoryEntries(
        state.tasks,
        state.domains,
        selectedYear,
        domainFilter,
        historySearch || search
      ),
    [state.tasks, state.domains, selectedYear, domainFilter, historySearch, search]
  );

  const hasActiveFilters =
    domainFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    entryTypeFilter !== 'ALL' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setSearch('');
    setDomainFilter('ALL');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setEntryTypeFilter('ALL');
  };

  const jumpToDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    setCursorDate(dateStr);
    setPanelTab('day_detail');
  };

  const handleShiftPeriod = (delta: -1 | 1) => {
    const base = subMode === 'day' ? selectedDate : cursorDate;
    const shifted = shiftCalendarCursor(subMode, base, delta);
    setCursorDate(shifted);
    if (subMode === 'day') {
      setSelectedDate(shifted);
    }
  };

  const handleToday = () => {
    setCursorDate(todayVn);
    setSelectedDate(todayVn);
  };

  const renderEntryCard = (entry: CalendarDeadlineEntry, showParent = true) => {
    const domStyle = getDomainStyle(entry.domainColorKey);
    const stMeta = getStateDisplayMeta(entry);

    return (
      <div
        key={entry.id}
        className={`rounded-lg border p-3 transition-colors bg-white ${
          entry.isCompleted
            ? 'border-[#E2E1DC] opacity-85'
            : entry.calendarState === 'overdue'
            ? 'border-[#FECACA] bg-[#FEF2F2]/40'
            : entry.calendarState === 'due_soon'
            ? 'border-[#FDE68A] bg-[#FFFBEB]/40'
            : 'border-[#E2E1DC]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${domStyle.text}`}
              >
                <span className={`w-2 h-2 rounded-[2px] shrink-0 ${domStyle.bar}`} />
                <span>
                  {entry.domainCode} · {entry.domainName}
                </span>
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono font-semibold text-[#5C4033]">{entry.taskCode}</span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#57534E]">
                {entry.entryType === 'stage' ? `Công đoạn ${entry.stageOrder}` : 'Công việc chính'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openTaskDetail(entry.task.id)}
              className="text-left group w-full"
            >
              <p
                className={`text-xs font-semibold leading-snug group-hover:text-[#B8860B] group-hover:underline ${
                  entry.isCompleted ? 'line-through text-[#64748B]' : 'text-[#231F1D]'
                }`}
              >
                {entry.title}
              </p>
              {showParent && entry.entryType === 'stage' && entry.parentTitle && (
                <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                  Thuộc công việc: {entry.parentTitle}
                </p>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => openTaskDetail(entry.task.id)}
            aria-label={`Mở chi tiết ${entry.title}`}
            title="Mở chi tiết / cập nhật công việc"
            className="p-1.5 rounded-md border border-[#E2E1DC] text-[#5C4033] hover:bg-[#F6F5F2] shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-2 pt-2 border-t border-[#F1EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className={`inline-flex items-center gap-1 font-medium ${stMeta.textColor}`}>
              {stMeta.icon}
              <span>{entry.stateLabel}</span>
            </span>
            <PriorityDisplay priority={entry.priority} />
          </div>
          <span className="font-mono tabular-nums text-[#57534E]">
            Bắt đầu: {entry.startDate ? formatDisplayDate(entry.startDate) : 'Chưa cung cấp'} → Hạn:{' '}
            <strong className="text-[#3E2723]">{formatDisplayDate(entry.dueDate)}</strong>
          </span>
        </div>

        {entry.isExtended && (
          <div className="mt-2 px-2.5 py-1.5 rounded-md bg-[#FAF8F4] border border-[#E7E2D8] text-[11px] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[#78350F]">
              <span className="font-semibold inline-flex items-center gap-1">
                <CalendarClock className="w-3 h-3 shrink-0" aria-hidden="true" />
                Đã điều chỉnh hạn ({entry.extensions.length} lần)
              </span>
              {entry.initialDueDate && (
                <span className="font-mono tabular-nums text-[#64748B]">
                  Hạn ban đầu: {formatDisplayDate(entry.initialDueDate)}
                </span>
              )}
            </div>
            {entry.latestExtension && (
              <p className="text-[#44403C] leading-snug">
                Lần gần nhất ({formatDisplayDate(entry.latestExtension.extendedAt)}):{' '}
                <span className="font-mono">
                  {formatDisplayDate(entry.latestExtension.previousDueDate)} →{' '}
                  {formatDisplayDate(entry.latestExtension.newDueDate)}
                </span>
                {' · '}
                {entry.latestExtension.reason}
              </p>
            )}
          </div>
        )}

        {entry.isCompleted && entry.actualCompletedDate && (
          <p className="mt-1.5 text-[11px] font-mono tabular-nums text-[#15803D]">
            Hoàn thành thực tế: {formatDisplayDate(entry.actualCompletedDate)}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-[#3E2723]">Lịch công việc</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Đồng bộ trực tiếp thời hạn hoàn thành của công việc và các công đoạn thực tế từ danh sách công việc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SystemYearFilter id="calendar-year-filter" />
          <button
            type="button"
            disabled={selectedYearLocked}
            onClick={() => onOpenNewTask()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm công việc</span>
          </button>
        </div>
      </div>

      {/* Feasibility & Plan Health Bar (UTC+7) */}
      <section
        aria-label="Kiểm tra tính khả thi kế hoạch"
        className="bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Duplicate deadlines */}
          <div
            className={`rounded-lg border p-3 ${
              feasibility.duplicateDeadlineDates.length > 0
                ? 'bg-[#FFFBEB] border-[#FDE68A]'
                : 'bg-[#FAF9F6] border-[#E2E1DC]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#5C4033]">
                Trùng hạn trong ngày
              </span>
              <Layers
                className={`w-4 h-4 shrink-0 ${
                  feasibility.duplicateDeadlineDates.length > 0
                    ? 'text-[#B45309]'
                    : 'text-[#94A3B8]'
                }`}
                aria-hidden="true"
              />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-[#3E2723] mt-1">
              {feasibility.duplicateDeadlineDates.length}{' '}
              <span className="text-xs font-normal text-[#64748B]">ngày</span>
            </p>
            {feasibility.duplicateDeadlineDates.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {feasibility.duplicateDeadlineDates.slice(0, 6).map((grp) => (
                  <button
                    key={grp.date}
                    type="button"
                    onClick={() => jumpToDate(grp.date)}
                    className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FEF3C7]"
                  >
                    {formatDisplayDate(grp.date)} ({grp.count})
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#64748B] mt-1">
                Không có ngày bị trùng nhiều hạn chưa xong.
              </p>
            )}
          </div>

          {/* 2. Near deadlines (<= 2 days) */}
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'due_soon' ? 'ALL' : 'due_soon'))}
            className={`text-left rounded-lg border p-3 transition-colors ${
              statusFilter === 'due_soon'
                ? 'bg-[#FEF3C7] border-[#B45309]'
                : feasibility.nearDeadlineEntries.length > 0
                ? 'bg-[#FFFBEB]/60 border-[#FDE68A] hover:bg-[#FFFBEB]'
                : 'bg-[#FAF9F6] border-[#E2E1DC] hover:bg-[#F6F5F2]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#92400E]">
                Thời hạn quá gần (≤ 2 ngày)
              </span>
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" aria-hidden="true" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-[#3E2723] mt-1">
              {feasibility.nearDeadlineEntries.length}{' '}
              <span className="text-xs font-normal text-[#64748B]">mục</span>
            </p>
            <p className="text-[11px] text-[#64748B] mt-1">
              {feasibility.nearDeadlineEntries.length > 0
                ? 'Nhấn để lọc mục đến hạn hôm nay – 2 ngày tới.'
                : 'Chưa có công việc/công đoạn sát hạn.'}
            </p>
          </button>

          {/* 3. Overdue */}
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'overdue' ? 'ALL' : 'overdue'))}
            className={`text-left rounded-lg border p-3 transition-colors ${
              statusFilter === 'overdue'
                ? 'bg-[#FEE2E2] border-[#DC2626]'
                : feasibility.overdueEntries.length > 0
                ? 'bg-[#FEF2F2]/70 border-[#FECACA] hover:bg-[#FEF2F2]'
                : 'bg-[#FAF9F6] border-[#E2E1DC] hover:bg-[#F6F5F2]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#991B1B]">Đã quá hạn</span>
              <AlertCircle className="w-4 h-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-[#3E2723] mt-1">
              {feasibility.overdueEntries.length}{' '}
              <span className="text-xs font-normal text-[#64748B]">mục</span>
            </p>
            <p className="text-[11px] text-[#64748B] mt-1">
              {feasibility.overdueEntries.length > 0
                ? 'Dựa trên hạn mới nhất (đã loại trừ mục hoàn thành).'
                : 'Không có công việc hoặc công đoạn quá hạn.'}
            </p>
          </button>

          {/* 4. Completed */}
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'Hoàn thành' ? 'ALL' : 'Hoàn thành'))
            }
            className={`text-left rounded-lg border p-3 transition-colors ${
              statusFilter === 'Hoàn thành'
                ? 'bg-[#DCFCE7] border-[#15803D]'
                : 'bg-[#FAF9F6] border-[#E2E1DC] hover:bg-[#F6F5F2]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#166534]">Đã hoàn thành</span>
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" aria-hidden="true" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-[#3E2723] mt-1">
              {feasibility.completedEntries.length}{' '}
              <span className="text-xs font-normal text-[#64748B]">mục</span>
            </p>
            <p className="text-[11px] text-[#64748B] mt-1">
              Không còn nằm trong nhóm cảnh báo cần xử lý.
            </p>
          </button>
        </div>

        <p className="text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 border-t border-[#F1EFEA] pt-2.5">
          <span>
            Đối chiếu theo ngày hiện tại (UTC+7):{' '}
            <strong className="font-mono text-[#3E2723]">{formatDisplayDate(todayVn)}</strong> ·
            Tổng số mốc hiển thị:{' '}
            <strong className="font-mono text-[#3E2723]">{filteredEntries.length}</strong>.
          </span>
          <span className="text-[#5C4033]">
            Hệ thống chỉ cảnh báo trùng/quá hạn và không tự động thay đổi thời hạn khi chưa có xác nhận.
          </span>
        </p>
      </section>

      {/* Filters & View Switcher */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Period Navigator */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleShiftPeriod(-1)}
              aria-label="Kỳ trước"
              className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handleShiftPeriod(1)}
              aria-label="Kỳ sau"
              className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h2 className="font-display text-sm font-bold text-[#3E2723] ml-1.5">
              {periodGrid.periodTitle}
            </h2>
          </div>

          {/* Day / Week / Month Switcher */}
          <div
            role="group"
            aria-label="Chế độ hiển thị lịch"
            className="inline-flex items-center p-1 bg-[#F1F0EC] rounded-lg border border-[#E2E1DC]"
          >
            {(
              [
                { id: 'month', label: 'Tháng' },
                { id: 'week', label: 'Tuần' },
                { id: 'day', label: 'Ngày' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                aria-pressed={subMode === mode.id}
                onClick={() => setSubMode(mode.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  subMode === mode.id
                    ? 'bg-[#5C4033] text-white'
                    : 'text-[#3E2723] hover:bg-white/70'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-criteria Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm kiếm công việc hoặc công đoạn trên lịch"
              placeholder="Tìm mã, tên việc, công đoạn..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            aria-label="Lọc theo mảng công việc"
            className="px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723] focus:outline-none focus:border-[#B8860B]"
          >
            <option value="ALL">Tất cả mảng công việc</option>
            {state.domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} – {d.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Lọc theo trạng thái"
            className="px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723] focus:outline-none focus:border-[#B8860B]"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="overdue">Quá hạn</option>
            <option value="due_soon">Sắp đến hạn</option>
            <option value="Đang thực hiện">Đang thực hiện</option>
            <option value="Chưa thực hiện">Chưa thực hiện</option>
            <option value="Chờ xử lý">Chờ xử lý</option>
            <option value="Hoàn thành">Đã hoàn thành</option>
            <option value="Tạm hoãn">Tạm hoãn</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Lọc theo mức độ ưu tiên"
            className="px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723] focus:outline-none focus:border-[#B8860B]"
          >
            <option value="ALL">Tất cả mức độ ưu tiên</option>
            <option value="Cao">Ưu tiên: Cao</option>
            <option value="Trung bình">Ưu tiên: Trung bình</option>
            <option value="Thấp">Ưu tiên: Thấp</option>
          </select>

          <div className="flex items-center gap-2">
            <select
              value={entryTypeFilter}
              onChange={(e) => setEntryTypeFilter(e.target.value as CalendarEntryTypeFilter)}
              aria-label="Lọc loại thời hạn"
              className="flex-1 px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723] focus:outline-none focus:border-[#B8860B]"
            >
              <option value="ALL">Công việc &amp; Công đoạn</option>
              <option value="task">Chỉ công việc chính</option>
              <option value="stage">Chỉ công đoạn</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Xóa bộ lọc"
                aria-label="Xóa toàn bộ bộ lọc lịch"
                className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2] shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Domain & State Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1EFEA] text-[11px] text-[#57534E]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-[#3E2723]">Mảng công việc:</span>
            {state.domains.map((d) => {
              const ds = getDomainStyle(d.colorKey);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDomainFilter((prev) => (prev === d.id ? 'ALL' : d.id))}
                  className={`inline-flex items-center gap-1.5 hover:underline ${
                    domainFilter === d.id ? 'font-bold text-[#3E2723] underline' : ''
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-[2px] ${ds.bar}`} />
                  <span>{d.name}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1 text-[#B91C1C]">
              <AlertCircle className="w-3 h-3" aria-hidden="true" />
              Quá hạn
            </span>
            <span className="inline-flex items-center gap-1 text-[#B45309]">
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              Sắp đến hạn
            </span>
            <span className="inline-flex items-center gap-1 text-[#1D4ED8]">
              <Clock className="w-3 h-3" aria-hidden="true" />
              Đang thực hiện
            </span>
            <span className="inline-flex items-center gap-1 text-[#15803D]">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              Hoàn thành
            </span>
          </div>
        </div>
      </section>

      {/* Main Split: Calendar Grid + Side Detail / History Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Calendar Area (Full width in Week view for comfortable 7-column legibility) */}
        <section
          className={`${
            subMode === 'week' ? 'xl:col-span-12' : 'xl:col-span-8'
          } bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3`}
        >
          {filteredEntries.length === 0 && (
            <div className="rounded-lg border border-dashed border-[#D6D3CD] bg-[#FAF9F6] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
              <span>
                Không có thời hạn công việc hoặc công đoạn nào khớp điều kiện lọc hiện tại.
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[#5C4033] font-semibold hover:underline"
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
          )}

          {/* MONTH VIEW */}
          {subMode === 'month' && (
            <>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#5C4033] border-b border-[#EFECE6] pb-2">
                {WEEKDAY_LABELS.map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {periodGrid.cells.map((cell) => {
                  const dayEntries = entriesByDate.get(cell.dateStr) || [];
                  const dupCount = feasibility.duplicateDateMap[cell.dateStr]?.length || 0;
                  const isSelected = selectedDate === cell.dateStr;
                  const isToday = cell.dateStr === todayVn;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => {
                        setSelectedDate(cell.dateStr);
                        setPanelTab('day_detail');
                      }}
                      aria-label={`Ngày ${formatDisplayDate(cell.dateStr)}, ${dayEntries.length} thời hạn`}
                      className={`min-h-[104px] p-1.5 rounded-lg border text-left flex flex-col justify-start gap-1 transition-colors overflow-hidden ${
                        isSelected
                          ? 'border-[#5C4033] bg-[#FBF7EB] ring-1 ring-[#5C4033]/30'
                          : isToday
                          ? 'border-[#B8860B] bg-[#FDFBF5]'
                          : cell.inMonth
                          ? 'border-[#E2E1DC] bg-white hover:bg-[#FAF9F6]'
                          : 'border-[#F1F0EC] bg-[#FAF9F6] opacity-55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isToday ? 'text-[#B8860B]' : 'text-[#3E2723]'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dupCount >= 2 ? (
                          <span
                            title={`${dupCount} công việc/công đoạn chưa hoàn thành trùng hạn`}
                            className="font-mono text-[10px] font-semibold text-[#B45309] tabular-nums"
                          >
                            !{dupCount}
                          </span>
                        ) : isToday ? (
                          <span className="text-[10px] font-medium text-[#B8860B]">Hôm nay</span>
                        ) : null}
                      </div>

                      <div className="space-y-1 w-full">
                        {dayEntries.slice(0, 3).map((entry) => {
                          const ds = getDomainStyle(entry.domainColorKey);
                          const stMeta = getStateDisplayMeta(entry);
                          return (
                            <div
                              key={entry.id}
                              className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] leading-tight ${
                                entry.isCompleted
                                  ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]'
                                  : entry.calendarState === 'overdue'
                                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                                  : `${ds.surface} ${ds.border} text-[#231F1D]`
                              }`}
                              title={`${entry.domainName} · ${
                                entry.entryType === 'stage'
                                  ? `Công đoạn ${entry.stageOrder}: `
                                  : ''
                              }${entry.title} (${entry.stateLabel})`}
                            >
                              <span className={`w-1.5 h-3 rounded-[1px] shrink-0 ${ds.bar}`} />
                              <span className="font-mono font-semibold shrink-0">
                                {entry.entryType === 'stage' ? 'CĐ' : 'CV'}
                              </span>
                              <span
                                className={`truncate flex-1 ${
                                  entry.isCompleted ? 'line-through' : ''
                                }`}
                              >
                                {entry.title}
                              </span>
                              <span className={`shrink-0 ${stMeta.textColor}`}>
                                {entry.calendarState === 'overdue'
                                  ? '!'
                                  : entry.calendarState === 'completed'
                                  ? '✓'
                                  : ''}
                              </span>
                            </div>
                          );
                        })}
                        {dayEntries.length > 3 && (
                          <div className="text-[10px] font-mono font-medium text-[#5C4033] px-1">
                            +{dayEntries.length - 3} mục khác
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* WEEK VIEW */}
          {subMode === 'week' && (
            <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
              {periodGrid.cells.map((cell) => {
                const dayEntries = entriesByDate.get(cell.dateStr) || [];
                const dupCount = feasibility.duplicateDateMap[cell.dateStr]?.length || 0;
                const isSelected = selectedDate === cell.dateStr;
                const isToday = cell.dateStr === todayVn;

                return (
                  <div
                    key={cell.dateStr}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2 min-h-[260px] ${
                      isSelected
                        ? 'border-[#5C4033] bg-[#FBF7EB]/50'
                        : isToday
                        ? 'border-[#B8860B] bg-[#FDFBF5]'
                        : 'border-[#E2E1DC] bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(cell.dateStr);
                        setPanelTab('day_detail');
                      }}
                      className="flex items-center justify-between gap-1 pb-2 border-b border-[#EFECE6] text-left w-full"
                    >
                      <div>
                        <span className="text-[11px] font-semibold text-[#64748B] block">
                          {WEEKDAY_LABELS[cell.weekdayIndex]}
                        </span>
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            isToday ? 'text-[#B8860B]' : 'text-[#3E2723]'
                          }`}
                        >
                          {formatDisplayDate(cell.dateStr).slice(0, 5)}
                        </span>
                      </div>
                      {dupCount >= 2 && (
                        <span className="font-mono text-[10px] font-semibold text-[#B45309]">
                          !{dupCount} trùng
                        </span>
                      )}
                    </button>

                    <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[360px]">
                      {dayEntries.length === 0 ? (
                        <p className="text-[11px] text-[#94A3B8] py-4 text-center">Trống</p>
                      ) : (
                        dayEntries.map((entry) => {
                          const ds = getDomainStyle(entry.domainColorKey);
                          const stMeta = getStateDisplayMeta(entry);
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => {
                                setSelectedDate(cell.dateStr);
                                openTaskDetail(entry.task.id);
                              }}
                              className={`w-full text-left p-2 rounded-lg border transition-colors space-y-1 ${
                                entry.isCompleted
                                  ? 'bg-[#F8FAFC] border-[#E2E8F0] opacity-80'
                                  : entry.calendarState === 'overdue'
                                  ? 'bg-[#FEF2F2] border-[#FECACA]'
                                  : `${ds.surface} ${ds.border} hover:border-[#5C4033]`
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className={`font-mono font-semibold ${ds.text}`}>
                                  {entry.entryType === 'stage'
                                    ? `CĐ${entry.stageOrder}`
                                    : 'CV'}{' '}
                                  · {entry.taskCode}
                                </span>
                                {stMeta.icon}
                              </div>
                              <p
                                className={`text-[11px] font-medium leading-snug line-clamp-3 ${
                                  entry.isCompleted ? 'line-through text-[#64748B]' : 'text-[#231F1D]'
                                }`}
                              >
                                {entry.title}
                              </p>
                              <p className={`text-[10px] font-medium ${stMeta.textColor}`}>
                                {entry.stateLabel}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* DAY VIEW */}
          {subMode === 'day' && (
            <div className="space-y-4">
              {selectedDayDuplicateCount >= 2 && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Cảnh báo khả thi: Có {selectedDayDuplicateCount} công việc / công đoạn chưa hoàn thành cùng hạn ngày{' '}
                      {formatDisplayDate(selectedDate)}.
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Vui lòng cân nhắc thứ tự ưu tiên hoặc mở chi tiết để gia hạn nếu cần. Hệ thống không tự động dời lịch.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="font-display text-xs font-bold uppercase tracking-wide text-[#5C4033]">
                  Thời hạn hoàn thành trong ngày ({selectedDayEntries.length})
                </h3>
                {selectedDayEntries.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#64748B] border border-dashed border-[#DCD8CF] rounded-lg">
                    Không có công việc hoặc công đoạn nào có hạn hoàn thành vào ngày{' '}
                    {formatDisplayDate(selectedDate)}.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedDayEntries.map((entry) => renderEntryCard(entry, true))}
                  </div>
                )}
              </div>

              {spanningTasksOnSelectedDay.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-[#EFECE6]">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wide text-[#64748B]">
                    Công việc đang trong thời gian thực hiện ({spanningTasksOnSelectedDay.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {spanningTasksOnSelectedDay.map((item) => {
                      const ds = getDomainStyle(item.domainColorKey);
                      return (
                        <button
                          key={item.task.id}
                          type="button"
                          onClick={() => openTaskDetail(item.task.id)}
                          className="text-left p-2.5 rounded-lg border border-[#E2E1DC] hover:border-[#5C4033] bg-[#FAF9F6] space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className={`font-semibold ${ds.text}`}>
                              {item.domainCode} · {item.task.code}
                            </span>
                            <span className="font-mono tabular-nums text-[#64748B]">
                              {formatDisplayDate(item.task.startDate)} →{' '}
                              {formatDisplayDate(item.task.currentDueDate)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#231F1D] line-clamp-1">
                            {item.task.title}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right / Bottom Panel: Selected Day Detail & Extension History Lookup */}
        <aside
          className={`${
            subMode === 'week' ? 'xl:col-span-12' : 'xl:col-span-4'
          } bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-4`}
        >
          <div className="flex items-center border-b border-[#EFECE6] gap-1">
            {subMode !== 'day' && (
              <button
                type="button"
                onClick={() => setPanelTab('day_detail')}
                className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center justify-center gap-1.5 ${
                  panelTab === 'day_detail'
                    ? 'border-[#5C4033] text-[#3E2723]'
                    : 'border-transparent text-[#64748B] hover:text-[#3E2723]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chi tiết ngày ({selectedDayEntries.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPanelTab('extension_history')}
              className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center justify-center gap-1.5 ${
                subMode === 'day' || panelTab === 'extension_history'
                  ? 'border-[#5C4033] text-[#3E2723]'
                  : 'border-transparent text-[#64748B] hover:text-[#3E2723]'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lịch sử gia hạn ({extensionHistoryItems.length})</span>
            </button>
          </div>

          {subMode !== 'day' && panelTab === 'day_detail' ? (
            <div className="space-y-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#3E2723]">
                  Mốc hạn ngày {formatDisplayDate(selectedDate)}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Nhấn vào từng công việc hoặc công đoạn để xem tiến độ, gia hạn hoặc cập nhật hoàn thành.
                </p>
              </div>

              {selectedDayDuplicateCount >= 2 && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11px] text-[#92400E] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#D97706]" aria-hidden="true" />
                  <span>
                    Có <strong>{selectedDayDuplicateCount}</strong> mục chưa hoàn thành trùng hạn trong ngày này.
                  </span>
                </div>
              )}

              {selectedDayEntries.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-[#DCD8CF] rounded-lg">
                  Không có công việc hay công đoạn nào đến hạn vào ngày{' '}
                  {formatDisplayDate(selectedDate)}.
                </div>
              ) : (
                <div
                  className={
                    subMode === 'week'
                      ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5'
                      : 'space-y-2.5 max-h-[620px] overflow-y-auto pr-0.5'
                  }
                >
                  {selectedDayEntries.map((entry) => renderEntryCard(entry, true))}
                </div>
              )}

              {spanningTasksOnSelectedDay.length > 0 && (
                <div className="pt-3 border-t border-[#EFECE6] space-y-2">
                  <p className="text-[11px] font-semibold text-[#5C4033]">
                    Đang thực hiện qua ngày này ({spanningTasksOnSelectedDay.length})
                  </p>
                  <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                    {spanningTasksOnSelectedDay.map((item) => (
                      <button
                        key={item.task.id}
                        type="button"
                        onClick={() => openTaskDetail(item.task.id)}
                        className="w-full text-left px-2.5 py-2 rounded-lg border border-[#E2E1DC] hover:border-[#5C4033] text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="truncate text-[#231F1D] font-medium">
                          <span className="font-mono text-[#5C4033]">{item.task.code}</span>
                          {' · '}
                          {item.task.title}
                        </span>
                        <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                          Hạn {formatDisplayDate(item.task.currentDueDate)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#3E2723]">
                  Tra cứu lịch sử thay đổi thời hạn
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Lưu vết toàn bộ các lần gia hạn công việc và công đoạn để đối chiếu khi kế hoạch thay đổi.
                </p>
              </div>

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  aria-label="Tìm trong lịch sử thay đổi thời hạn"
                  placeholder="Tìm mã công việc, công đoạn, lý do..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
                />
              </div>

              {extensionHistoryItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-[#DCD8CF] rounded-lg">
                  Chưa có lịch sử gia hạn nào trong phạm vi lọc hiện tại.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-0.5">
                  {extensionHistoryItems.map((ext) => {
                    const ds = getDomainStyle(ext.domainColorKey);
                    return (
                      <button
                        key={ext.id}
                        type="button"
                        onClick={() => openTaskDetail(ext.taskId)}
                        className="w-full text-left p-3 rounded-lg border border-[#E2E1DC] hover:border-[#5C4033] bg-[#FAF9F6] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className={`font-semibold ${ds.text}`}>
                            {ext.taskCode} · {ext.domainName}
                          </span>
                          <span className="font-mono tabular-nums text-[#64748B]">
                            {formatDisplayDate(ext.extendedAt)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#231F1D]">
                          {ext.targetType === 'stage'
                            ? `Công đoạn: ${ext.targetTitle}`
                            : ext.taskTitle}
                        </p>
                        {ext.targetType === 'stage' && (
                          <p className="text-[11px] text-[#64748B] truncate">
                            Thuộc: {ext.taskTitle}
                          </p>
                        )}
                        <p className="font-mono text-[11px] tabular-nums text-[#57534E]">
                          Ban đầu: {formatDisplayDate(ext.initialDueDate)} · Trước:{' '}
                          {formatDisplayDate(ext.previousDueDate)} → Mới:{' '}
                          <strong className="text-[#B45309]">
                            {formatDisplayDate(ext.newDueDate)}
                          </strong>
                        </p>
                        <p className="text-[11px] text-[#44403C]">Lý do: {ext.reason}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
