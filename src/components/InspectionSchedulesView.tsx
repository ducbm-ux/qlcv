import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Building2,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  History,
  Link2,
  List,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { InspectionReminder, InspectionScheduleViewMode } from '../types/work';
import {
  addDaysToIsoDate,
  doesDateMatchYearFilter,
  evaluateInspectionReminder,
  filterInspectionReminders,
  formatDisplayDate,
  formatDisplayDateTime,
  formatIsoDateLocal,
  getInspectionScheduleBucket,
  getTaskManagementYear,
  getVietnamIsoDateFromTimestamp,
  getVietnamTodayIso,
} from '../utils/workRules';
import { exportInspectionReminderIcs } from '../utils/exporters';
import { ConfirmModal, InspectionReminderModal } from './ActionModals';
import { SystemYearFilter } from './SystemYearFilter';
import { VietnameseDateInput } from './VietnameseDateInput';

type InspectionListBucketTab = 'upcoming' | 'past' | 'history';

export const InspectionSchedulesView: React.FC = () => {
  const {
    state,
    selectedYear,
    setActiveNav,
    nowTick,
    createInspectionReminder,
    updateInspectionReminder,
    toggleInspectionReminderCompleted,
    deleteOrCancelInspectionReminder,
    openInspectionReminderDetail,
    openTaskDetail,
  } = useWork();

  const todayStr = getVietnamTodayIso(nowTick);

  const [bucketTab, setBucketTab] = useState<InspectionListBucketTab>('upcoming');
  const [viewMode, setViewMode] = useState<InspectionScheduleViewMode>('list');
  const [calendarSubCursor, setCalendarSubCursor] = useState<Date>(() => {
    const t = getVietnamTodayIso();
    return new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayStr);

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InspectionReminder | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    reminder: InspectionReminder;
    mode: 'cancel' | 'delete';
  } | null>(null);

  const inspectionTasks = useMemo(
    () => state.tasks.filter((t) => t.domainId === 'domain-inspect'),
    [state.tasks]
  );

  const taskMap = useMemo(
    () => new Map(state.tasks.map((t) => [t.id, t])),
    [state.tasks]
  );

  const yearScopedReminders = useMemo(
    () =>
      (state.inspectionReminders || []).filter((rem) =>
        doesDateMatchYearFilter(rem.inspectionDate, selectedYear, state.managedYears)
      ),
    [state.inspectionReminders, selectedYear, state.managedYears]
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
        const ev = evaluateInspectionReminder(rem, nowTick);
        if (ev.isWithin24hWindow) alert24h += 1;
        if (!ev.isPast) upcoming += 1;
      }
    }
    return { upcoming, alert24h, completed, cancelled };
  }, [yearScopedReminders, nowTick]);

  const filteredReminders = useMemo(
    () =>
      filterInspectionReminders(yearScopedReminders, {
        search,
        fromDate,
        toDate,
      }),
    [yearScopedReminders, search, fromDate, toDate]
  );

  const upcomingList = useMemo(
    () =>
      filteredReminders
        .filter((r) => getInspectionScheduleBucket(r, nowTick) === 'upcoming')
        .sort((a, b) =>
          `${a.inspectionDate}T${a.startTime}`.localeCompare(`${b.inspectionDate}T${b.startTime}`)
        ),
    [filteredReminders, nowTick]
  );

  const pastOrEndedList = useMemo(
    () =>
      filteredReminders
        .filter((r) => getInspectionScheduleBucket(r, nowTick) === 'past')
        .sort((a, b) =>
          `${b.inspectionDate}T${b.startTime}`.localeCompare(`${a.inspectionDate}T${a.startTime}`)
        ),
    [filteredReminders, nowTick]
  );

  const savedHistoryLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.activityLogs
      .filter((l) => l.actionType.startsWith('INSPECTION_REMINDER_'))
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

  const renderReminderRow = (rem: InspectionReminder) => {
    const ev = evaluateInspectionReminder(rem, nowTick);
    const linkedTask = rem.linkedTaskId ? taskMap.get(rem.linkedTaskId) : undefined;

    return (
      <div
        key={rem.id}
        onClick={() => openInspectionReminderDetail(rem.id)}
        className={`p-4 hover:bg-[#FAF9F6] cursor-pointer transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          rem.cancelled ? 'opacity-65' : ''
        }`}
      >
        <div className="min-w-0 space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#730202]">
              {rem.endTime ? `${rem.startTime}–${rem.endTime}` : rem.startTime} ·{' '}
              {formatDisplayDate(rem.inspectionDate)}
            </span>
            <h3 className="text-sm font-semibold text-[#231F1D]">{rem.title}</h3>
            {rem.cancelled ? (
              <span className="text-[11px] font-semibold text-[#64748B]">· Đã hủy</span>
            ) : rem.completed ? (
              <span className="text-[11px] font-semibold text-[#15803D]">· Đã hoàn thành</span>
            ) : ev.isWithin24hWindow ? (
              <span className="text-[11px] font-semibold text-[#DC2626]">
                · Nhắc trước 24h ({ev.remainingLabel})
              </span>
            ) : (
              <span className="text-[11px] text-[#64748B]">· {ev.remainingLabel}</span>
            )}
          </div>

          {rem.content && (
            <p className="text-xs text-[#44403C] leading-relaxed">{rem.content}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534E]">
            {rem.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <span>{rem.location}</span>
              </span>
            )}
            {rem.inspectedUnit && (
              <span className="inline-flex items-center gap-1 text-[#3E2723] font-medium">
                <Building2 className="w-3.5 h-3.5 text-[#730202] shrink-0" />
                <span>Đơn vị: {rem.inspectedUnit}</span>
              </span>
            )}
            {rem.participants && (
              <span className="inline-flex items-center gap-1 text-[#3E2723]">
                <Users className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <span>Thành phần: {rem.participants}</span>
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
              onClick={() => toggleInspectionReminderCompleted(rem.id)}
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
              onClick={() => exportInspectionReminderIcs(rem)}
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
            aria-label={`Chỉnh sửa lịch thanh tra ${rem.title}`}
            className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          {!rem.cancelled && !rem.completed && (
            <button
              type="button"
              onClick={() => setConfirmTarget({ reminder: rem, mode: 'cancel' })}
              aria-label={`Hủy lịch thanh tra ${rem.title}`}
              title="Hủy lịch thanh tra (ngừng nhắc)"
              className="p-1.5 border border-[#D6D3CD] rounded-lg text-[#B45309] hover:bg-[#FFFBEB]"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmTarget({ reminder: rem, mode: 'delete' })}
            aria-label={`Xóa lịch thanh tra ${rem.title}`}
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
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#730202]">
              <ShieldAlert className="w-4 h-4" />
              <span>PHÂN HỆ THANH TRA</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#3E2723]">Lịch thanh tra</h2>
            <p className="text-xs text-[#64748B]">
              Quản lý các cuộc thanh tra, kiểm tra, đơn vị được thanh tra và thành phần tham gia; tự động đồng bộ thông báo nhắc trước 24 giờ lên thanh tiêu đề.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <SystemYearFilter id="inspection-schedules-year-select" label="Lọc năm:" />
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#730202] text-white rounded-lg hover:bg-[#560101] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm lịch thanh tra</span>
            </button>
          </div>
        </div>

        {selectedYear === null && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FFFBEB] border border-[#F59E0B] text-xs text-[#92400E]"
          >
            <span>
              Chưa thiết lập Năm mặc định. Vui lòng thiết lập Năm mặc định trong Quản lý năm hoặc chọn năm tại bộ lọc để xem lịch thanh tra.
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
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3">
            <span className="text-[11px] text-[#991B1B] block">Đang nhắc trước 24h</span>
            <span className="font-mono text-xl font-bold tabular-nums text-[#DC2626]">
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

      {/* Controls */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[#F1F0EC]">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên cuộc thanh tra, nội dung, đơn vị, địa điểm..."
              aria-label="Tìm kiếm lịch thanh tra"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
            />
          </div>

          <VietnameseDateInput
            compact
            value={fromDate}
            onChange={setFromDate}
            placeholder="Từ ngày (dd/mm/yyyy)"
            ariaLabel="Từ ngày thanh tra"
            title="Từ ngày thanh tra (dd/mm/yyyy)"
          />

          <VietnameseDateInput
            compact
            value={toDate}
            onChange={setToDate}
            placeholder="Đến ngày (dd/mm/yyyy)"
            ariaLabel="Đến ngày thanh tra"
            title="Đến ngày thanh tra (dd/mm/yyyy)"
          />
        </div>

        {(search || fromDate || toDate) && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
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
              <BellRing className="w-4 h-4 text-[#730202]" />
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Nhật ký &amp; Thông báo nhắc lịch thanh tra đã lưu
              </h3>
            </div>
            <span className="font-mono text-xs text-[#64748B]">{savedHistoryLogs.length} bản ghi</span>
          </div>
          {savedHistoryLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Chưa có thông báo lịch thanh tra nào được lưu phù hợp điều kiện tìm kiếm.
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
                  ? 'Chưa có lịch thanh tra sắp diễn ra phù hợp bộ lọc.'
                  : 'Chưa có lịch thanh tra đã qua, đã hoàn thành hoặc đã hủy.'}
              </p>
              {bucketTab === 'upcoming' && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#730202] text-white rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm lịch thanh tra</span>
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
                const dayItems = activeItemsForView.filter((r) => r.inspectionDate === cell.dateStr);
                const isSelected = selectedDay === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateStr)}
                    className={`min-h-[86px] p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[#730202] bg-[#FEF2F2]'
                        : cell.inMonth
                        ? 'border-[#E2E1DC] bg-white hover:bg-[#FAF9F6]'
                        : 'border-[#F1F0EC] bg-[#FAF9F6] opacity-50'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isToday ? 'text-[#730202]' : 'text-[#3E2723]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="space-y-1 w-full">
                      {dayItems.slice(0, viewMode === 'day' ? 10 : 2).map((insp) => (
                        <div
                          key={insp.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDay(cell.dateStr);
                            openInspectionReminderDetail(insp.id);
                          }}
                          className={`text-[10px] truncate px-1.5 py-0.5 rounded font-medium ${
                            insp.cancelled
                              ? 'bg-[#F1F5F9] text-[#64748B] line-through'
                              : insp.completed
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#FECACA] text-[#730202]'
                          }`}
                        >
                          {insp.startTime} {insp.title}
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

          <div className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                Lịch thanh tra ngày {formatDisplayDate(selectedDay)}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Nhấn vào từng lịch thanh tra để xem chi tiết, đánh dấu hoàn thành hoặc chỉnh sửa.
              </p>
            </div>

            <div className="space-y-2.5">
              {activeItemsForView.filter((r) => r.inspectionDate === selectedDay).length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 border border-dashed border-[#DCD8CF] rounded-lg text-center">
                  Không có lịch thanh tra trong ngày này.
                </p>
              ) : (
                activeItemsForView
                  .filter((r) => r.inspectionDate === selectedDay)
                  .map((insp) => {
                    const ev = evaluateInspectionReminder(insp, nowTick);
                    return (
                      <button
                        key={insp.id}
                        type="button"
                        onClick={() => openInspectionReminderDetail(insp.id)}
                        className="w-full text-left p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:border-[#730202] space-y-1 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-[#730202]">
                            {insp.endTime ? `${insp.startTime}–${insp.endTime}` : insp.startTime}
                          </span>
                          <span className="text-[#991B1B] font-medium">
                            {insp.cancelled
                              ? 'Đã hủy'
                              : insp.completed
                              ? 'Đã hoàn thành'
                              : ev.remainingLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#231F1D]">{insp.title}</p>
                        {insp.inspectedUnit && (
                          <p className="text-[11px] text-[#5C4033]">Đơn vị: {insp.inspectedUnit}</p>
                        )}
                        {insp.location && (
                          <p className="text-[11px] text-[#57534E] inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{insp.location}</span>
                          </p>
                        )}
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </section>
      )}

      <InspectionReminderModal
        open={modalOpen}
        editingReminder={editing}
        inspectionTasks={inspectionTasks}
        onSave={(data) => {
          if (editing) updateInspectionReminder(editing.id, data);
          else createInspectionReminder(data);
        }}
        onClose={() => setModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.mode === 'cancel' ? 'Hủy lịch thanh tra' : 'Xóa lịch thanh tra'}
        message={
          confirmTarget?.mode === 'cancel'
            ? `Xác nhận hủy lịch "${confirmTarget.reminder.title}"? Hệ thống sẽ ngừng hiển thị nhắc lịch trên thanh tiêu đề nhưng vẫn giữ lại trong lịch sử.`
            : `Xác nhận xóa lịch "${confirmTarget?.reminder.title}" khỏi danh sách? Công việc Thanh tra liên kết (nếu có) vẫn được giữ nguyên.`
        }
        confirmLabel={confirmTarget?.mode === 'cancel' ? 'Xác nhận hủy' : 'Xóa lịch'}
        onConfirm={() => {
          if (confirmTarget) {
            deleteOrCancelInspectionReminder(confirmTarget.reminder.id, confirmTarget.mode);
          }
        }}
        onClose={() => setConfirmTarget(null)}
      />
    </div>
  );
};
