import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Edit3,
  FileSpreadsheet,
  GanttChart,
  Link2,
  List,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { ExamReminder, PriorityLevel, TaskStatus, TaskViewMode, WorkTask } from '../types/work';
import {
  addDaysToIsoDate,
  calculateTaskProgress,
  computeAnnualReportSummary,
  diffDaysBetweenDates,
  formatDisplayDate,
  formatIsoDateLocal,
  getDeadlineStatus,
  getPeriodDateRange,
  getTaskManagementYear,
  getVietnamCurrentYear,
  getVietnamTodayIso,
  isYearLocked,
  ReportPeriodType,
} from '../utils/workRules';
import { buildCalendarDeadlineEntries } from '../utils/workCalendar';
import { exportTasksToExcel } from '../utils/exporters';
import {
  DeadlineStatusDisplay,
  getDomainStyle,
  PriorityDisplay,
  ProgressBar,
  TaskStatusDisplay,
} from './StatusBadge';
import { SystemYearFilter } from './SystemYearFilter';
import {
  CompleteTaskModal,
  ConfirmModal,
  DomainFormModal,
  ExtensionModal,
  PauseTaskModal,
} from './ActionModals';
import { VietnameseDateInput } from './VietnameseDateInput';

interface TasksWorkspaceViewProps {
  domainFilterId?: string;
  initialViewMode?: TaskViewMode;
  calendarOnly?: boolean;
  onOpenNewTask: (defaultDomainId?: string) => void;
  onEditTask: (taskId: string) => void;
}

export const TasksWorkspaceView: React.FC<TasksWorkspaceViewProps> = ({
  domainFilterId,
  initialViewMode,
  calendarOnly = false,
  onOpenNewTask,
  onEditTask,
}) => {
  const {
    state,
    selectedYear,
    nowTick,
    globalSearch,
    setGlobalSearch,
    taskStatusQuickFilter,
    setTaskStatusQuickFilter,
    openTaskDetail,
    openExamReminderDetail,
    updateTask,
    deleteTask,
    duplicateTask,
    pauseTask,
    resumeTask,
    completeTaskWithDate,
    extendTask,
    updateDomain,
    createDomain,
    pushToast,
  } = useWork();

  const todayStr = getVietnamTodayIso(nowTick);
  const [viewMode, setViewMode] = useState<TaskViewMode>(
    calendarOnly ? 'calendar' : initialViewMode || state.settings.defaultTaskView || 'list'
  );
  const [localSearch, setLocalSearch] = useState('');
  const [selectedDomainId, setSelectedDomainId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [quickPeriodType, setQuickPeriodType] = useState<ReportPeriodType>('year');
  const [quickPeriodValue, setQuickPeriodValue] = useState<number>(1);
  const [listPage, setListPage] = useState<number>(1);
  const [listPageSize, setListPageSize] = useState<number>(20);

  // Calendar state
  const [calendarSubMode, setCalendarSubMode] = useState<'month' | 'week' | 'day'>('month');
  const [calendarCursor, setCalendarCursor] = useState<Date>(() => {
    const t = getVietnamTodayIso();
    return new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(todayStr);

  // Action modals
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [pauseTarget, setPauseTarget] = useState<WorkTask | null>(null);
  const [completeTarget, setCompleteTarget] = useState<WorkTask | null>(null);
  const [extendTarget, setExtendTarget] = useState<WorkTask | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkTask | null>(null);
  const [editDomainModalOpen, setEditDomainModalOpen] = useState(false);
  const [duplicatingTaskId, setDuplicatingTaskId] = useState<string | null>(null);

  const linkedExamsByTaskId = useMemo(() => {
    const map = new Map<string, ExamReminder[]>();
    for (const rem of state.examReminders) {
      if (rem.cancelled || !rem.linkedTaskId) continue;
      const list = map.get(rem.linkedTaskId) || [];
      list.push(rem);
      map.set(rem.linkedTaskId, list);
    }
    return map;
  }, [state.examReminders]);

  const activeDomain = useMemo(
    () => (domainFilterId ? state.domains.find((d) => d.id === domainFilterId) || null : null),
    [domainFilterId, state.domains]
  );

  const domainMap = useMemo(
    () => new Map(state.domains.map((d) => [d.id, d])),
    [state.domains]
  );

  const effectiveStatusFilter =
    taskStatusQuickFilter !== 'ALL' ? taskStatusQuickFilter : statusFilter;

  const selectedYearLocked =
    typeof selectedYear === 'number' && isYearLocked(selectedYear, state.managedYears);

  const filteredTasks = useMemo(() => {
    if (selectedYear === null) return [];
    const q = (globalSearch || localSearch).trim().toLowerCase();

    return state.tasks.filter((t) => {
      if (selectedYear !== 'ALL' && getTaskManagementYear(t) !== selectedYear) {
        return false;
      }
      if (domainFilterId && t.domainId !== domainFilterId) return false;
      if (!domainFilterId && selectedDomainId !== 'ALL' && t.domainId !== selectedDomainId) {
        return false;
      }

      if (effectiveStatusFilter === 'OVERDUE') {
        if (getDeadlineStatus(t.currentDueDate, t.status === 'Hoàn thành', todayStr) !== 'Quá hạn') {
          return false;
        }
      } else if (effectiveStatusFilter === 'DUE_SOON') {
        const dl = getDeadlineStatus(t.currentDueDate, t.status === 'Hoàn thành', todayStr);
        if (dl !== 'Sắp đến hạn' && dl !== 'Sắp đến hạn gấp' && dl !== 'Đến hạn hôm nay') {
          return false;
        }
      } else if (effectiveStatusFilter !== 'ALL' && t.status !== effectiveStatusFilter) {
        return false;
      }

      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (fromDate && t.currentDueDate < fromDate) return false;
      if (toDate && t.currentDueDate > toDate) return false;

      if (q) {
        const hay = `${t.code} ${t.title} ${t.description} ${t.notesSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    state.tasks,
    selectedYear,
    domainFilterId,
    selectedDomainId,
    effectiveStatusFilter,
    priorityFilter,
    fromDate,
    toDate,
    globalSearch,
    localSearch,
    todayStr,
  ]);

  const listTotalPages = Math.max(1, Math.ceil(filteredTasks.length / listPageSize));
  const safeListPage = Math.min(listPage, listTotalPages);
  const paginatedTasks = useMemo(() => {
    const start = (safeListPage - 1) * listPageSize;
    return filteredTasks.slice(start, start + listPageSize);
  }, [filteredTasks, safeListPage, listPageSize]);

  useEffect(() => {
    setListPage(1);
  }, [selectedYear, domainFilterId, selectedDomainId, effectiveStatusFilter, priorityFilter, fromDate, toDate, globalSearch, localSearch, listPageSize]);

  const periodReferenceYear =
    typeof selectedYear === 'number'
      ? selectedYear
      : state.settings.defaultYear ?? getVietnamCurrentYear();

  const activePeriodRange = useMemo(() => {
    if (quickPeriodType === 'year') return null;
    return getPeriodDateRange(periodReferenceYear, quickPeriodType, quickPeriodValue);
  }, [quickPeriodType, quickPeriodValue, periodReferenceYear]);

  const periodStats = useMemo(() => {
    const basePool = filteredTasks.filter((t) => {
      if (!activePeriodRange) return true;
      return (
        t.currentDueDate >= activePeriodRange.fromDate &&
        t.currentDueDate <= activePeriodRange.toDate
      );
    });
    const summary = computeAnnualReportSummary(
      basePool,
      state.domains,
      selectedYear,
      todayStr
    );
    return { tasks: basePool, summary };
  }, [filteredTasks, activePeriodRange, state.domains, selectedYear, todayStr]);

  // Domain mini-dashboard stats
  const domainSummary = useMemo(() => {
    const pool =
      selectedYear === null
        ? []
        : domainFilterId
        ? state.tasks.filter(
            (t) =>
              t.domainId === domainFilterId &&
              (selectedYear === 'ALL' || getTaskManagementYear(t) === selectedYear)
          )
        : filteredTasks;
    const total = pool.length;
    const completed = pool.filter((t) => t.status === 'Hoàn thành').length;
    const inProgress = pool.filter((t) => t.status === 'Đang thực hiện').length;
    const overdue = pool.filter(
      (t) => getDeadlineStatus(t.currentDueDate, t.status === 'Hoàn thành', todayStr) === 'Quá hạn'
    ).length;
    const rate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;
    return { total, completed, inProgress, overdue, rate };
  }, [domainFilterId, state.tasks, selectedYear, filteredTasks, todayStr]);

  // Kanban drop handler
  const handleKanbanDrop = (targetColStatus: TaskStatus) => {
    if (!dragTaskId) return;
    const task = state.tasks.find((t) => t.id === dragTaskId);
    setDragTaskId(null);
    if (!task || task.status === targetColStatus) return;
    if (isYearLocked(getTaskManagementYear(task), state.managedYears)) return;

    if (targetColStatus === 'Tạm hoãn') {
      if (task.status === 'Hoàn thành') return;
      setPauseTarget(task);
      return;
    }
    if (targetColStatus === 'Hoàn thành') {
      setCompleteTarget(task);
      return;
    }
    if (task.status === 'Tạm hoãn') {
      resumeTask(task.id);
      if (targetColStatus !== 'Đang thực hiện' && task.stages.length === 0) {
        updateTask(task.id, { status: targetColStatus });
      }
      return;
    }
    updateTask(task.id, { status: targetColStatus });
  };

  // Timeline bounds calculation
  const timelineRange = useMemo(() => {
    if (filteredTasks.length === 0) {
      return { minDate: todayStr, totalDays: 30 };
    }
    let min = filteredTasks[0].startDate;
    let max = filteredTasks[0].currentDueDate;
    for (const t of filteredTasks) {
      if (t.startDate < min) min = t.startDate;
      if (t.currentDueDate > max) max = t.currentDueDate;
    }
    const totalDays = Math.max(14, diffDaysBetweenDates(min, max) + 2);
    return { minDate: min, totalDays };
  }, [filteredTasks, todayStr]);

  // Calendar grid dates
  const calendarDays = useMemo(() => {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    if (calendarSubMode === 'month') {
      const firstDay = new Date(year, month, 1);
      const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
      const startDate = new Date(year, month, 1 - startWeekday);
      return Array.from({ length: 42 }, (_, i) => {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        return { dateStr: formatIsoDateLocal(d), inMonth: d.getMonth() === month, dayNum: d.getDate() };
      });
    }
    if (calendarSubMode === 'week') {
      const base = new Date(calendarCursor);
      const weekday = (base.getDay() + 6) % 7;
      const monday = new Date(base);
      monday.setDate(base.getDate() - weekday);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        return { dateStr: formatIsoDateLocal(d), inMonth: true, dayNum: d.getDate() };
      });
    }
    return [{ dateStr: selectedCalendarDate, inMonth: true, dayNum: Number(selectedCalendarDate.slice(8, 10)) }];
  }, [calendarCursor, calendarSubMode, selectedCalendarDate]);

  const inlineCalendarEntries = useMemo(
    () =>
      buildCalendarDeadlineEntries(
        filteredTasks,
        state.domains,
        selectedYear,
        nowTick,
        state.settings.defaultReminderDays
      ),
    [filteredTasks, state.domains, selectedYear, nowTick, state.settings.defaultReminderDays]
  );

  const currentViewMode = calendarOnly ? 'calendar' : viewMode;
  const densityRowPad = state.settings.density === 'compact' ? 'py-2' : 'py-3';

  return (
    <div className="space-y-5">
      {/* Domain header & mini dashboard when viewing a specific domain */}
      {activeDomain && (
        <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#5C4033]">
                <span>{activeDomain.code}</span>
                <span aria-hidden="true">·</span>
                <span>Mảng công việc chuyên môn</span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#3E2723]">
                {activeDomain.name}
              </h2>
              <p className="text-xs text-[#57534E] leading-relaxed">{activeDomain.description}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditDomainModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Sửa thông tin mảng</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenNewTask(activeDomain.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm công việc vào mảng</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-[#EFECE6]">
            <div>
              <span className="text-[11px] text-[#64748B] block">Tổng công việc</span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#3E2723]">
                {domainSummary.total}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#64748B] block">Hoàn thành</span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#15803D]">
                {domainSummary.completed}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#64748B] block">Đang thực hiện</span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#1D4ED8]">
                {domainSummary.inProgress}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#64748B] block">Quá hạn</span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#DC2626]">
                {domainSummary.overdue}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="text-[11px] text-[#64748B] block mb-1">Tỷ lệ hoàn thành</span>
              <ProgressBar value={domainSummary.rate} status="Đang thực hiện" />
            </div>
          </div>
        </section>
      )}

      {/* Quick Period Statistics & Excel Export Strip (Tháng / Quý / Năm) */}
      {!calendarOnly && (
        <section className="bg-white border border-[#E2E1DC] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-[#3E2723]">Thống kê &amp; Báo cáo nhanh:</span>
            <select
              aria-label="Kỳ thống kê nhanh"
              value={quickPeriodType}
              onChange={(e) => {
                const nextType = e.target.value as ReportPeriodType;
                setQuickPeriodType(nextType);
                setQuickPeriodValue(1);
                if (nextType === 'year') {
                  setFromDate('');
                  setToDate('');
                } else {
                  const r = getPeriodDateRange(periodReferenceYear, nextType, 1);
                  setFromDate(r.fromDate);
                  setToDate(r.toDate);
                }
              }}
              className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#DCD8CF] rounded-lg text-[#3E2723]"
            >
              <option value="year">Theo Năm</option>
              <option value="quarter">Theo Quý</option>
              <option value="month">Theo Tháng</option>
            </select>

            {quickPeriodType === 'quarter' && (
              <select
                aria-label="Chọn quý"
                value={quickPeriodValue}
                onChange={(e) => {
                  const q = Number(e.target.value);
                  setQuickPeriodValue(q);
                  const r = getPeriodDateRange(periodReferenceYear, 'quarter', q);
                  setFromDate(r.fromDate);
                  setToDate(r.toDate);
                }}
                className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#DCD8CF] rounded-lg text-[#3E2723]"
              >
                {[1, 2, 3, 4].map((q) => (
                  <option key={q} value={q}>
                    Quý {q}/{periodReferenceYear}
                  </option>
                ))}
              </select>
            )}

            {quickPeriodType === 'month' && (
              <select
                aria-label="Chọn tháng"
                value={quickPeriodValue}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setQuickPeriodValue(m);
                  const r = getPeriodDateRange(periodReferenceYear, 'month', m);
                  setFromDate(r.fromDate);
                  setToDate(r.toDate);
                }}
                className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#DCD8CF] rounded-lg text-[#3E2723]"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {String(m).padStart(2, '0')}/{periodReferenceYear}
                  </option>
                ))}
              </select>
            )}

            <span className="font-mono text-xs text-[#57534E] tabular-nums">
              {periodStats.summary.completed}/{periodStats.summary.total} hoàn thành (
              {periodStats.summary.completionRate}%) · {periodStats.summary.overdue} quá hạn
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              const prefix = activeDomain
                ? `Bao_cao_${activeDomain.code}`
                : 'Bao_cao_cong_viec';
              exportTasksToExcel(
                periodStats.tasks,
                state.domains,
                periodStats.summary,
                selectedYear,
                prefix
              );
              pushToast(
                'success',
                `Đã xuất báo cáo Excel (${activePeriodRange ? activePeriodRange.label : selectedYear === 'ALL' ? 'Tất cả các năm' : `Năm ${selectedYear}`}).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#15803D] text-[#15803D] bg-[#F0FDF4] rounded-lg hover:bg-[#DCFCE7] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Xuất Excel kỳ này</span>
          </button>
        </section>
      )}

      {/* Toolbar: View Switcher + Filters */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {!calendarOnly && (
              <div className="inline-flex items-center p-1 bg-[#F1F0EC] rounded-lg border border-[#E2E1DC]">
                {(
                  [
                    { id: 'list', label: 'Danh sách', icon: <List className="w-3.5 h-3.5" /> },
                    { id: 'kanban', label: 'Kanban', icon: <Columns3 className="w-3.5 h-3.5" /> },
                    { id: 'timeline', label: 'Timeline', icon: <GanttChart className="w-3.5 h-3.5" /> },
                    { id: 'calendar', label: 'Lịch', icon: <Calendar className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      viewMode === mode.id
                        ? 'bg-white text-[#3E2723] shadow-xs'
                        : 'text-[#64748B] hover:text-[#3E2723]'
                    }`}
                  >
                    {mode.icon}
                    <span>{mode.label}</span>
                  </button>
                ))}
              </div>
            )}
            <span className="font-mono text-xs text-[#64748B] tabular-nums">
              {filteredTasks.length} công việc
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SystemYearFilter id="workspace-year-select" label="Lọc năm:" />
            <button
              type="button"
              onClick={() => onOpenNewTask(domainFilterId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>THÊM CÔNG VIỆC</span>
            </button>
          </div>
        </div>

        {selectedYearLocked && (
          <div
            role="status"
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] text-xs text-[#334155]"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              Năm <strong className="font-mono">{selectedYear}</strong> đang ở trạng thái{' '}
              <strong>ĐÃ KHÓA</strong> (chỉ xem và xuất báo cáo). Vào{' '}
              <strong>Cài đặt &gt; QUẢN LÝ NĂM</strong> để mở khóa nếu cần cập nhật dữ liệu.
            </span>
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[#F1F0EC]">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalSearch || localSearch}
              onChange={(e) => {
                setGlobalSearch('');
                setLocalSearch(e.target.value);
              }}
              placeholder="Tìm theo tên, mã hoặc nội dung..."
              aria-label="Lọc theo từ khóa công việc"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
            />
          </div>

          {!domainFilterId && (
            <select
              value={selectedDomainId}
              onChange={(e) => setSelectedDomainId(e.target.value)}
              aria-label="Lọc theo mảng công việc"
              className="px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
            >
              <option value="ALL">Tất cả mảng công việc</option>
              {state.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={effectiveStatusFilter}
            onChange={(e) => {
              setTaskStatusQuickFilter('ALL');
              setStatusFilter(e.target.value);
            }}
            aria-label="Lọc theo trạng thái"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="Chưa thực hiện">Chưa thực hiện</option>
            <option value="Đang thực hiện">Đang thực hiện</option>
            <option value="Chờ xử lý">Chờ xử lý</option>
            <option value="Hoàn thành">Hoàn thành</option>
            <option value="Tạm hoãn">Tạm hoãn</option>
            <option value="DUE_SOON">Sắp đến hạn</option>
            <option value="OVERDUE">Quá hạn</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Lọc theo mức độ ưu tiên"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
          >
            <option value="ALL">Mọi mức độ ưu tiên</option>
            <option value="Cao">Cao</option>
            <option value="Trung bình">Trung bình</option>
            <option value="Thấp">Thấp</option>
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            <VietnameseDateInput
              compact
              value={fromDate}
              onChange={setFromDate}
              placeholder="Từ (dd/mm/yyyy)"
              ariaLabel="Từ ngày hạn"
              title="Hạn hoàn thành từ ngày (dd/mm/yyyy)"
            />
            <VietnameseDateInput
              compact
              value={toDate}
              onChange={setToDate}
              placeholder="Đến (dd/mm/yyyy)"
              ariaLabel="Đến ngày hạn"
              title="Hạn hoàn thành đến ngày (dd/mm/yyyy)"
            />
          </div>
        </div>

        {(effectiveStatusFilter !== 'ALL' ||
          priorityFilter !== 'ALL' ||
          selectedDomainId !== 'ALL' ||
          fromDate ||
          toDate ||
          globalSearch ||
          localSearch) && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setGlobalSearch('');
                setLocalSearch('');
                setSelectedDomainId('ALL');
                setStatusFilter('ALL');
                setTaskStatusQuickFilter('ALL');
                setPriorityFilter('ALL');
                setFromDate('');
                setToDate('');
              }}
              className="text-xs font-medium text-[#5C4033] hover:underline"
            >
              Đặt lại bộ lọc
            </button>
          </div>
        )}
      </section>

      {/* VIEW 1: LIST VIEW */}
      {currentViewMode === 'list' && (
        <section className="bg-white border border-[#E2E1DC] rounded-xl overflow-hidden">
          {filteredTasks.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#64748B]">
                Không tìm thấy công việc phù hợp với điều kiện lọc hiện tại.
              </p>
              <button
                type="button"
                onClick={() => onOpenNewTask(domainFilterId)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo công việc mới</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#E2E1DC] text-[11px] font-semibold text-[#5C4033]">
                    <th className="py-3 pl-3 pr-1 w-9">STT</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Mã CV</th>
                    <th className="py-3 px-2 min-w-[160px] max-w-[225px]">Tên công việc</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Mảng CV</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Bắt đầu</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Hạn HT</th>
                    <th className="py-3 px-1.5 w-20">Tiến độ</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Trạng thái</th>
                    <th className="py-3 px-1.5 whitespace-nowrap">Ưu tiên</th>
                    <th className="py-3 px-1.5 text-center whitespace-nowrap">C.đoạn</th>
                    <th className="py-3 pl-1.5 pr-3 text-right whitespace-nowrap">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F0EC]">
                  {paginatedTasks.map((task, idx) => {
                    const rowIndex = (safeListPage - 1) * listPageSize + idx + 1;
                    const prog = calculateTaskProgress(task);
                    const dl = getDeadlineStatus(
                      task.currentDueDate,
                      task.status === 'Hoàn thành',
                      todayStr
                    );
                    const domain = domainMap.get(task.domainId);
                    const taskMgmtYear = getTaskManagementYear(task);
                    const rowYearLocked = isYearLocked(taskMgmtYear, state.managedYears);
                    return (
                      <tr
                        key={task.id}
                        className="hover:bg-[#FAF9F6] transition-colors"
                      >
                        <td className={`${densityRowPad} pl-3 pr-1 font-mono text-xs tabular-nums text-[#64748B]`}>
                          {rowIndex}
                        </td>
                        <td className={`${densityRowPad} px-1.5 whitespace-nowrap`}>
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className="font-mono text-[11px] font-semibold text-[#6F4E37] hover:text-[#3E2723] hover:underline"
                          >
                            {task.code}
                          </button>
                        </td>
                        <td className={`${densityRowPad} px-2 min-w-[160px] max-w-[225px]`}>
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className="text-left group"
                          >
                            <span className="block text-xs font-semibold text-[#231F1D] group-hover:text-[#5C4033] group-hover:underline">
                              {task.title}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B] mt-0.5 mr-2 font-mono">
                              <span>Năm QL: {taskMgmtYear}</span>
                              {rowYearLocked && (
                                <span className="inline-flex items-center gap-0.5 text-[#334155]">
                                  · <Lock className="w-2.5 h-2.5" /> Đã khóa
                                </span>
                              )}
                            </span>
                            {task.status === 'Tạm hoãn' && task.pauseReason && (
                              <span className="block text-[11px] text-[#64748B] truncate mt-0.5">
                                Lý do tạm hoãn: {task.pauseReason}
                              </span>
                            )}
                            {task.extensions.length > 0 && (
                              <span className="block text-[11px] text-[#B45309] mt-0.5">
                                Đã gia hạn {task.extensions.length} lần (Hạn gốc:{' '}
                                {formatDisplayDate(task.initialDueDate)})
                              </span>
                            )}
                            {(linkedExamsByTaskId.get(task.id)?.length || 0) > 0 && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const linked = linkedExamsByTaskId.get(task.id)!;
                                  openExamReminderDetail(linked[0].id);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] text-[#5C4033] hover:underline mt-0.5 mr-2"
                              >
                                <Link2 className="w-3 h-3 text-[#B8860B]" />
                                <span>
                                  {linkedExamsByTaskId.get(task.id)!.length} lịch thi liên kết
                                </span>
                              </span>
                            )}
                          </button>
                        </td>
                        <td className={`${densityRowPad} px-1.5 text-[11px] text-[#44403C] max-w-[105px]`}>
                          <span className="line-clamp-2">{domain?.name || 'Khác'}</span>
                        </td>
                        <td className={`${densityRowPad} px-1.5 font-mono text-[11px] tabular-nums text-[#57534E] whitespace-nowrap`}>
                          {formatDisplayDate(task.startDate)}
                        </td>
                        <td className={`${densityRowPad} px-1.5 whitespace-nowrap`}>
                          <span className="block font-mono text-[11px] tabular-nums font-medium text-[#3E2723]">
                            {formatDisplayDate(task.currentDueDate)}
                          </span>
                          <DeadlineStatusDisplay status={dl} />
                        </td>
                        <td className={`${densityRowPad} px-1.5`}>
                          <ProgressBar value={prog} status={task.status} />
                        </td>
                        <td className={`${densityRowPad} px-1.5 whitespace-nowrap`}>
                          <TaskStatusDisplay status={task.status} />
                        </td>
                        <td className={`${densityRowPad} px-1.5 whitespace-nowrap`}>
                          <PriorityDisplay priority={task.priority} />
                        </td>
                        <td className={`${densityRowPad} px-1.5 text-center font-mono text-[11px] tabular-nums text-[#3E2723] whitespace-nowrap`}>
                          {task.stages.length > 0
                            ? `${task.stages.filter((s) => s.status === 'Hoàn thành').length}/${
                                task.stages.length
                              }`
                            : '0'}
                        </td>
                        <td className={`${densityRowPad} pl-1.5 pr-3 whitespace-nowrap`}>
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task.id)}
                              className="px-1.5 py-1 text-[11px] font-medium border border-[#D6D3CD] rounded text-[#3E2723] hover:bg-[#F1F0EC]"
                            >
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              disabled={rowYearLocked}
                              onClick={() => onEditTask(task.id)}
                              aria-label={`Sửa công việc ${task.title}`}
                              title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Chỉnh sửa'}
                              className="p-1 border border-[#D6D3CD] rounded text-[#3E2723] hover:bg-[#F1F0EC] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={rowYearLocked}
                              onClick={() => setExtendTarget(task)}
                              aria-label={`Gia hạn công việc ${task.title}`}
                              title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Gia hạn thời gian'}
                              className="p-1 border border-[#D6D3CD] rounded text-[#B45309] hover:bg-[#FFFBEB] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <CalendarClock className="w-3 h-3" />
                            </button>
                            {task.status === 'Tạm hoãn' ? (
                              <button
                                type="button"
                                disabled={rowYearLocked}
                                onClick={() => resumeTask(task.id)}
                                aria-label={`Tiếp tục công việc ${task.title}`}
                                title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Tiếp tục thực hiện'}
                                className="p-1 border border-[#D6D3CD] rounded text-[#1D4ED8] hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <PlayCircle className="w-3 h-3" />
                              </button>
                            ) : (
                              task.status !== 'Hoàn thành' && (
                                <button
                                  type="button"
                                  disabled={rowYearLocked}
                                  onClick={() => setPauseTarget(task)}
                                  aria-label={`Tạm hoãn công việc ${task.title}`}
                                  title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Tạm hoãn'}
                                  className="p-1 border border-[#D6D3CD] rounded text-[#5C4033] hover:bg-[#F1F0EC] disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <PauseCircle className="w-3 h-3" />
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              disabled={rowYearLocked || duplicatingTaskId === task.id}
                              onClick={async () => {
                                if (duplicatingTaskId) return;
                                setDuplicatingTaskId(task.id);
                                try {
                                  await duplicateTask(task.id);
                                } finally {
                                  setDuplicatingTaskId(null);
                                }
                              }}
                              aria-label={`Nhân bản công việc ${task.title}`}
                              title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Nhân bản'}
                              className="p-1 border border-[#D6D3CD] rounded text-[#57534E] hover:bg-[#F1F0EC] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={rowYearLocked}
                              onClick={() => setDeleteTarget(task)}
                              aria-label={`Xóa công việc ${task.title}`}
                              title={rowYearLocked ? 'Năm quản lý đã khóa' : 'Xóa'}
                              className="p-1 border border-[#D6D3CD] rounded text-[#DC2626] hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredTasks.length > 0 && (
                <div
                  data-testid="tasks-pagination-controls"
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#E2E1DC] bg-[#FAF9F6] text-xs text-[#57534E]"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums">
                      Hiển thị {(safeListPage - 1) * listPageSize + 1}–
                      {Math.min(safeListPage * listPageSize, filteredTasks.length)} / {filteredTasks.length} công việc
                    </span>
                    <select
                      aria-label="Số công việc mỗi trang"
                      value={listPageSize}
                      onChange={(e) => setListPageSize(Number(e.target.value))}
                      className="px-2 py-1 text-xs bg-white border border-[#D6D3CD] rounded"
                    >
                      <option value={20}>20 / trang</option>
                      <option value={50}>50 / trang</option>
                      <option value={100}>100 / trang</option>
                    </select>
                  </div>
                  {listTotalPages > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeListPage <= 1}
                        onClick={() => setListPage((p) => Math.max(1, p - 1))}
                        aria-label="Trang công việc trước"
                        className="px-2.5 py-1 border border-[#D6D3CD] rounded bg-white hover:bg-[#F1F0EC] disabled:opacity-40"
                      >
                        Trước
                      </button>
                      <span className="font-mono tabular-nums px-2">
                        Trang {safeListPage}/{listTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeListPage >= listTotalPages}
                        onClick={() => setListPage((p) => Math.min(listTotalPages, p + 1))}
                        aria-label="Trang công việc tiếp theo"
                        className="px-2.5 py-1 border border-[#D6D3CD] rounded bg-white hover:bg-[#F1F0EC] disabled:opacity-40"
                      >
                        Sau
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* VIEW 2: KANBAN */}
      {currentViewMode === 'kanban' && (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {(['Chưa thực hiện', 'Đang thực hiện', 'Hoàn thành', 'Tạm hoãn'] as TaskStatus[]).map(
            (colStatus) => {
              const colTasks = filteredTasks.filter((t) =>
                colStatus === 'Đang thực hiện'
                  ? t.status === 'Đang thực hiện' || t.status === 'Chờ xử lý'
                  : t.status === colStatus
              );
              return (
                <div
                  key={colStatus}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleKanbanDrop(colStatus)}
                  className="bg-[#EFECE6]/70 border border-[#DCD8CF] rounded-xl p-3.5 flex flex-col gap-3 min-h-[420px]"
                >
                  <div className="flex items-center justify-between px-1">
                    <TaskStatusDisplay status={colStatus} />
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#5C4033]">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {colTasks.length === 0 ? (
                      <div className="border border-dashed border-[#D6D3CD] rounded-lg p-6 text-center text-xs text-[#78716C]">
                        Kéo thả công việc vào cột này
                      </div>
                    ) : (
                      colTasks.map((task) => {
                        const prog = calculateTaskProgress(task);
                        const dl = getDeadlineStatus(
                          task.currentDueDate,
                          task.status === 'Hoàn thành',
                          todayStr
                        );
                        const cardYearLocked = isYearLocked(
                          getTaskManagementYear(task),
                          state.managedYears
                        );
                        return (
                          <div
                            key={task.id}
                            draggable={!cardYearLocked}
                            onDragStart={() => {
                              if (!cardYearLocked) setDragTaskId(task.id);
                            }}
                            className={`bg-white border border-[#E2E1DC] rounded-lg p-3.5 space-y-2.5 transition-colors ${
                              cardYearLocked
                                ? 'cursor-default opacity-90'
                                : 'cursor-grab active:cursor-grabbing hover:border-[#B8860B]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                              <span className="font-mono font-semibold text-[#5C4033] inline-flex items-center gap-1">
                                {task.code}
                                {cardYearLocked && <Lock className="w-3 h-3 text-[#64748B]" />}
                              </span>
                              <PriorityDisplay priority={task.priority} />
                            </div>
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task.id)}
                              className="text-left block w-full text-xs font-semibold text-[#231F1D] hover:text-[#5C4033] hover:underline"
                            >
                              {task.title}
                            </button>
                            <ProgressBar value={prog} status={task.status} />
                            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                              <span className="font-mono tabular-nums text-[#57534E]">
                                {formatDisplayDate(task.currentDueDate)}
                              </span>
                              <DeadlineStatusDisplay status={dl} />
                            </div>
                            {(linkedExamsByTaskId.get(task.id)?.length || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  openExamReminderDetail(linkedExamsByTaskId.get(task.id)![0].id)
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-[#5C4033] hover:underline"
                              >
                                <Link2 className="w-3 h-3 text-[#B8860B]" />
                                <span>
                                  {linkedExamsByTaskId.get(task.id)!.length} lịch thi liên kết
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            }
          )}
        </section>
      )}

      {/* VIEW 3: TIMELINE / GANTT */}
      {currentViewMode === 'timeline' && (
        <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Dòng thời gian thực hiện &amp; Gia hạn (Gantt)
              </h3>
              <p className="text-xs text-[#64748B]">
                Hiển thị ngày bắt đầu, hạn ban đầu, phần thời gian gia hạn (vàng đồng) và tiến độ hoàn thành.
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-[#5C4033] inline-block rounded-xs" /> Kế hoạch gốc
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-[#D4AF37] inline-block rounded-xs" /> Thời gian gia hạn
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-[#15803D] inline-block rounded-xs" /> Đã hoàn thành
              </span>
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">Không có công việc nào để hiển thị.</p>
          ) : (
            <div className="min-w-[760px] space-y-3">
              {filteredTasks.map((task) => {
                const startOff = Math.max(
                  0,
                  diffDaysBetweenDates(timelineRange.minDate, task.startDate)
                );
                const origSpan = Math.max(
                  1,
                  diffDaysBetweenDates(task.startDate, task.initialDueDate) + 1
                );
                const currSpan = Math.max(
                  origSpan,
                  diffDaysBetweenDates(task.startDate, task.currentDueDate) + 1
                );
                const leftPct = (startOff / timelineRange.totalDays) * 100;
                const origWidthPct = (origSpan / timelineRange.totalDays) * 100;
                const currWidthPct = (currSpan / timelineRange.totalDays) * 100;
                const prog = calculateTaskProgress(task);

                return (
                  <div key={task.id} className="border border-[#EFECE6] rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => openTaskDetail(task.id)}
                        className="font-semibold text-[#231F1D] hover:text-[#5C4033] hover:underline text-left truncate"
                      >
                        <span className="font-mono text-[#6F4E37] mr-1.5">[{task.code}]</span>
                        {task.title}
                      </button>
                      <span className="font-mono text-[11px] tabular-nums text-[#57534E] shrink-0">
                        {formatDisplayDate(task.startDate)} → {formatDisplayDate(task.currentDueDate)} ({prog}%)
                      </span>
                    </div>

                    <div className="relative h-5 bg-[#F6F5F2] rounded overflow-hidden">
                      {/* Extension tail */}
                      {currWidthPct > origWidthPct && (
                        <div
                          className="absolute inset-y-1 bg-[#D4AF37]/60 rounded"
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.min(100 - leftPct, currWidthPct)}%`,
                          }}
                          title={`Gia hạn đến ${formatDisplayDate(task.currentDueDate)}`}
                        />
                      )}
                      {/* Base bar */}
                      <div
                        className="absolute inset-y-1 bg-[#DCD8CF] rounded overflow-hidden"
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.min(100 - leftPct, origWidthPct)}%`,
                        }}
                      >
                        <div
                          className={`h-full ${
                            task.status === 'Hoàn thành' ? 'bg-[#15803D]' : 'bg-[#5C4033]'
                          }`}
                          style={{ width: `${prog}%` }}
                        />
                      </div>
                    </div>

                    {task.stages.length > 0 && (
                      <div className="pl-4 space-y-1">
                        {task.stages.map((st) => {
                          const sStart = Math.max(
                            0,
                            diffDaysBetweenDates(timelineRange.minDate, st.startDate)
                          );
                          const sSpan = Math.max(
                            1,
                            diffDaysBetweenDates(st.startDate, st.currentDueDate) + 1
                          );
                          const sLeft = (sStart / timelineRange.totalDays) * 100;
                          const sWidth = (sSpan / timelineRange.totalDays) * 100;
                          return (
                            <div key={st.id} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                              <span className="col-span-4 truncate text-[#57534E]">
                                {st.order}. {st.title}
                              </span>
                              <div className="col-span-8 relative h-2.5 bg-[#F6F5F2] rounded">
                                <div
                                  className={`absolute inset-y-0 rounded ${
                                    st.status === 'Hoàn thành'
                                      ? 'bg-[#15803D]'
                                      : st.status === 'Tạm hoãn'
                                      ? 'bg-[#94A3B8]'
                                      : 'bg-[#1D4ED8]'
                                  }`}
                                  style={{
                                    left: `${sLeft}%`,
                                    width: `${Math.min(100 - sLeft, sWidth)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* VIEW 4: CALENDAR */}
      {currentViewMode === 'calendar' && (
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = new Date(calendarCursor);
                    if (calendarSubMode === 'month') next.setMonth(next.getMonth() - 1);
                    else if (calendarSubMode === 'week') next.setDate(next.getDate() - 7);
                    else {
                      const prevIso = addDaysToIsoDate(selectedCalendarDate, -1);
                      setSelectedCalendarDate(prevIso);
                      setCalendarCursor(
                        new Date(
                          Number(prevIso.slice(0, 4)),
                          Number(prevIso.slice(5, 7)) - 1,
                          Number(prevIso.slice(8, 10))
                        )
                      );
                      return;
                    }
                    setCalendarCursor(next);
                  }}
                  aria-label="Kỳ trước"
                  className="p-1.5 border border-[#D6D3CD] rounded-lg hover:bg-[#F6F5F2]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-display text-sm font-semibold text-[#3E2723] min-w-[140px] text-center">
                  Tháng {calendarCursor.getMonth() + 1} / {calendarCursor.getFullYear()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = new Date(calendarCursor);
                    if (calendarSubMode === 'month') next.setMonth(next.getMonth() + 1);
                    else if (calendarSubMode === 'week') next.setDate(next.getDate() + 7);
                    else {
                      const nextIso = addDaysToIsoDate(selectedCalendarDate, 1);
                      setSelectedCalendarDate(nextIso);
                      setCalendarCursor(
                        new Date(
                          Number(nextIso.slice(0, 4)),
                          Number(nextIso.slice(5, 7)) - 1,
                          Number(nextIso.slice(8, 10))
                        )
                      );
                      return;
                    }
                    setCalendarCursor(next);
                  }}
                  aria-label="Kỳ sau"
                  className="p-1.5 border border-[#D6D3CD] rounded-lg hover:bg-[#F6F5F2]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="inline-flex items-center p-1 bg-[#F1F0EC] rounded-lg border border-[#E2E1DC]">
                {(['day', 'week', 'month'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setCalendarSubMode(sub)}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      calendarSubMode === sub
                        ? 'bg-white text-[#3E2723] shadow-xs'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {sub === 'day' ? 'Ngày' : sub === 'week' ? 'Tuần' : 'Tháng'}
                  </button>
                ))}
              </div>
            </div>

            {calendarSubMode !== 'day' && (
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#64748B]">
                {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>
            )}

            <div
              className={`grid gap-1.5 ${
                calendarSubMode === 'day' ? 'grid-cols-1' : 'grid-cols-7'
              }`}
            >
              {calendarDays.map((cell) => {
                const dayEntries = inlineCalendarEntries.filter((e) => e.dueDate === cell.dateStr);
                const isSelected = selectedCalendarDate === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedCalendarDate(cell.dateStr)}
                    className={`min-h-[82px] p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[#5C4033] bg-[#FBF7EB]'
                        : cell.inMonth
                        ? 'border-[#E2E1DC] bg-white hover:bg-[#FAF9F6]'
                        : 'border-[#F1F0EC] bg-[#FAF9F6] opacity-50'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isToday ? 'text-[#B8860B]' : 'text-[#3E2723]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="space-y-0.5 w-full">
                      {dayEntries.slice(0, 3).map((entry) => {
                        const ds = getDomainStyle(entry.domainColorKey);
                        return (
                          <div
                            key={entry.id}
                            className={`text-[10px] truncate px-1 py-0.5 rounded border ${ds.surface} ${ds.border} text-[#3E2723]`}
                          >
                            {entry.entryType === 'stage' ? `CĐ${entry.stageOrder}` : 'CV'}: {entry.title}
                          </div>
                        );
                      })}
                      {dayEntries.length > 3 && (
                        <div className="text-[10px] text-[#64748B] font-mono">
                          +{dayEntries.length - 3} mục khác
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Day Detail Panel */}
          <div className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Thời hạn ngày {formatDisplayDate(selectedCalendarDate)}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Hiển thị thời hạn hoàn thành của công việc và các công đoạn thực tế
              </p>
            </div>

            <div className="space-y-3">
              {inlineCalendarEntries
                .filter((e) => e.dueDate === selectedCalendarDate)
                .map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => openTaskDetail(entry.task.id)}
                    className="w-full text-left p-3 rounded-lg border border-[#E2E1DC] hover:border-[#5C4033] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                      <span className="font-mono font-semibold text-[#5C4033]">
                        {entry.taskCode} ·{' '}
                        {entry.entryType === 'stage' ? `Công đoạn ${entry.stageOrder}` : 'Công việc'}
                      </span>
                      <span className="font-medium text-[#3E2723]">{entry.stateLabel}</span>
                    </div>
                    <p className="text-xs font-medium text-[#231F1D]">{entry.title}</p>
                    <p className="text-[11px] font-mono text-[#64748B]">
                      {entry.domainName} · Hạn: {formatDisplayDate(entry.dueDate)}
                    </p>
                  </button>
                ))}
              {inlineCalendarEntries.filter((e) => e.dueDate === selectedCalendarDate).length === 0 && (
                <p className="text-xs text-[#64748B] py-4 text-center border border-dashed border-[#DCD8CF] rounded-lg">
                  Không có công việc hoặc công đoạn đến hạn vào ngày này.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Action Modals */}
      {pauseTarget && (
        <PauseTaskModal
          open={Boolean(pauseTarget)}
          taskTitle={pauseTarget.title}
          currentProgress={calculateTaskProgress(pauseTarget)}
          onSubmit={(reason) => pauseTask(pauseTarget.id, reason)}
          onClose={() => setPauseTarget(null)}
        />
      )}

      {completeTarget && (
        <CompleteTaskModal
          open={Boolean(completeTarget)}
          taskTitle={completeTarget.title}
          onSubmit={(date) => completeTaskWithDate(completeTarget.id, date)}
          onClose={() => setCompleteTarget(null)}
        />
      )}

      {extendTarget && (
        <ExtensionModal
          open={Boolean(extendTarget)}
          targetTitle={extendTarget.title}
          initialDueDate={extendTarget.initialDueDate}
          currentDueDate={extendTarget.currentDueDate}
          onSubmit={(data) => extendTask(extendTarget.id, data)}
          onClose={() => setExtendTarget(null)}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa công việc"
        message={`Xác nhận xóa công việc "${deleteTarget?.title}" (${deleteTarget?.code})?`}
        confirmLabel="Xóa công việc"
        onConfirm={() => {
          if (deleteTarget) deleteTask(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />

      {activeDomain && (
        <DomainFormModal
          open={editDomainModalOpen}
          editingDomain={activeDomain}
          nextCode={activeDomain.code}
          onCreate={createDomain}
          onUpdate={updateDomain}
          onClose={() => setEditDomainModalOpen(false)}
        />
      )}
    </div>
  );
};
