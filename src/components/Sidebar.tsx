import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ListTodo,
  ListChecks,
  Award,
  ClipboardCheck,
  ShieldAlert,
  FolderKanban,
  CalendarDays,
  CalendarClock,
  History,
  BarChart3,
  Settings,
  X,
  Briefcase,
  ChevronDown,
  ChevronRight,
  CalendarRange,
  Layers,
  CopyPlus,
  SlidersHorizontal,
  DatabaseBackup,
  Cloud,
} from 'lucide-react';
import { NavSection } from '../types/work';
import { useWork } from '../context/WorkContext';
import {
  computeTodayWorkGroups,
  doesDateMatchYearFilter,
  filterTasksByManagementYear,
  getExamScheduleBucket,
  getInspectionScheduleBucket,
} from '../utils/workRules';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { activeNav, setActiveNav, state, selectedYear, nowTick, setTaskStatusQuickFilter } =
    useWork();

  const [workGroupExpanded, setWorkGroupExpanded] = useState(true);
  const [examGroupExpanded, setExamGroupExpanded] = useState(true);
  const [inspectGroupExpanded, setInspectGroupExpanded] = useState(true);
  const [settingsGroupExpanded, setSettingsGroupExpanded] = useState(true);

  const isSettingsNav = activeNav === 'settings' || activeNav.startsWith('settings-');

  useEffect(() => {
    if (activeNav === 'today-work' || activeNav === 'all-tasks') {
      setWorkGroupExpanded(true);
    }
    if (activeNav === 'domain-exam' || activeNav === 'exam-schedules') {
      setExamGroupExpanded(true);
    }
    if (activeNav === 'domain-inspect' || activeNav === 'inspection-schedules') {
      setInspectGroupExpanded(true);
    }
    if (isSettingsNav) {
      setSettingsGroupExpanded(true);
    }
  }, [activeNav, isSettingsNav]);

  const handleSelect = (nav: NavSection) => {
    setTaskStatusQuickFilter('ALL');
    setActiveNav(nav);
    onCloseMobile();
  };

  const extraDomains = state.domains.filter(
    (d) => !['domain-qa', 'domain-exam', 'domain-inspect', 'domain-other'].includes(d.id)
  );

  const yearScopedTasks = useMemo(
    () => filterTasksByManagementYear(state.tasks, selectedYear),
    [state.tasks, selectedYear]
  );

  const countDomainTasks = (domainId: string) =>
    yearScopedTasks.filter((t) => t.domainId === domainId && t.status !== 'Hoàn thành').length;

  const todayActionableCount = useMemo(() => {
    const grouped = computeTodayWorkGroups(state.tasks, selectedYear, nowTick, {
      activityLogs: state.activityLogs,
      recentWindowDays: 7,
    });
    const ids = new Set<string>();
    for (const key of ['today', 'due_soon_2d', 'overdue', 'pending', 'recently_updated'] as const) {
      for (const item of grouped[key]) {
        ids.add(item.task.id);
      }
    }
    return ids.size;
  }, [state.tasks, state.activityLogs, selectedYear, nowTick]);

  const allUnfinishedCount = useMemo(
    () => yearScopedTasks.filter((t) => t.status !== 'Hoàn thành').length,
    [yearScopedTasks]
  );

  const upcomingExamCount = useMemo(
    () =>
      state.examReminders.filter(
        (r) =>
          !r.cancelled &&
          !r.completed &&
          doesDateMatchYearFilter(r.examDate, selectedYear, state.managedYears) &&
          getExamScheduleBucket(r, nowTick) === 'upcoming'
      ).length,
    [state.examReminders, selectedYear, state.managedYears, nowTick]
  );

  const upcomingInspectionCount = useMemo(
    () =>
      (state.inspectionReminders || []).filter(
        (r) =>
          !r.cancelled &&
          !r.completed &&
          doesDateMatchYearFilter(r.inspectionDate, selectedYear, state.managedYears) &&
          getInspectionScheduleBucket(r, nowTick) === 'upcoming'
      ).length,
    [state.inspectionReminders, selectedYear, state.managedYears, nowTick]
  );

  const examDomainName = state.domains.find((d) => d.id === 'domain-exam')?.name || 'Khảo thí';
  const inspectDomainName =
    state.domains.find((d) => d.id === 'domain-inspect')?.name || 'Thanh tra';

  const renderFlatButton = (item: {
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    count?: number;
    countTitle?: string;
  }) => {
    const isActive = activeNav === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelect(item.id)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
          isActive
            ? 'bg-[#5C4033] text-white font-medium'
            : 'text-[#3E2723] hover:bg-[#E4DFD5] font-normal'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className={isActive ? 'text-[#F5E9C8]' : 'text-[#786153]'}>{item.icon}</span>
          <span className="truncate whitespace-nowrap">{item.label}</span>
        </span>
        {typeof item.count === 'number' && item.count > 0 && (
          <span
            title={item.countTitle || `${item.count} mục đang xử lý`}
            className={`font-mono text-xs tabular-nums shrink-0 ${
              isActive ? 'text-[#F5E9C8]' : 'text-[#786153]'
            }`}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  const renderSubButton = (item: {
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    count?: number;
    countTitle?: string;
    wrapLabel?: boolean;
  }) => {
    const isActive = activeNav === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelect(item.id)}
        className={`w-full flex ${
          item.wrapLabel ? 'items-start' : 'items-center'
        } justify-between gap-2 pl-4 pr-3 py-2 rounded-lg text-[13px] transition-colors text-left ${
          isActive
            ? 'bg-[#5C4033] text-white font-medium'
            : 'text-[#3E2723] hover:bg-[#E4DFD5] font-normal'
        }`}
      >
        <span className={`flex ${item.wrapLabel ? 'items-start' : 'items-center'} gap-2 min-w-0`}>
          <span
            className={`${item.wrapLabel ? 'mt-0.5' : ''} ${
              isActive ? 'text-[#F5E9C8]' : 'text-[#786153]'
            }`}
          >
            {item.icon}
          </span>
          <span className={item.wrapLabel ? 'leading-snug' : 'truncate whitespace-nowrap'}>
            {item.label}
          </span>
        </span>
        {typeof item.count === 'number' && item.count > 0 && (
          <span
            title={item.countTitle || `${item.count} mục`}
            className={`font-mono text-xs tabular-nums shrink-0 ${
              isActive ? 'text-[#F5E9C8]' : 'text-[#786153]'
            }`}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  const isWorkGroupActive = activeNav === 'today-work' || activeNav === 'all-tasks';
  const isExamGroupActive = activeNav === 'domain-exam' || activeNav === 'exam-schedules';
  const isInspectGroupActive =
    activeNav === 'domain-inspect' || activeNav === 'inspection-schedules';

  const navContent = (
    <div className="flex flex-col h-full bg-[#EFECE6] border-r border-[#DCD8CF] text-[#2B211D]">
      <div className="px-5 py-5 border-b border-[#DCD8CF]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-display text-sm font-bold tracking-tight text-[#3E2723] leading-snug">
              QUẢN LÝ CÔNG VIỆC
            </p>
            <p className="text-xs text-[#6F4E37] mt-0.5 truncate">
              Phòng ĐBCL &amp; Khảo thí · ĐH Dược Hà Nội
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng thanh điều hướng"
            className="lg:hidden p-1.5 rounded-md text-[#5C4033] hover:bg-[#E2DDD4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {/* 1. Dashboard */}
        {renderFlatButton({
          id: 'dashboard',
          label: 'Dashboard',
          icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
        })}

        {/* 2. Menu cha: Tất cả công việc (2 menu con) */}
        <div className="space-y-0.5">
          <button
            type="button"
            aria-expanded={workGroupExpanded}
            onClick={() => setWorkGroupExpanded((e) => !e)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              isWorkGroupActive
                ? 'bg-[#E4DFD5] text-[#3E2723] font-semibold'
                : 'text-[#3E2723] hover:bg-[#E4DFD5] font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ListTodo className="w-4 h-4 shrink-0 text-[#786153]" />
              <span className="truncate whitespace-nowrap">Tất cả công việc</span>
            </span>
            <span className="text-[#786153] shrink-0">
              {workGroupExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {workGroupExpanded && (
            <div className="ml-3 pl-2.5 border-l border-[#D6D0C4] space-y-0.5">
              {renderSubButton({
                id: 'today-work',
                label: 'Công việc cần xử lý',
                icon: <ListChecks className="w-3.5 h-3.5 shrink-0" />,
                count: todayActionableCount,
                countTitle: `${todayActionableCount} công việc cần xử lý`,
              })}
              {renderSubButton({
                id: 'all-tasks',
                label: 'Tất cả công việc',
                icon: <ListTodo className="w-3.5 h-3.5 shrink-0" />,
                count: allUnfinishedCount,
                countTitle: `${allUnfinishedCount} công việc chưa hoàn thành`,
              })}
            </div>
          )}
        </div>

        {/* Đảm bảo chất lượng */}
        {renderFlatButton({
          id: 'domain-qa',
          label: state.domains.find((d) => d.id === 'domain-qa')?.name || 'Đảm bảo chất lượng',
          icon: <Award className="w-4 h-4 shrink-0" />,
          count: countDomainTasks('domain-qa'),
          countTitle: `${countDomainTasks('domain-qa')} công việc đang xử lý`,
        })}

        {/* 3. Menu cha: Khảo thí (2 menu con) */}
        <div className="space-y-0.5">
          <button
            type="button"
            aria-expanded={examGroupExpanded}
            onClick={() => setExamGroupExpanded((e) => !e)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              isExamGroupActive
                ? 'bg-[#E4DFD5] text-[#3E2723] font-semibold'
                : 'text-[#3E2723] hover:bg-[#E4DFD5] font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ClipboardCheck className="w-4 h-4 shrink-0 text-[#B8860B]" />
              <span className="truncate whitespace-nowrap">{examDomainName}</span>
            </span>
            <span className="text-[#786153] shrink-0">
              {examGroupExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {examGroupExpanded && (
            <div className="ml-3 pl-2.5 border-l border-[#D6D0C4] space-y-0.5">
              {renderSubButton({
                id: 'domain-exam',
                label: 'Công việc Khảo thí',
                icon: <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />,
                count: countDomainTasks('domain-exam'),
                countTitle: `${countDomainTasks('domain-exam')} công việc Khảo thí chưa hoàn thành`,
              })}
              {renderSubButton({
                id: 'exam-schedules',
                label: 'Lịch tổ chức thi, coi thi',
                icon: <CalendarClock className="w-3.5 h-3.5 shrink-0" />,
                count: upcomingExamCount,
                countTitle: `${upcomingExamCount} lịch tổ chức thi, coi thi sắp diễn ra`,
              })}
            </div>
          )}
        </div>

        {/* 4. Menu cha: Thanh tra (2 menu con) */}
        <div className="space-y-0.5">
          <button
            type="button"
            aria-expanded={inspectGroupExpanded}
            onClick={() => setInspectGroupExpanded((e) => !e)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              isInspectGroupActive
                ? 'bg-[#E4DFD5] text-[#3E2723] font-semibold'
                : 'text-[#3E2723] hover:bg-[#E4DFD5] font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#730202]" />
              <span className="truncate whitespace-nowrap">{inspectDomainName}</span>
            </span>
            <span className="text-[#786153] shrink-0">
              {inspectGroupExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {inspectGroupExpanded && (
            <div className="ml-3 pl-2.5 border-l border-[#D6D0C4] space-y-0.5">
              {renderSubButton({
                id: 'domain-inspect',
                label: 'Công việc Thanh tra',
                icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0" />,
                count: countDomainTasks('domain-inspect'),
                countTitle: `${countDomainTasks('domain-inspect')} công việc Thanh tra chưa hoàn thành`,
              })}
              {renderSubButton({
                id: 'inspection-schedules',
                label: 'Lịch thanh tra',
                icon: <CalendarClock className="w-3.5 h-3.5 shrink-0" />,
                count: upcomingInspectionCount,
                countTitle: `${upcomingInspectionCount} lịch thanh tra sắp diễn ra`,
              })}
            </div>
          )}
        </div>

        {/* Công việc khác */}
        {renderFlatButton({
          id: 'domain-other',
          label: state.domains.find((d) => d.id === 'domain-other')?.name || 'Công việc khác',
          icon: <FolderKanban className="w-4 h-4 shrink-0" />,
          count: countDomainTasks('domain-other'),
          countTitle: `${countDomainTasks('domain-other')} công việc đang xử lý`,
        })}

        {/* Extra custom domains */}
        {extraDomains.map((d) =>
          renderFlatButton({
            id: d.id as NavSection,
            label: d.name,
            icon: <Briefcase className="w-4 h-4 shrink-0" />,
            count: countDomainTasks(d.id),
          })
        )}

        <div className="pt-2 mt-2 border-t border-[#DCD8CF] space-y-1">
          {renderFlatButton({
            id: 'calendar',
            label: 'Lịch công việc',
            icon: <CalendarDays className="w-4 h-4 shrink-0" />,
          })}
          {renderFlatButton({
            id: 'logs',
            label: 'Nhật ký công việc',
            icon: <History className="w-4 h-4 shrink-0" />,
          })}
          {renderFlatButton({
            id: 'reports',
            label: 'Báo cáo thống kê',
            icon: <BarChart3 className="w-4 h-4 shrink-0" />,
          })}

          {/* Menu cha: Cài đặt (6 menu con) */}
          <div className="space-y-0.5">
            <button
              type="button"
              aria-expanded={settingsGroupExpanded}
              onClick={() => setSettingsGroupExpanded((e) => !e)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                isSettingsNav
                  ? 'bg-[#E4DFD5] text-[#3E2723] font-semibold'
                  : 'text-[#3E2723] hover:bg-[#E4DFD5] font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Settings className="w-4 h-4 shrink-0 text-[#786153]" />
                <span className="truncate whitespace-nowrap">Cài đặt</span>
              </span>
              <span className="text-[#786153] shrink-0">
                {settingsGroupExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {settingsGroupExpanded && (
              <div className="ml-3 pl-2.5 border-l border-[#D6D0C4] space-y-0.5">
                {renderSubButton({
                  id: 'settings-years',
                  label: 'Quản lý năm',
                  icon: <CalendarRange className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
                {renderSubButton({
                  id: 'settings-domains',
                  label: 'Quản lý mảng công việc chuyên môn',
                  icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
                {renderSubButton({
                  id: 'settings-templates',
                  label: 'Mẫu công việc',
                  icon: <CopyPlus className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
                {renderSubButton({
                  id: 'settings-preferences',
                  label: 'Thiết lập nhắc nhở & Cá nhân hóa giao diện',
                  icon: <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
                {renderSubButton({
                  id: 'settings-backup-excel',
                  label: 'Sao lưu, Khôi phục & Xuất nhập Excel',
                  icon: <DatabaseBackup className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
                {renderSubButton({
                  id: 'settings-cloud-sync',
                  label: 'Đồng bộ cơ sở dữ liệu Cloud Firestore',
                  icon: <Cloud className="w-3.5 h-3.5 shrink-0" />,
                  wrapLabel: true,
                })}
              </div>
            )}
          </div>
        </div>
      </nav>

      <div className="px-4 py-3.5 border-t border-[#DCD8CF] text-xs text-[#5C4033]">
        <p className="font-medium text-[#3E2723] truncate">{state.settings.displayName}</p>
        <p className="text-[#78716C] truncate mt-0.5">{state.settings.institution}</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
};
