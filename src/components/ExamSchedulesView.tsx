import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  History,
  Link2,
  List,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { ExamReminder, ExamScheduleViewMode } from '../types/work';
import {
  addDaysToIsoDate,
  doesDateMatchYearFilter,
  evaluateExamReminder,
  filterExamReminders,
  formatDisplayDate,
  formatDisplayDateTime,
  formatIsoDateLocal,
  getExamScheduleBucket,
  getTaskManagementYear,
  getVietnamIsoDateFromTimestamp,
  getVietnamTodayIso,
} from '../utils/workRules';
import { downloadExamScheduleExcelTemplate } from '../utils/examImport';
import { exportExamReminderIcs } from '../utils/exporters';
import { ConfirmModal, ExamReminderModal } from './ActionModals';
import { ExamImportModal } from './ExamImportModal';
import { SystemYearFilter } from './SystemYearFilter';
import { VietnameseDateInput } from './VietnameseDateInput';

type ExamListBucketTab = 'upcoming' | 'past' | 'history';

const STANDARD_FORMATS = [
  'Trắc nghiệm trực tuyến',
  'Tự luận',
  'Vấn đáp',
  'Thực hành',
  'Kết hợp',
];

export const ExamSchedulesView: React.FC = () => {
  const {
    state,
    selectedYear,
    setActiveNav,
    nowTick,
    createExamReminder,
    updateExamReminder,
    toggleExamReminderCompleted,
    deleteOrCancelExamReminder,
    importExamRemindersBatch,
    openExamReminderDetail,
    openTaskDetail,
  } = useWork();

  const todayStr = getVietnamTodayIso(nowTick);

  const [bucketTab, setBucketTab] = useState<ExamListBucketTab>('upcoming');
  const [viewMode, setViewMode] = useState<ExamScheduleViewMode>('list');
  const [calendarSubCursor, setCalendarSubCursor] = useState<Date>(() => {
    const t = getVietnamTodayIso();
    return new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayStr);

  // Filters
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Create / Edit / Import & Confirm Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExamReminder | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    reminder: ExamReminder;
    mode: 'cancel' | 'delete';
  } | null>(null);

  const examTasks = useMemo(
    () => state.tasks.filter((t) => t.domainId === 'domain-exam'),
    [state.tasks]
  );

  const taskMap = useMemo(
    () => new Map(state.tasks.map((t) => [t.id, t])),
    [state.tasks]
  );

  const formatOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_FORMATS);
    for (const rem of state.examReminders) {
      if (rem.examFormat?.trim()) set.add(rem.examFormat.trim());
    }
    return Array.from(set);
  }, [state.examReminders]);

  const yearScopedReminders = useMemo(
    () =>
      state.examReminders.filter((rem) =>
        doesDateMatchYearFilter(rem.examDate, selectedYear, state.managedYears)
      ),
    [state.examReminders, selectedYear, state.managedYears]
  );

  const metrics = useMemo(() => {
    let upcoming = 0;
    let alert24h = 0;
    let completed = 0;
    let cancelled = 0;

    for (const rem of yearScopedReminders) {
      if (rem.cancelled) {
        cancelled += 1;
      } else if (rem.completed) {
        completed += 1;
      } else {
        const ev = evaluateExamReminder(rem, nowTick);
        if (ev.isWithin24hWindow) alert24h += 1;
        if (!ev.isPast) upcoming += 1;
      }
    }
    return { upcoming, alert24h, completed, cancelled };
  }, [yearScopedReminders, nowTick]);

  const filteredReminders = useMemo(
    () =>
      filterExamReminders(yearScopedReminders, {
        search,
        examFormat: formatFilter,
        fromDate,
        toDate,
      }),
    [yearScopedReminders, search, formatFilter, fromDate, toDate]
  );

  const upcomingList = useMemo(
    () =>
      filteredReminders
        .filter((r) => getExamScheduleBucket(r, nowTick) === 'upcoming')
        .sort((a, b) =>
          `${a.examDate}T${a.startTime}`.localeCompare(`${b.examDate}T${b.startTime}`)
        ),
    [filteredReminders, nowTick]
  );

  const pastOrEndedList = useMemo(
    () =>
      filteredReminders
        .filter((r) => getExamScheduleBucket(r, nowTick) === 'past')
        .sort((a, b) =>
          `${b.examDate}T${b.startTime}`.localeCompare(`${a.examDate}T${a.startTime}`)
        ),
    [filteredReminders, nowTick]
  );

  const savedHistoryLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.activityLogs
      .filter((l) => l.actionType.startsWith('EXAM_REMINDER_'))
      .filter((l) => {
        if (selectedYear === null) return false;
        if (selectedYear !== 'ALL') {
          const linked = l.taskId ? taskMap.get(l.taskId) : undefined;
          if (linked) {
            if (getTaskManagementYear(linked) !== selectedYear) return false;
          } else if (
            !doesDateMatchYearFilter(
              getVietnamIsoDateFromTimestamp(l.timestamp),
              selectedYear,
              state.managedYears
            )
          ) {
            return false;
          }
        }
        if (!q) return true;
        return `${l.summary} ${l.details}`.toLowerCase().includes(q);
      });
  }, [state.activityLogs, search, selectedYear, taskMap, state.managedYears]);

  const activeItemsForView = bucketTab === 'past' ? pastOrEndedList : upcomingList;

  // Calendar grid generation (Day / Week / Month)
  const calendarDays = useMemo(() => {
    const y = calendarSubCursor.getFullYear();
    const m = calendarSubCursor.getMonth();
    if (viewMode === 'month') {
      const first = new Date(y, m, 1);
      const startWeekday = (first.getDay() + 6) % 7;
      const start = new Date(y, m, 1 - startWeekday);
      return Array.from({ length: 42 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return {
          dateStr: formatIsoDateLocal(d),
          inMonth: d.getMonth() === m,
          dayNum: d.getDate(),
        };
      });
    }
    if (viewMode === 'week') {
      const base = new Date(calendarSubCursor);
      const weekday = (base.getDay() + 6) % 7;
      const monday = new Date(base);
      monday.setDate(base.getDate() - weekday);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        return {
          dateStr: formatIsoDateLocal(d),
          inMonth: true,
          dayNum: d.getDate(),
        };
      });
    }
    return [
      {
        dateStr: selectedDay,
        inMonth: true,
        dayNum: Number(selectedDay.slice(8, 10)),
      },
    ];
  }, [calendarSubCursor, viewMode, selectedDay]);

  const shiftCalendar = (dir: -1 | 1) => {
    if (viewMode === 'day') {
      const nextIso = addDaysToIsoDate(selectedDay, dir);
      setSelectedDay(nextIso);
      setCalendarSubCursor(
        new Date(Number(nextIso.slice(0, 4)), Number(nextIso.slice(5, 7)) - 1, Number(nextIso.slice(8, 10)))
      );
      return;
    }
    const next = new Date(calendarSubCursor);
    if (viewMode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCalendarSubCursor(next);
  };

  const renderReminderRow = (rem: ExamReminder) => {
    const ev = evaluateExamReminder(rem, nowTick);
    const linkedTask = rem.linkedTaskId ? taskMap.get(rem.linkedTaskId) : undefined;

    return (
      <div
        key={rem.id}
        onClick={() => openExamReminderDetail(rem.id)}
        className={`p-4 hover:bg-[#FAF9F6] cursor-pointer transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          rem.cancelled ? 'opacity-65' : ''
        }`}
      >
        <div className="min-w-0 space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-[#FBF7EB] border border-[#EAD8A6] text-[#3E2723]">
              {rem.endTime ? `${rem.startTime}–${rem.endTime}` : rem.startTime} · {formatDisplayDate(rem.examDate)}
            </span>
            <h3 className="text-sm font-semibold text-[#231F1D]">{rem.title}</h3>
            {rem.examFormat && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F6F5F2] border border-[#DCD8CF] text-[#5C4033]">
                {rem.examFormat}
              </span>
            )}
            {rem.cancelled ? (
              <span className="text-[11px] font-semibold text-[#64748B]">· Đã hủy</span>
            ) : rem.completed ? (
              <span className="text-[11px] font-semibold text-[#15803D]">· Đã hoàn thành</span>
            ) : ev.isWithin24hWindow ? (
              <span className="text-[11px] font-semibold text-[#B45309]">
                · Nhắc trước 24h ({ev.remainingLabel})
              </span>
            ) : (
              <span className="text-[11px] text-[#64748B]">· {ev.remainingLabel}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534E]">
            {rem.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <span>{rem.location}</span>
              </span>
            )}
            {rem.proctor && (
              <span className="inline-flex items-center gap-1 text-[#3E2723] font-medium">
                <UserCheck className="w-3.5 h-3.5 text-[#B8860B] shrink-0" />
                <span>CB coi thi: {rem.proctor}</span>
              </span>
            )}
            {rem.notes && <span className="text-[#64748B]">{rem.notes}</span>}
          </div>

          {linkedTask && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openTaskDetail(linkedTask.id);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C4033] hover:underline"
              >
                <Link2 className="w-3 h-3 text-[#B8860B]" />
                <span>
                  Liên kết công việc: [{linkedTask.code}] {linkedTask.title}
                </span>
              </button>
            </div>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {!rem.cancelled && (
            <button
              type="button"
              onClick={() => toggleExamReminderCompleted(rem.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border ${
                rem.completed
                  ? 'border-[#D6D3CD] bg-white text-[#3E2723] hover:bg-[#F6F5F2]'
                  : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{rem.completed ? 'Mở lại' : 'Hoàn thành'}</span>
            </button>
          )}
          {!rem.cancelled && (
            <button
              type="button"
              onClick={() => exportExamReminderIcs(rem)}
              title="Xuất lịch .ics (nhắc trước 24h)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2]"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.ics</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditing(rem);
              setModalOpen(true);
            }}
            aria-label={`Chỉnh sửa lịch ${rem.title}`}
            className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          {!rem.cancelled && !rem.completed && (
            <button
              type="button"
              onClick={() => setConfirmTarget({ reminder: rem, mode: 'cancel' })}
              aria-label={`Hủy lịch ${rem.title}`}
              title="Hủy lịch thi (ngừng nhắc)"
              className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#B45309] hover:bg-[#FFFBEB]"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmTarget({ reminder: rem, mode: 'delete' })}
            aria-label={`Xóa lịch ${rem.title}`}
            className="p-1.5 border border-[#FECACA] rounded-lg text-[#DC2626] hover:bg-red-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Module Header & KPI Summary */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#B8860B]">
              <CalendarClock className="w-4 h-4" />
              <span>PHÂN HỆ KHẢO THÍ</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#3E2723]">
              Lịch tổ chức thi, coi thi
            </h2>
            <p className="text-xs text-[#64748B]">
              Quản lý độc lập các kỳ thi, ca coi thi, địa điểm, hình thức thi; tự động đồng bộ thông báo nhắc trước 24 giờ lên thanh tiêu đề.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <SystemYearFilter id="exam-schedules-year-select" label="Lọc năm:" />
            <button
              type="button"
              onClick={() => downloadExamScheduleExcelTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#D6D3CD] text-[#3E2723] rounded-lg hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#5C4033]" />
              <span>Tải file Excel mẫu</span>
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FBF7EB] border border-[#EAD8A6] text-[#3E2723] rounded-lg hover:bg-[#F5E9C8] whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#B8860B]" />
              <span>Nhập từ Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm lịch thi / coi thi</span>
            </button>
          </div>
        </div>

        {selectedYear === null && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FFFBEB] border border-[#F59E0B] text-xs text-[#92400E]"
          >
            <span>
              Chưa thiết lập Năm mặc định. Vui lòng thiết lập Năm mặc định trong Quản lý năm hoặc chọn năm tại bộ lọc để xem lịch thi.
            </span>
            <button
              type="button"
              onClick={() => setActiveNav('settings-years')}
              className="px-2.5 py-1 text-xs font-semibold bg-[#D97706] text-white rounded-md hover:bg-[#B45309]"
            >
              Mở Quản lý năm
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#EFECE6]">
          <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Lịch sắp diễn ra</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#3E2723]">
              {metrics.upcoming}
            </span>
          </div>
          <div className="bg-[#FBF7EB] border border-[#EAD8A6] rounded-lg p-3">
            <span className="text-[11px] text-[#92400E] block">Đang nhắc trước 24h</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#B45309]">
              {metrics.alert24h}
            </span>
          </div>
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-3">
            <span className="text-[11px] text-[#15803D] block">Đã hoàn thành</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#15803D]">
              {metrics.completed}
            </span>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
            <span className="text-[11px] text-[#64748B] block">Đã hủy</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#475569]">
              {metrics.cancelled}
            </span>
          </div>
        </div>
      </section>

      {/* Controls: Bucket Tabs + View Switcher + Filters */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Bucket Tabs */}
          <div className="inline-flex flex-wrap items-center p-1 bg-[#F1F0EC] rounded-lg border border-[#E2E1DC] gap-0.5">
            <button
              type="button"
              onClick={() => setBucketTab('upcoming')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                bucketTab === 'upcoming'
                  ? 'bg-white text-[#3E2723] shadow-xs'
                  : 'text-[#64748B] hover:text-[#3E2723]'
              }`}
            >
              Sắp diễn ra ({upcomingList.length})
            </button>
            <button
              type="button"
              onClick={() => setBucketTab('past')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                bucketTab === 'past'
                  ? 'bg-white text-[#3E2723] shadow-xs'
                  : 'text-[#64748B] hover:text-[#3E2723]'
              }`}
            >
              Đã qua / Hoàn thành / Hủy ({pastOrEndedList.length})
            </button>
            <button
              type="button"
              onClick={() => setBucketTab('history')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                bucketTab === 'history'
                  ? 'bg-white text-[#3E2723] shadow-xs'
                  : 'text-[#64748B] hover:text-[#3E2723]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Lịch sử thông báo đã lưu ({savedHistoryLogs.length})</span>
            </button>
          </div>

          {/* Calendar / List View Switcher */}
          {bucketTab !== 'history' && (
            <div className="inline-flex items-center p-1 bg-[#F1F0EC] rounded-lg border border-[#E2E1DC]">
              {(
                [
                  { id: 'day', label: 'Ngày', icon: <Clock className="w-3.5 h-3.5" /> },
                  { id: 'week', label: 'Tuần', icon: <CalendarDays className="w-3.5 h-3.5" /> },
                  { id: 'month', label: 'Tháng', icon: <Calendar className="w-3.5 h-3.5" /> },
                  { id: 'list', label: 'Danh sách', icon: <List className="w-3.5 h-3.5" /> },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === m.id
                      ? 'bg-white text-[#3E2723] shadow-xs'
                      : 'text-[#64748B] hover:text-[#3E2723]'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Search & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-[#F1F0EC]">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên kỳ thi, môn thi, địa điểm..."
              aria-label="Tìm kiếm lịch tổ chức thi"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
            />
          </div>

          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            aria-label="Lọc theo hình thức thi"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CF] rounded-lg"
          >
            <option value="ALL">Tất cả hình thức thi</option>
            {formatOptions.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt}
              </option>
            ))}
          </select>

          <VietnameseDateInput
            compact
            value={fromDate}
            onChange={setFromDate}
            placeholder="Từ ngày (dd/mm/yyyy)"
            ariaLabel="Từ ngày thi"
            title="Từ ngày thi (dd/mm/yyyy)"
          />

          <VietnameseDateInput
            compact
            value={toDate}
            onChange={setToDate}
            placeholder="Đến ngày (dd/mm/yyyy)"
            ariaLabel="Đến ngày thi"
            title="Đến ngày thi (dd/mm/yyyy)"
          />
        </div>

        {(search || formatFilter !== 'ALL' || fromDate || toDate) && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFormatFilter('ALL');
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

      {/* Main Content */}
      {bucketTab === 'history' ? (
        <section className="bg-white border border-[#E2E1DC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#EFECE6] bg-[#FAF9F6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#B8860B]" />
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Nhật ký &amp; Thông báo nhắc lịch thi đã lưu
              </h3>
            </div>
            <span className="font-mono text-xs text-[#64748B]">{savedHistoryLogs.length} bản ghi</span>
          </div>
          {savedHistoryLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Chưa có thông báo lịch thi nào được lưu phù hợp điều kiện tìm kiếm.
            </div>
          ) : (
            <ul className="divide-y divide-[#F1F0EC]">
              {savedHistoryLogs.map((log) => (
                <li key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-semibold text-[#3E2723]">{log.summary}</p>
                    <p className="text-xs text-[#57534E]">{log.details}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#78716C] tabular-nums shrink-0">
                    {formatDisplayDateTime(log.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : viewMode === 'list' ? (
        <section className="bg-white border border-[#E2E1DC] rounded-xl overflow-hidden">
          {activeItemsForView.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#64748B]">
                {bucketTab === 'upcoming'
                  ? 'Chưa có lịch tổ chức thi hoặc coi thi sắp diễn ra phù hợp bộ lọc.'
                  : 'Chưa có lịch thi đã qua, đã hoàn thành hoặc đã hủy.'}
              </p>
              {bucketTab === 'upcoming' && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm lịch thi / coi thi</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F0EC]">
              {activeItemsForView.map((rem) => renderReminderRow(rem))}
            </div>
          )}
        </section>
      ) : (
        /* DAY / WEEK / MONTH CALENDAR VIEWS */
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftCalendar(-1)}
                  aria-label="Kỳ trước"
                  className="p-1.5 border border-[#D6D3CD] rounded-lg hover:bg-[#F6F5F2]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-display text-sm font-semibold text-[#3E2723] min-w-[160px] text-center">
                  {viewMode === 'day'
                    ? `Ngày ${formatDisplayDate(selectedDay)}`
                    : `Tháng ${calendarSubCursor.getMonth() + 1} / ${calendarSubCursor.getFullYear()}`}
                </span>
                <button
                  type="button"
                  onClick={() => shiftCalendar(1)}
                  aria-label="Kỳ sau"
                  className="p-1.5 border border-[#D6D3CD] rounded-lg hover:bg-[#F6F5F2]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(todayStr);
                  setCalendarSubCursor(
                    new Date(
                      Number(todayStr.slice(0, 4)),
                      Number(todayStr.slice(5, 7)) - 1,
                      Number(todayStr.slice(8, 10))
                    )
                  );
                }}
                className="px-2.5 py-1 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                Hôm nay
              </button>
            </div>

            {viewMode !== 'day' && (
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#64748B]">
                {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>
            )}

            <div className={`grid gap-1.5 ${viewMode === 'day' ? 'grid-cols-1' : 'grid-cols-7'}`}>
              {calendarDays.map((cell) => {
                const dayItems = activeItemsForView.filter((r) => r.examDate === cell.dateStr);
                const isSelected = selectedDay === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateStr)}
                    className={`min-h-[86px] p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[#B8860B] bg-[#FBF7EB]'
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
                    <div className="space-y-1 w-full">
                      {dayItems.slice(0, viewMode === 'day' ? 10 : 2).map((ex) => (
                        <div
                          key={ex.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDay(cell.dateStr);
                            openExamReminderDetail(ex.id);
                          }}
                          className={`text-[10px] truncate px-1.5 py-0.5 rounded font-medium ${
                            ex.cancelled
                              ? 'bg-[#F1F5F9] text-[#64748B] line-through'
                              : ex.completed
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#F5E9C8] text-[#3E2723]'
                          }`}
                        >
                          {ex.startTime} {ex.title}
                        </div>
                      ))}
                      {viewMode !== 'day' && dayItems.length > 2 && (
                        <div className="text-[10px] font-mono text-[#64748B]">
                          +{dayItems.length - 2} lịch khác
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Selected Day Exam Schedules */}
          <div className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Lịch thi ngày {formatDisplayDate(selectedDay)}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Nhấn vào từng lịch thi để xem chi tiết, đánh dấu hoàn thành hoặc chỉnh sửa.
              </p>
            </div>

            <div className="space-y-2.5">
              {activeItemsForView.filter((r) => r.examDate === selectedDay).length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 border border-dashed border-[#DCD8CF] rounded-lg text-center">
                  Không có lịch tổ chức thi, coi thi trong ngày này.
                </p>
              ) : (
                activeItemsForView
                  .filter((r) => r.examDate === selectedDay)
                  .map((ex) => {
                    const ev = evaluateExamReminder(ex, nowTick);
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => openExamReminderDetail(ex.id)}
                        className="w-full text-left p-3 rounded-lg border border-[#EAD8A6] bg-[#FBF7EB] hover:border-[#B8860B] space-y-1 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-[#3E2723]">
                            {ex.endTime ? `${ex.startTime}–${ex.endTime}` : ex.startTime}
                          </span>
                          <span className="text-[#92400E] font-medium">
                            {ex.cancelled
                              ? 'Đã hủy'
                              : ex.completed
                              ? 'Đã hoàn thành'
                              : ev.remainingLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#231F1D]">{ex.title}</p>
                        {ex.examFormat && (
                          <p className="text-[11px] text-[#5C4033]">Hình thức: {ex.examFormat}</p>
                        )}
                        {ex.location && (
                          <p className="text-[11px] text-[#57534E] inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{ex.location}</span>
                          </p>
                        )}
                        {ex.proctor && (
                          <p className="text-[11px] text-[#3E2723]">CB coi thi: {ex.proctor}</p>
                        )}
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </section>
      )}

      <ExamReminderModal
        open={modalOpen}
        editingReminder={editing}
        examTasks={examTasks}
        onSave={(data) => {
          if (editing) updateExamReminder(editing.id, data);
          else createExamReminder(data);
        }}
        onClose={() => setModalOpen(false)}
      />

      <ExamImportModal
        open={importModalOpen}
        existingReminders={state.examReminders}
        examTasks={examTasks}
        onConfirmImport={(plan, importedFileName) =>
          importExamRemindersBatch(plan, importedFileName)
        }
        onClose={() => setImportModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.mode === 'cancel' ? 'Hủy lịch thi / coi thi' : 'Xóa lịch thi / coi thi'}
        message={
          confirmTarget?.mode === 'cancel'
            ? `Xác nhận hủy lịch "${confirmTarget.reminder.title}"? Hệ thống sẽ ngừng hiển thị nhắc lịch trên thanh tiêu đề nhưng vẫn giữ lại trong lịch sử.`
            : `Xác nhận xóa lịch "${confirmTarget?.reminder.title}" khỏi danh sách? Công việc Khảo thí liên kết (nếu có) vẫn được giữ nguyên.`
        }
        confirmLabel={confirmTarget?.mode === 'cancel' ? 'Xác nhận hủy' : 'Xóa lịch'}
        onConfirm={() => {
          if (confirmTarget) {
            deleteOrCancelExamReminder(confirmTarget.reminder.id, confirmTarget.mode);
          }
        }}
        onClose={() => setConfirmTarget(null)}
      />
    </div>
  );
};
