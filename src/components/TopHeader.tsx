import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Bell,
  BellRing,
  Cloud,
  CloudOff,
  Download,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Search,
  CheckCheck,
  CalendarClock,
  AlertCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Settings,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getUnifiedActiveHeaderReminders,
  getVietnamTodayIso,
} from '../utils/workRules';
import { SystemYearFilter } from './SystemYearFilter';

interface TopHeaderProps {
  onOpenMobileNav: () => void;
  onOpenNewTaskModal: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenMobileNav,
  onOpenNewTaskModal,
}) => {
  const {
    state,
    nowTick,
    isDefaultYearMissing,
    globalSearch,
    setGlobalSearch,
    setActiveNav,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    openTaskDetail,
    openExamReminderDetail,
    openInspectionReminderDetail,
    authUser,
    authError,
    cloudSyncStatus,
    lastSyncError,
    syncConflicts,
    signInWithGoogle,
    signOutGoogle,
  } = useWork();

  const [bellOpen, setBellOpen] = useState(false);
  const [bellTab, setBellTab] = useState<'active' | 'reminder-history'>('active');
  const [accountOpen, setAccountOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const unifiedReminders = useMemo(
    () =>
      getUnifiedActiveHeaderReminders(
        state.examReminders,
        state.inspectionReminders || [],
        nowTick
      ),
    [state.examReminders, state.inspectionReminders, nowTick]
  );

  const savedReminderHistoryLogs = useMemo(
    () =>
      state.activityLogs
        .filter(
          (l) =>
            l.actionType.startsWith('EXAM_REMINDER_') ||
            l.actionType.startsWith('INSPECTION_REMINDER_')
        )
        .slice(0, 30),
    [state.activityLogs]
  );

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const todayDisplay = formatDisplayDate(getVietnamTodayIso(nowTick));

  return (
    <header className="shrink-0 relative z-30 bg-white/95 backdrop-blur border-b border-[#E2E1DC] px-4 lg:px-6 py-2.5 no-print space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        {/* Left: Mobile toggle + App Title + Date / Year / Updated */}
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1 basis-full xl:basis-auto">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Mở menu điều hướng"
            className="lg:hidden p-2 rounded-lg border border-[#E2E1DC] text-[#3E2723] hover:bg-[#F6F5F2] shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xs sm:text-sm lg:text-base font-bold text-[#3E2723] leading-snug sm:truncate">
              QUẢN LÝ CÔNG VIỆC
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] mt-0.5">
              <span className="font-mono tabular-nums">Hôm nay: {todayDisplay}</span>
              <span aria-hidden="true">·</span>
              <SystemYearFilter id="header-year-select" compact label="Năm quản lý:" />
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline font-mono tabular-nums">
                Cập nhật gần nhất: {formatDisplayDateTime(state.lastUpdatedAt)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Search + Notifications + Primary CTA + Export + Account */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div className="relative hidden md:block w-52">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                if (e.target.value.trim()) {
                  setActiveNav('all-tasks');
                }
              }}
              placeholder="Tìm mã, tên công việc..."
              aria-label="Tìm kiếm công việc"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg text-[#231F1D] placeholder:text-[#78716C] focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          {/* Notification Bell */}
          <div className="relative" ref={bellRef}>
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-label={`Thông báo nhắc nhở (${unreadNotificationCount} chưa đọc)`}
              className="relative p-2 rounded-lg border border-[#E2E1DC] bg-white hover:bg-[#F6F5F2] text-[#3E2723] transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadNotificationCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div
                role="dialog"
                aria-label="Trung tâm thông báo"
                className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#DCD8CF] rounded-xl shadow-lg z-50 overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E1DC] bg-[#F8F7F4]">
                  <div>
                    <h2 className="text-sm font-semibold text-[#3E2723]">Trung tâm thông báo</h2>
                    <p className="text-xs text-[#64748B] tabular-nums">
                      {unreadNotificationCount} mục cần chú ý · Nhắc trước {state.settings.defaultReminderDays} ngày
                    </p>
                  </div>
                  {notifications.length > 0 && bellTab === 'active' && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#5C4033] hover:text-[#3E2723]"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Đã đọc tất cả</span>
                    </button>
                  )}
                </div>

                {/* Tab toggle to review stored exam notifications */}
                <div className="grid grid-cols-2 border-b border-[#EFECE6] bg-[#FAF9F6] text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setBellTab('active')}
                    className={`py-2 px-3 border-b-2 transition-colors ${
                      bellTab === 'active'
                        ? 'border-[#B8860B] text-[#3E2723] bg-white'
                        : 'border-transparent text-[#64748B] hover:text-[#3E2723]'
                    }`}
                  >
                    Cần chú ý ({notifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBellTab('reminder-history')}
                    className={`py-2 px-3 border-b-2 transition-colors ${
                      bellTab === 'reminder-history'
                        ? 'border-[#B8860B] text-[#3E2723] bg-white'
                        : 'border-transparent text-[#64748B] hover:text-[#3E2723]'
                    }`}
                  >
                    Lịch sử nhắc lịch ({savedReminderHistoryLogs.length})
                  </button>
                </div>

                {bellTab === 'active' ? (
                  <div className="max-h-96 overflow-y-auto divide-y divide-[#F1F0EC]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#64748B]">
                        Hiện không có công việc hoặc lịch nhắc nào cần chú ý.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            setBellOpen(false);
                            if (n.targetType === 'exam') {
                              if (n.reminderId) {
                                openExamReminderDetail(n.reminderId);
                              } else {
                                setActiveNav('exam-schedules');
                              }
                            } else if (n.targetType === 'inspection') {
                              if (n.reminderId) {
                                openInspectionReminderDetail(n.reminderId);
                              } else {
                                setActiveNav('inspection-schedules');
                              }
                            } else if (n.taskId) {
                              openTaskDetail(n.taskId);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-[#F8F7F4] transition-colors flex items-start gap-2.5 ${
                            n.read ? 'opacity-65' : 'bg-[#FFFDF8]'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {n.category === 'exam_24h' ? (
                              <CalendarClock className="w-4 h-4 text-[#B8860B]" />
                            ) : n.category === 'inspection_24h' ? (
                              <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
                            ) : n.category === 'overdue' ? (
                              <AlertCircle className="w-4 h-4 text-[#DC2626]" />
                            ) : (
                              <Clock className="w-4 h-4 text-[#D97706]" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-medium text-[#231F1D] leading-snug">
                              {n.title}
                            </span>
                            <span className="block text-[11px] text-[#64748B] mt-0.5 leading-snug">
                              {n.subtitle}
                            </span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="max-h-96 overflow-y-auto divide-y divide-[#F1F0EC]">
                    {savedReminderHistoryLogs.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#64748B]">
                        Chưa có lịch sử thông báo nhắc lịch nào được lưu.
                      </div>
                    ) : (
                      savedReminderHistoryLogs.map((log) => (
                        <div key={log.id} className="px-4 py-3 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#3E2723] leading-snug">
                              {log.summary}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#57534E] leading-snug">{log.details}</p>
                          <p className="text-[10px] font-mono text-[#78716C] tabular-nums">
                            {formatDisplayDateTime(log.timestamp)}
                          </p>
                        </div>
                      ))
                    )}
                    <div className="p-2.5 bg-[#FAF9F6] border-t border-[#EFECE6] flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          setActiveNav('exam-schedules');
                        }}
                        className="text-xs font-medium text-[#5C4033] hover:underline"
                      >
                        Lịch thi, coi thi
                      </button>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          setActiveNav('inspection-schedules');
                        }}
                        className="text-xs font-medium text-[#730202] hover:underline"
                      >
                        Lịch thanh tra
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveNav('reports')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white text-[#3E2723] rounded-lg hover:bg-[#F6F5F2] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất báo cáo</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTaskModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm công việc</span>
          </button>

          {/* User Account / Cloud Sync */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((o) => !o)}
              aria-label="Tài khoản người dùng và đồng bộ"
              data-testid="header-sync-status-button"
              data-sync-status={cloudSyncStatus}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[#DCD8CF] rounded-lg bg-[#F6F5F2] hover:bg-[#EAE7E0] text-[#3E2723] whitespace-nowrap shrink-0"
            >
              {cloudSyncStatus === 'synced' ? (
                <Cloud className="w-3.5 h-3.5 text-[#15803D]" />
              ) : cloudSyncStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#B8860B] animate-spin" />
              ) : cloudSyncStatus === 'pending' ? (
                <Clock className="w-3.5 h-3.5 text-[#D97706]" />
              ) : cloudSyncStatus === 'offline' ? (
                <WifiOff className="w-3.5 h-3.5 text-[#D97706]" />
              ) : cloudSyncStatus === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 text-[#DC2626]" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-[#78716C]" />
              )}
              <span className="hidden xl:inline max-w-[120px] truncate">
                {authUser ? authUser.displayName || authUser.email : state.settings.displayName}
              </span>
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-[#DCD8CF] rounded-xl shadow-lg p-4 z-50 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[#3E2723]">
                    {authUser ? authUser.displayName || state.settings.displayName : state.settings.displayName}
                  </p>
                  <p className="text-xs text-[#64748B] truncate">
                    {authUser ? authUser.email : 'Lưu trữ cục bộ trên trình duyệt'}
                  </p>
                  <p className="text-[11px] text-[#78716C] mt-1">
                    Trạng thái đồng bộ:{' '}
                    <span
                      data-testid="header-sync-status-label"
                      className={`font-semibold ${
                        cloudSyncStatus === 'synced'
                          ? 'text-[#15803D]'
                          : cloudSyncStatus === 'error'
                          ? 'text-[#DC2626]'
                          : cloudSyncStatus === 'offline' || cloudSyncStatus === 'pending'
                          ? 'text-[#B45309]'
                          : 'text-[#5C4033]'
                      }`}
                    >
                      {cloudSyncStatus === 'synced'
                        ? 'Đã đồng bộ Cloud Firestore'
                        : cloudSyncStatus === 'syncing'
                        ? 'Đang đồng bộ...'
                        : cloudSyncStatus === 'pending'
                        ? 'Đang chờ đồng bộ thay đổi cục bộ'
                        : cloudSyncStatus === 'offline'
                        ? 'Mất kết nối Internet (Lưu ngoại tuyến)'
                        : cloudSyncStatus === 'error'
                        ? 'Lỗi đồng bộ'
                        : 'Chế độ cục bộ (Chưa đăng nhập)'}
                    </span>
                  </p>
                </div>
                {authUser && (lastSyncError || syncConflicts.length > 0) && (
                  <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#F59E0B] text-[11px] text-[#92400E] space-y-1">
                    {lastSyncError && <p className="font-medium leading-snug">{lastSyncError}</p>}
                    {syncConflicts.length > 0 && (
                      <p className="leading-snug">
                        Có {syncConflicts.length} xung đột đồng bộ đã được xử lý theo bản mới hơn.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setActiveNav('settings-cloud-sync');
                      }}
                      className="text-[11px] font-semibold text-[#730202] hover:underline"
                    >
                      Kiểm tra đồng bộ Cloud →
                    </button>
                  </div>
                )}
                {!authUser && authError && (
                  <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#991B1B] space-y-1.5">
                    <p className="font-semibold leading-snug">{authError.title}</p>
                    {authError.missingDomain && (
                      <p className="font-mono break-all text-[#7F1D1D]">
                        Thiếu domain: {authError.missingDomain}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setActiveNav('settings-cloud-sync');
                      }}
                      className="text-[11px] font-semibold text-[#730202] hover:underline"
                    >
                      Xem hướng dẫn khắc phục →
                    </button>
                  </div>
                )}
                {authUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      signOutGoogle();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Đăng xuất Google</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      signInWithGoogle();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Đăng nhập Google (Đồng bộ Cloud)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Directly visible Unified 24h Text Reminder Banner on Header (ALL active Exam & Inspection schedules simultaneously) */}
      {unifiedReminders.length > 0 && (
        <div
          role="region"
          aria-label="Thông báo nhắc lịch tổ chức thi, coi thi và lịch thanh tra trên thanh tiêu đề"
          data-testid="header-unified-reminders"
          className="bg-[#FEF2F2] border border-[#FCA5A5] rounded-lg px-3 py-2 space-y-1.5"
        >
          {unifiedReminders.map((item) => (
            <button
              key={`${item.kind}-${item.id}`}
              type="button"
              onClick={() =>
                item.kind === 'exam'
                  ? openExamReminderDetail(item.id)
                  : openInspectionReminderDetail(item.id)
              }
              data-testid={`header-reminder-item-${item.kind}-${item.id}`}
              className="w-full flex flex-wrap items-center gap-x-2 gap-y-1 text-left text-xs text-[#DC2626] hover:bg-[#FEE2E2]/70 rounded px-1.5 py-1 transition-colors cursor-pointer group"
            >
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <BellRing className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                    item.kind === 'exam'
                      ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#92400E]'
                      : 'bg-white border-[#FCA5A5] text-[#991B1B]'
                  }`}
                >
                  {item.typeLabel}
                </span>
              </span>
              <span className="font-semibold leading-snug text-[#DC2626] group-hover:underline break-words min-w-0 flex-1 basis-60">
                {item.headerText}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#DC2626] whitespace-nowrap shrink-0">
                ({item.remainingLabel})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Notification Banner when Default Year is NOT configured */}
      {isDefaultYearMissing && (
        <div
          role="alert"
          data-testid="missing-default-year-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 bg-[#FFFBEB] border border-[#F59E0B] rounded-lg px-3 py-2 text-xs text-[#92400E]"
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-medium leading-snug">
              Chưa thiết lập <strong>Năm mặc định</strong> trong Quản lý năm. Vui lòng thiết lập Năm mặc định để lọc dữ liệu theo năm (hệ thống không tự động chọn &ldquo;Tất cả các năm&rdquo;).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('settings-years')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#D97706] text-white rounded-md hover:bg-[#B45309] whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Thiết lập Năm mặc định</span>
          </button>
        </div>
      )}
    </header>
  );
};

