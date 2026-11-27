import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  History,
  Hourglass,
  ListChecks,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { TodayWorkGroupKey, TodayWorkItem, TodayWorkSortKey } from '../types/work';
import {
  checkSequentialStageWarning,
  computeTodayWorkGroups,
  doesDateMatchYearFilter,
  formatDisplayDate,
  formatDisplayDateTime,
  getActiveHeaderExamReminders,
  getTaskManagementYear,
  isYearLocked,
} from '../utils/workRules';
import { PriorityDisplay, TaskStatusDisplay } from './StatusBadge';
import { ConfirmModal } from './ActionModals';
import { SystemYearFilter } from './SystemYearFilter';

interface GroupMeta {
  key: TodayWorkGroupKey;
  label: string;
  subtitle: string;
  emptyText: string;
  accentTextClass: string;
  headerBgClass: string;
  icon: React.ReactNode;
}

const GROUP_DEFINITIONS: GroupMeta[] = [
  {
    key: 'today',
    label: 'a) Công việc cần thực hiện hôm nay',
    subtitle: 'Các công việc chính và công đoạn có hạn hoàn thành trong ngày hôm nay (giờ Việt Nam UTC+7).',
    emptyText: 'Hôm nay chưa có công việc hoặc công đoạn nào đến hạn phải hoàn thành.',
    accentTextClass: 'text-[#B8860B]',
    headerBgClass: 'bg-[#FBF7EB]',
    icon: <CalendarClock className="w-4 h-4 text-[#B8860B] shrink-0" />,
  },
  {
    key: 'due_soon_2d',
    label: 'b) Công việc sắp đến hạn trong 02 ngày tới',
    subtitle: 'Cảnh báo các công việc và công đoạn có hạn từ ngày mai đến hết ngày kế tiếp để chủ động xử lý.',
    emptyText: 'Không có công việc hoặc công đoạn nào sắp đến hạn trong 02 ngày tới.',
    accentTextClass: 'text-[#B45309]',
    headerBgClass: 'bg-[#FFFBEB]',
    icon: <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />,
  },
  {
    key: 'overdue',
    label: 'c) Công việc đã quá hạn',
    subtitle: 'Các công việc chưa hoàn thành đã vượt quá hạn hiện tại (tính theo mốc gia hạn mới nhất nếu có).',
    emptyText: 'Tuyệt vời — hiện không có công việc nào bị quá hạn trong phạm vi đang lọc.',
    accentTextClass: 'text-[#DC2626]',
    headerBgClass: 'bg-[#FEF2F2]',
    icon: <Clock className="w-4 h-4 text-[#DC2626] shrink-0" />,
  },
  {
    key: 'pending',
    label: 'd) Công việc đang chờ xử lý',
    subtitle: 'Các công việc đang ở trạng thái Chờ xử lý kèm lý do chờ, thời điểm bắt đầu chờ và ghi chú liên quan.',
    emptyText: 'Không có công việc nào đang ở trạng thái Chờ xử lý.',
    accentTextClass: 'text-[#92400E]',
    headerBgClass: 'bg-[#FAF9F6]',
    icon: <Hourglass className="w-4 h-4 text-[#B45309] shrink-0" />,
  },
  {
    key: 'recently_updated',
    label: 'e) Công việc vừa được cập nhật (07 ngày gần nhất)',
    subtitle: 'Các công việc có cập nhật nội dung, trạng thái, gia hạn, công đoạn hoặc nhật ký trong 07 ngày qua.',
    emptyText: 'Chưa có công việc nào được cập nhật trong 07 ngày gần nhất.',
    accentTextClass: 'text-[#5C4033]',
    headerBgClass: 'bg-[#F8F7F4]',
    icon: <History className="w-4 h-4 text-[#5C4033] shrink-0" />,
  },
];

export const TodayWorkPanel: React.FC = () => {
  const {
    state,
    selectedYear,
    nowTick,
    setActiveNav,
    openTaskDetail,
    openExamReminderDetail,
    completeTaskWithDate,
    updateStage,
    pushToast,
  } = useWork();

  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<TodayWorkSortKey>('default');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<TodayWorkGroupKey, boolean>>({
    today: false,
    due_soon_2d: false,
    overdue: false,
    pending: false,
    recently_updated: false,
  });

  const [pendingStageSeqConfirm, setPendingStageSeqConfirm] = useState<{
    taskId: string;
    stageId: string;
    stageTitle: string;
    warningText: string;
  } | null>(null);

  const domainMap = useMemo(
    () => new Map(state.domains.map((d) => [d.id, d])),
    [state.domains]
  );

  const grouped = useMemo(
    () =>
      computeTodayWorkGroups(state.tasks, selectedYear, nowTick, {
        domainFilter,
        sortBy,
        activityLogs: state.activityLogs,
        recentWindowDays: 7,
      }),
    [state.tasks, state.activityLogs, selectedYear, domainFilter, sortBy, nowTick]
  );

  const activeExamAlerts = useMemo(
    () =>
      getActiveHeaderExamReminders(state.examReminders, nowTick).filter((ev) =>
        doesDateMatchYearFilter(ev.reminder.examDate, selectedYear, state.managedYears)
      ),
    [state.examReminders, nowTick, selectedYear, state.managedYears]
  );

  const totalActionable = useMemo(() => {
    const uniqueIds = new Set<string>();
    for (const meta of GROUP_DEFINITIONS) {
      for (const item of grouped[meta.key]) {
        uniqueIds.add(item.task.id);
      }
    }
    return uniqueIds.size;
  }, [grouped]);

  const allExpanded = useMemo(
    () => GROUP_DEFINITIONS.every((g) => !collapsedGroups[g.key]),
    [collapsedGroups]
  );

  const toggleGroup = (key: TodayWorkGroupKey) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllGroups = () => {
    const nextCollapsed = allExpanded;
    setCollapsedGroups({
      today: nextCollapsed,
      due_soon_2d: nextCollapsed,
      overdue: nextCollapsed,
      pending: nextCollapsed,
      recently_updated: nextCollapsed,
    });
  };

  const handleQuickComplete = (e: React.MouseEvent, item: TodayWorkItem) => {
    e.stopPropagation();
    const taskYear = getTaskManagementYear(item.task);
    if (isYearLocked(taskYear, state.managedYears)) {
      pushToast(
        'error',
        `Năm quản lý ${taskYear} đang Đã khóa. Không thể cập nhật nhanh công việc.`
      );
      return;
    }

    if (item.relatedStage && item.relatedStage.status !== 'Hoàn thành') {
      const warning = checkSequentialStageWarning(item.task.stages, item.relatedStage.id);
      if (warning) {
        setPendingStageSeqConfirm({
          taskId: item.task.id,
          stageId: item.relatedStage.id,
          stageTitle: item.relatedStage.title,
          warningText: warning,
        });
        return;
      }
      updateStage(item.task.id, item.relatedStage.id, {
        status: 'Hoàn thành',
        actualCompletedDate: grouped.todayVn,
      });
      pushToast(
        'success',
        `Đã hoàn thành công đoạn "${item.relatedStage.title}" của [${item.task.code}].`
      );
      return;
    }

    completeTaskWithDate(item.task.id, grouped.todayVn);
  };

  const renderDeltaSummary = (item: TodayWorkItem): { text: string; className: string } => {
    if (item.daysDelta < 0) {
      return {
        text: `Quá hạn ${Math.abs(item.daysDelta)} ngày`,
        className: 'text-[#DC2626] font-semibold',
      };
    }
    if (item.daysDelta === 0) {
      return {
        text: 'Đến hạn hôm nay',
        className: 'text-[#B8860B] font-semibold',
      };
    }
    if (item.daysDelta <= 2) {
      return {
        text: `Còn ${item.daysDelta} ngày (Sắp đến hạn)`,
        className: 'text-[#D97706] font-semibold',
      };
    }
    return {
      text: `Còn ${item.daysDelta} ngày`,
      className: 'text-[#57534E]',
    };
  };

  return (
    <section
      aria-label="Công việc cần xử lý"
      className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-[#EFECE6]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <ListChecks className="w-4 h-4 text-[#5C4033] shrink-0" />
            <h2 className="font-display text-base font-bold text-[#3E2723]">
              Công việc cần xử lý
            </h2>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#5C4033] bg-[#FBF7EB] border border-[#EAD8A6] px-2 py-0.5 rounded">
              {totalActionable} công việc
            </span>
          </div>
          <p className="text-xs text-[#64748B] mt-1">
            Hôm nay (giờ Việt Nam UTC+7):{' '}
            <strong className="font-mono text-[#3E2723] tabular-nums">
              {formatDisplayDate(grouped.todayVn)}
            </strong>{' '}
            · Tự động cập nhật theo thay đổi công việc và công đoạn (không hiển thị công việc đã hoàn thành).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SystemYearFilter id="today-panel-year-select" label="Lọc năm:" />

          <label
            htmlFor="today-panel-domain-filter"
            className="inline-flex items-center gap-1.5 text-xs text-[#3E2723]"
          >
            <Filter className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
            <span className="sr-only">Lọc theo mảng công việc</span>
            <select
              id="today-panel-domain-filter"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#D6D3CD] rounded-lg text-[#3E2723]"
            >
              <option value="ALL">Tất cả mảng công việc</option>
              {state.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} – {d.name}
                </option>
              ))}
            </select>
          </label>

          <label
            htmlFor="today-panel-sort"
            className="inline-flex items-center gap-1.5 text-xs text-[#3E2723]"
          >
            <span className="text-[#64748B] whitespace-nowrap">Sắp xếp:</span>
            <select
              id="today-panel-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TodayWorkSortKey)}
              className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#D6D3CD] rounded-lg text-[#3E2723]"
            >
              <option value="default">Ưu tiên theo từng nhóm</option>
              <option value="dueDate">Thời hạn hoàn thành</option>
              <option value="priority">Mức độ ưu tiên</option>
              <option value="updatedAt">Cập nhật gần nhất</option>
            </select>
          </label>

          <button
            type="button"
            onClick={toggleAllGroups}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
          >
            {allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}
          </button>
        </div>
      </div>

      {selectedYear === null && (
        <div
          role="status"
          className="bg-[#FFFBEB] border border-[#F59E0B] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#92400E]"
        >
          <span>
            Chưa thiết lập Năm mặc định. Vui lòng thiết lập Năm mặc định trong Quản lý năm hoặc chọn năm tại bộ lọc để hiển thị công việc cần xử lý.
          </span>
          <button
            type="button"
            onClick={() => setActiveNav('settings-years')}
            className="px-2.5 py-1 text-xs font-semibold bg-[#D97706] text-white rounded-md hover:bg-[#B45309] whitespace-nowrap"
          >
            Mở Quản lý năm
          </button>
        </div>
      )}

      {/* Synced 24h Exam Schedule Awareness Strip */}
      {activeExamAlerts.length > 0 && (
        <div className="bg-[#FBF7EB] border border-[#EAD8A6] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <BellRing className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1 text-xs">
              <p className="font-semibold text-[#3E2723]">
                Lịch tổ chức thi / coi thi cần chú ý trong 24 giờ tới ({activeExamAlerts.length})
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {activeExamAlerts.map((ev) => (
                  <button
                    key={ev.reminder.id}
                    type="button"
                    onClick={() => openExamReminderDetail(ev.reminder.id)}
                    className="text-left text-[#5C4033] hover:underline font-medium"
                  >
                    {ev.reminder.startTime} ({formatDisplayDate(ev.reminder.examDate)}) ·{' '}
                    {ev.reminder.title}
                    {ev.reminder.location ? ` – ${ev.reminder.location}` : ''}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('exam-schedules')}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
          >
            Xem toàn bộ lịch thi
          </button>
        </div>
      )}

      {/* 05 Priority Groups */}
      <div className="space-y-3">
        {GROUP_DEFINITIONS.map((meta) => {
          const items = grouped[meta.key];
          const isCollapsed = collapsedGroups[meta.key];
          return (
            <div
              key={meta.key}
              className="border border-[#E2E1DC] rounded-xl overflow-hidden bg-white"
            >
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(meta.key)}
                className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors hover:brightness-[0.98] ${meta.headerBgClass}`}
              >
                <div className="min-w-0 flex items-start gap-2.5">
                  <span className="mt-0.5">{meta.icon}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`font-display text-sm font-bold ${meta.accentTextClass}`}>
                        {meta.label}
                      </h3>
                      <span className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-white border border-[#DCD8CF] text-[#3E2723]">
                        {items.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                      {meta.subtitle}
                    </p>
                  </div>
                </div>
                <span className="text-[#5C4033] shrink-0">
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {!isCollapsed && (
                <div className="border-t border-[#EFECE6]">
                  {items.length === 0 ? (
                    <p className="px-4 py-4 text-xs text-[#64748B] italic">{meta.emptyText}</p>
                  ) : (
                    <ul className="divide-y divide-[#F1F0EC]">
                      {items.map((item) => {
                        const domain = domainMap.get(item.task.domainId);
                        const locked = isYearLocked(
                          getTaskManagementYear(item.task),
                          state.managedYears
                        );
                        const deltaInfo = renderDeltaSummary(item);
                        const hasStageAction =
                          Boolean(item.relatedStage) &&
                          item.relatedStage!.status !== 'Hoàn thành';

                        return (
                          <li key={`${meta.key}-${item.task.id}`}>
                            <div
                              onClick={() => openTaskDetail(item.task.id)}
                              className="px-4 py-3 hover:bg-[#FAF9F6] cursor-pointer transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1.5 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="font-mono text-xs font-semibold text-[#5C4033]">
                                    [{item.task.code}]
                                  </span>
                                  <span className="text-xs font-semibold text-[#231F1D]">
                                    {item.task.title}
                                  </span>
                                  {meta.key === 'due_soon_2d' && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] bg-[#FEF3C7] border border-[#FCD34D] px-1.5 py-0.5 rounded">
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>Cảnh báo sắp đến hạn</span>
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#57534E]">
                                  <span className="font-medium text-[#3E2723]">
                                    {domain?.name || 'Khác'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  {item.relatedStage ? (
                                    <span>
                                      Công đoạn:{' '}
                                      <strong className="text-[#3E2723]">
                                        Bước {item.relatedStage.order} – {item.relatedStage.title}
                                      </strong>
                                      {item.matchedStagesCount > 1 && (
                                        <span className="text-[#78716C]">
                                          {' '}
                                          (+{item.matchedStagesCount - 1} công đoạn khác)
                                        </span>
                                      )}
                                    </span>
                                  ) : (
                                    <span>Công việc tổng thể</span>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-[#3E2723]">
                                    Hạn: {formatDisplayDate(item.dueDate)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className={deltaInfo.className}>{deltaInfo.text}</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                                  <PriorityDisplay priority={item.task.priority} />
                                  <span aria-hidden="true" className="text-[#A8A29E]">
                                    ·
                                  </span>
                                  <TaskStatusDisplay status={item.task.status} />
                                  <span aria-hidden="true" className="text-[#A8A29E]">
                                    ·
                                  </span>
                                  <span className="text-[#64748B] font-mono tabular-nums">
                                    Cập nhật: {formatDisplayDateTime(item.task.updatedAt)}
                                  </span>
                                </div>

                                {meta.key === 'pending' && (
                                  <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg px-3 py-2 text-[11px] space-y-0.5 text-[#44403C]">
                                    <p>
                                      <strong className="text-[#92400E]">Lý do chờ xử lý:</strong>{' '}
                                      {item.waitingReasonText}
                                    </p>
                                    {item.waitingSinceText && (
                                      <p className="text-[#64748B] font-mono tabular-nums">
                                        Bắt đầu chờ từ: {formatDisplayDateTime(item.waitingSinceText)}
                                      </p>
                                    )}
                                    {item.relatedNoteText && (
                                      <p className="text-[#57534E]">
                                        <strong>Ghi chú liên quan:</strong> {item.relatedNoteText}
                                      </p>
                                    )}
                                  </div>
                                )}

                                {meta.key === 'recently_updated' && item.recentUpdateSummary && (
                                  <p className="text-[11px] text-[#5C4033] bg-[#F8F7F4] border border-[#EFECE6] rounded px-2.5 py-1">
                                    Thay đổi gần nhất: {item.recentUpdateSummary}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={locked}
                                  onClick={(e) => handleQuickComplete(e, item)}
                                  aria-label={
                                    hasStageAction
                                      ? `Hoàn thành nhanh công đoạn ${item.relatedStage!.title} của ${item.task.code}`
                                      : `Hoàn thành nhanh công việc ${item.task.code}`
                                  }
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>
                                    {hasStageAction ? 'Xong công đoạn' : 'Hoàn thành nhanh'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTaskDetail(item.task.id);
                                  }}
                                  aria-label={`Mở chi tiết công việc ${item.task.code}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Chi tiết</span>
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(pendingStageSeqConfirm)}
        title="Xác nhận hoàn thành công đoạn tuần tự"
        danger={false}
        message={`${pendingStageSeqConfirm?.warningText || ''} Bạn vẫn muốn đánh dấu hoàn thành công đoạn "${pendingStageSeqConfirm?.stageTitle || ''}"?`}
        confirmLabel="Vẫn hoàn thành công đoạn"
        onConfirm={() => {
          if (!pendingStageSeqConfirm) return;
          updateStage(pendingStageSeqConfirm.taskId, pendingStageSeqConfirm.stageId, {
            status: 'Hoàn thành',
            actualCompletedDate: grouped.todayVn,
          });
          pushToast(
            'success',
            `Đã hoàn thành công đoạn "${pendingStageSeqConfirm.stageTitle}".`
          );
        }}
        onClose={() => setPendingStageSeqConfirm(null)}
      />
    </section>
  );
};
