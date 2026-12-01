import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  CalendarPlus,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Copy,
  CopyPlus,
  DatabaseBackup,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FolderPlus,
  GitMerge,
  Layers,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  Unlock,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { FIREBASE_PUBLIC_INFO } from '../firebase';
import { useWork } from '../context/WorkContext';
import {
  AppWorkspaceState,
  ManagedYear,
  PriorityLevel,
  SettingsSubSection,
  TaskViewMode,
  WorkDomain,
  WorkTask,
  WorkTemplate,
} from '../types/work';
import {
  canDeleteDomain,
  canDeleteManagedYear,
  computeAnnualReportSummary,
  formatDisplayDate,
  generateUniqueDomainCode,
  getTaskManagementYear,
  getVietnamTodayIso,
  sortManagedYearsNewestFirst,
} from '../utils/workRules';
import {
  BackupRestoreMode,
  buildBackupRestorePreview,
  classifyExcelTaskDuplicates,
  evaluateSparkQuotaStatus,
  SPARK_REFERENCE_DAILY_LIMITS,
} from '../utils/firebaseSync';
import {
  downloadExcelTemplate,
  exportBackupJson,
  exportTasksToExcel,
  importTasksFromExcel,
  parseBackupJson,
} from '../utils/exporters';
import { BulkTransferYearModal, ConfirmModal, DomainFormModal, YearFormModal } from './ActionModals';
import { TemplateDetailModal, TemplateFormModal } from './TemplateModals';

interface SettingsViewProps {
  section?: 'settings' | SettingsSubSection;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ section = 'settings-years' }) => {
  const {
    state,
    setActiveNav,
    updateSettings,
    createDomain,
    updateDomain,
    deleteDomain,
    createManagedYear,
    updateManagedYear,
    deleteManagedYear,
    setDefaultManagedYear,
    toggleYearLock,
    transferAllTasksBetweenYears,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    toggleTemplateFrequent,
    restoreWorkspaceState,
    importTasksBatch,
    authUser,
    isOnline,
    hasPendingWrites,
    cloudSyncStatus,
    lastSyncError,
    syncConflicts,
    sparkUsage,
    hasPreSyncBackup,
    authError,
    domainAuthStatus,
    isCheckingAuthDomains,
    clearAuthError,
    clearSyncConflicts,
    recheckAuthorizedDomains,
    signInWithGoogle,
    signOutGoogle,
    syncLocalToCloud,
    restorePreSyncBackup,
    pushToast,
  } = useWork();

  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [editingYear, setEditingYear] = useState<ManagedYear | null>(null);
  const [deleteYearTarget, setDeleteYearTarget] = useState<ManagedYear | null>(null);
  const [transferSourceYear, setTransferSourceYear] = useState<ManagedYear | null>(null);
  const [yearBlockError, setYearBlockError] = useState<string>('');

  const [domainSearch, setDomainSearch] = useState('');
  const [domainModalOpen, setDomainModalOpen] = useState(false);
  const [editingDomain, setEditingDomain] = useState<WorkDomain | null>(null);
  const [deleteDomainTarget, setDeleteDomainTarget] = useState<WorkDomain | null>(null);
  const [domainBlockError, setDomainBlockError] = useState<string>('');

  const [templateSearch, setTemplateSearch] = useState('');
  const [templateDomainFilter, setTemplateDomainFilter] = useState('ALL');
  const [templateFrequentOnly, setTemplateFrequentOnly] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkTemplate | null>(null);
  const [viewingTemplate, setViewingTemplate] = useState<WorkTemplate | null>(null);
  const [deleteTemplateTarget, setDeleteTemplateTarget] = useState<WorkTemplate | null>(null);

  const [pendingRestoreState, setPendingRestoreState] = useState<AppWorkspaceState | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [pendingExcelTasks, setPendingExcelTasks] = useState<WorkTask[] | null>(null);
  const [excelSkipDuplicates, setExcelSkipDuplicates] = useState<boolean>(true);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(domain);
      pushToast('success', `Đã sao chép tên miền "${domain}".`);
      setTimeout(() => {
        setCopiedDomain((prev) => (prev === domain ? null : prev));
      }, 2500);
    } catch {
      pushToast('info', `Vui lòng sao chép thủ công tên miền: ${domain}`);
    }
  };

  const sortedYears = useMemo(
    () => sortManagedYearsNewestFirst(state.managedYears),
    [state.managedYears]
  );

  const handleTryDeleteYear = (yearItem: ManagedYear) => {
    const check = canDeleteManagedYear(yearItem, state.tasks, state.settings.defaultYear);
    if (!check.ok) {
      setYearBlockError(check.error || 'Không thể xóa năm quản lý.');
      pushToast('error', check.error || 'Không thể xóa năm quản lý.');
      return;
    }
    setYearBlockError('');
    setDeleteYearTarget(yearItem);
  };

  const filteredDomains = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    if (!q) return state.domains;
    return state.domains.filter((d) =>
      `${d.code} ${d.name} ${d.description}`.toLowerCase().includes(q)
    );
  }, [state.domains, domainSearch]);

  const domainMap = useMemo(
    () => new Map(state.domains.map((d) => [d.id, d])),
    [state.domains]
  );

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return [...(state.templates || [])]
      .filter((tpl) => {
        if (templateDomainFilter !== 'ALL' && tpl.domainId !== templateDomainFilter) return false;
        if (templateFrequentOnly && !tpl.isFrequent) return false;
        if (!q) return true;
        const stagesText = tpl.stages.map((s) => s.title).join(' ');
        return `${tpl.name} ${tpl.description} ${stagesText}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.isFrequent !== b.isFrequent) return a.isFrequent ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [state.templates, templateSearch, templateDomainFilter, templateFrequentOnly]);

  const handleTryDeleteDomain = (domain: WorkDomain) => {
    const check = canDeleteDomain(domain.id, state.tasks);
    if (!check.ok) {
      setDomainBlockError(check.error || '');
      pushToast('error', check.error || 'Không thể xóa mảng công việc.');
      return;
    }
    setDomainBlockError('');
    setDeleteDomainTarget(domain);
  };

  const handleRequestBrowserNotif = async () => {
    if (typeof Notification === 'undefined') {
      pushToast('warning', 'Trình duyệt hiện tại không hỗ trợ Web Notification API.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      updateSettings({ browserNotifications: true });
      new Notification('Đã bật thông báo công việc – ĐH Dược Hà Nội', {
        body: 'Hệ thống sẽ gửi nhắc nhở khi có công việc sắp đến hạn hoặc lịch coi thi trước 24h.',
      });
    } else {
      updateSettings({ browserNotifications: false });
      pushToast('warning', 'Bạn đã từ chối quyền thông báo trên trình duyệt.');
    }
  };

  const backupPreview = useMemo(
    () => (pendingRestoreState ? buildBackupRestorePreview(state, pendingRestoreState) : null),
    [state, pendingRestoreState]
  );

  const excelDuplicateCheck = useMemo(
    () => (pendingExcelTasks ? classifyExcelTaskDuplicates(pendingExcelTasks, state.tasks) : null),
    [pendingExcelTasks, state.tasks]
  );

  const sparkQuotaStatus = useMemo(
    () => evaluateSparkQuotaStatus(sparkUsage),
    [sparkUsage]
  );

  const handleRestoreFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseBackupJson(text);
    if (!res.ok || !res.state) {
      pushToast('error', res.error || 'Tệp sao lưu không hợp lệ.');
      return;
    }
    setRestoreMode('merge');
    setPendingRestoreState(res.state);
  };

  const handleExcelImportPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importTasksFromExcel(file, state.domains, state.tasks, state.taskCounters);
    setImportErrors(res.errors);
    if (res.imported.length > 0) {
      setExcelSkipDuplicates(true);
      setPendingExcelTasks(res.imported);
    } else {
      pushToast('error', 'Không nhập được công việc nào từ tệp Excel.');
    }
  };

  const handleExportAllExcel = () => {
    const summary = computeAnnualReportSummary(
      state.tasks,
      state.domains,
      'ALL',
      getVietnamTodayIso()
    );
    exportTasksToExcel(state.tasks, state.domains, summary, 'ALL', 'Toan_bo_du_lieu_PWM');
    pushToast('success', 'Đã xuất toàn bộ dữ liệu công việc ra tệp Excel.');
  };

  const settingsMenuItems: Array<{
    id: SettingsSubSection;
    title: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'settings-years',
      title: 'Quản lý năm',
      description: 'Thêm, chỉnh sửa, khóa lưu trữ và cấu hình năm mặc định trên toàn hệ thống.',
      icon: <CalendarRange className="w-4 h-4 text-[#B8860B]" />,
    },
    {
      id: 'settings-domains',
      title: 'Quản lý mảng công việc chuyên môn',
      description: 'Thêm, chỉnh sửa, tìm kiếm và kiểm tra điều kiện xóa các mảng công việc.',
      icon: <Layers className="w-4 h-4 text-[#5C4033]" />,
    },
    {
      id: 'settings-templates',
      title: 'Mẫu công việc',
      description: 'Xây dựng và quản lý thư viện mẫu công việc lặp lại theo từng mảng chuyên môn.',
      icon: <CopyPlus className="w-4 h-4 text-[#B8860B]" />,
    },
    {
      id: 'settings-preferences',
      title: 'Thiết lập nhắc nhở & Cá nhân hóa giao diện',
      description: 'Cấu hình thời gian nhắc nhở, mức ưu tiên mặc định, mật độ bảng và Web Notification.',
      icon: <SlidersHorizontal className="w-4 h-4 text-[#5C4033]" />,
    },
    {
      id: 'settings-backup-excel',
      title: 'Sao lưu, Khôi phục & Xuất nhập Excel',
      description: 'Sao lưu, khôi phục tệp JSON, tải mẫu Excel và nhập/xuất dữ liệu công việc (.xlsx).',
      icon: <DatabaseBackup className="w-4 h-4 text-[#15803D]" />,
    },
    {
      id: 'settings-cloud-sync',
      title: 'Đồng bộ cơ sở dữ liệu Cloud Firestore',
      description: 'Đăng nhập Google và đồng bộ dữ liệu công việc theo thời gian thực lên Cloud Firestore.',
      icon: <Cloud className="w-4 h-4 text-[#B8860B]" />,
    },
  ];

  return (
    <div className="space-y-6">
      {section === 'settings' && (
        <section
          aria-label="Danh mục Cài đặt"
          className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[#3E2723]">Cài đặt hệ thống</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Chọn một mục cấu hình trong 06 phân hệ cài đặt bên dưới để mở màn hình quản lý tương ứng.
            </p>
          </div>
          <div className="divide-y divide-[#EFECE6] border border-[#E2E1DC] rounded-xl overflow-hidden">
            {settingsMenuItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className="w-full p-4 flex items-center justify-between gap-3 bg-white hover:bg-[#FAF9F6] text-left transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="p-2 rounded-lg bg-[#FAF9F6] border border-[#E2E1DC] shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#3E2723]">{item.title}</p>
                    <p className="text-xs text-[#64748B] mt-0.5">{item.description}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#78716C] shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 0. Phân hệ QUẢN LÝ NĂM (15.1 - 15.4, 15.7 - 15.8) */}
      {section === 'settings-years' && (
      <section aria-label="Phân hệ Quản lý năm" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#3E2723]">
              QUẢN LÝ NĂM
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Thêm, chỉnh sửa, khóa lưu trữ và cấu hình năm mặc định khi khởi động. Sắp xếp từ năm mới nhất đến cũ nhất.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="settings-default-year" className="inline-flex items-center gap-1.5 text-xs text-[#3E2723]">
              <span className="font-medium">Năm mặc định:</span>
              <select
                id="settings-default-year"
                value={state.settings.defaultYear === null ? '' : String(state.settings.defaultYear)}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDefaultManagedYear(raw === '' ? null : Number(raw));
                }}
                className={`px-2.5 py-1.5 text-xs font-mono border rounded-lg font-semibold ${
                  state.settings.defaultYear === null
                    ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#92400E]'
                    : 'bg-[#FAF9F6] border-[#D6D3CD] text-[#3E2723]'
                }`}
              >
                <option value="">-- Chưa thiết lập --</option>
                {sortedYears.map((y) => (
                  <option key={y.id} value={String(y.year)}>
                    {y.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setEditingYear(null);
                setYearModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>THÊM NĂM</span>
            </button>
          </div>
        </div>

        {state.settings.defaultYear === null && (
          <div
            role="status"
            data-testid="settings-missing-default-year-notice"
            className="p-3 rounded-lg bg-[#FFFBEB] border border-[#F59E0B] text-xs text-[#92400E] font-medium"
          >
            Hệ thống hiện chưa thiết lập Năm mặc định. Vui lòng chọn một năm ở ô &ldquo;Năm mặc định&rdquo; phía trên hoặc nhấn &ldquo;Đặt làm mặc định&rdquo; tại năm tương ứng.
          </div>
        )}

        {yearBlockError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] font-medium flex flex-wrap items-center justify-between gap-2"
          >
            <span>{yearBlockError}</span>
            <button
              type="button"
              onClick={() => setYearBlockError('')}
              className="text-[11px] underline text-[#991B1B]"
            >
              Đóng cảnh báo
            </button>
          </div>
        )}

        <div className="divide-y divide-[#EFECE6] border border-[#E2E1DC] rounded-xl overflow-hidden">
          {sortedYears.map((y) => {
            const linkedCount = state.tasks.filter(
              (t) => getTaskManagementYear(t) === y.year
            ).length;
            const isDefault = y.year === state.settings.defaultYear;
            const isLocked = y.status === 'Đã khóa';
            return (
              <div
                key={y.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#3E2723]">{y.name}</span>
                    {isDefault && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-[#FBF7EB] border border-[#EAD8A6] text-[#9A6F04] rounded">
                        <Star className="w-3 h-3" />
                        <span>Năm mặc định</span>
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border ${
                        y.status === 'Đang hoạt động'
                          ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                          : y.status === 'Lập kế hoạch'
                          ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                          : y.status === 'Đã khóa'
                          ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]'
                          : 'bg-[#FAF9F6] border-[#DCD8CF] text-[#57534E]'
                      }`}
                    >
                      {isLocked && <Lock className="w-3 h-3" />}
                      <span>{y.status}</span>
                    </span>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">
                      · {formatDisplayDate(y.startDate)} → {formatDisplayDate(y.endDate)}
                    </span>
                    <span className="font-mono text-xs font-medium text-[#5C4033] tabular-nums">
                      · {linkedCount} công việc
                    </span>
                  </div>
                  <p className="text-xs text-[#57534E] leading-relaxed">{y.notes || '—'}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isDefault ? (
                    <button
                      type="button"
                      onClick={() => setDefaultManagedYear(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#5C4033] hover:bg-[#FAF9F6]"
                    >
                      <span>Bỏ mặc định</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDefaultManagedYear(y.year)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#EAD8A6] bg-[#FBF7EB] rounded-lg text-[#9A6F04] hover:bg-[#F5E9C8]"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Đặt làm mặc định</span>
                    </button>
                  )}

                  {linkedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setTransferSourceYear(y)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2]"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Chuyển công việc</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleYearLock(y.id)}
                    aria-label={isLocked ? `Mở khóa ${y.name}` : `Khóa ${y.name}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                      isLocked
                        ? 'border-[#15803D] text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7]'
                        : 'border-[#D6D3CD] text-[#334155] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{isLocked ? 'Mở khóa năm' : 'Khóa năm'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingYear(y);
                      setYearModalOpen(true);
                    }}
                    aria-label={`Chỉnh sửa ${y.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Sửa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTryDeleteYear(y)}
                    aria-label={`Xóa ${y.name}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                      linkedCount > 0 || isDefault
                        ? 'border-[#E2E1DC] text-[#94A3B8] hover:bg-[#FAF9F6]'
                        : 'border-[#D6D3CD] text-[#DC2626] hover:bg-red-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* 1. Quản lý Mảng công việc */}
      {section === 'settings-domains' && (
      <section aria-label="Quản lý mảng công việc chuyên môn" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#3E2723]">
              Quản lý mảng công việc chuyên môn
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Cho phép thêm mảng mới, chỉnh sửa tên/nội dung và tìm kiếm. Không cho phép xóa mảng khi bên trong vẫn còn công việc.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingDomain(null);
              setDomainModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>THÊM MẢNG CÔNG VIỆC</span>
          </button>
        </div>

        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={domainSearch}
            onChange={(e) => setDomainSearch(e.target.value)}
            placeholder="Tìm mảng công việc theo tên, mã hoặc nội dung..."
            aria-label="Tìm kiếm mảng công việc"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
          />
        </div>

        {domainBlockError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] font-medium"
          >
            {domainBlockError}
          </div>
        )}

        <div className="divide-y divide-[#EFECE6] border border-[#E2E1DC] rounded-xl overflow-hidden">
          {filteredDomains.map((d) => {
            const taskCount = state.tasks.filter((t) => t.domainId === d.id).length;
            return (
              <div
                key={d.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#5C4033]">{d.code}</span>
                    <span className="text-sm font-semibold text-[#231F1D]">{d.name}</span>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">
                      · {taskCount} công việc
                    </span>
                  </div>
                  <p className="text-xs text-[#57534E] leading-relaxed">{d.description || '—'}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDomain(d);
                      setDomainModalOpen(true);
                    }}
                    aria-label={`Chỉnh sửa mảng ${d.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Sửa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTryDeleteDomain(d)}
                    aria-label={`Xóa mảng ${d.name}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                      taskCount > 0
                        ? 'border-[#E2E1DC] text-[#94A3B8] hover:bg-[#FAF9F6]'
                        : 'border-[#D6D3CD] text-[#DC2626] hover:bg-red-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* 1B. Phân hệ MẪU CÔNG VIỆC (18.2 - 18.7) */}
      {section === 'settings-templates' && (
      <section aria-label="Quản lý mẫu công việc" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#3E2723]">
              Mẫu công việc
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Xây dựng thư viện mẫu công việc lặp lại theo 04+ mảng chuyên môn. Chỉnh sửa hoặc xóa mẫu không ảnh hưởng đến các công việc đã tạo trước đó.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingTemplate(null);
              setTemplateModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04] whitespace-nowrap shrink-0"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            <span>THÊM MẪU CÔNG VIỆC</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              placeholder="Tìm mẫu công việc theo tên, mô tả hoặc công đoạn..."
              aria-label="Tìm kiếm mẫu công việc"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg"
            />
          </div>

          <select
            value={templateDomainFilter}
            onChange={(e) => setTemplateDomainFilter(e.target.value)}
            aria-label="Lọc mẫu công việc theo mảng"
            className="px-2.5 py-1.5 text-xs bg-[#FAF9F6] border border-[#D6D3CD] rounded-lg text-[#3E2723]"
          >
            <option value="ALL">Tất cả mảng công việc</option>
            {state.domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} – {d.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723] cursor-pointer">
            <input
              type="checkbox"
              checked={templateFrequentOnly}
              onChange={(e) => setTemplateFrequentOnly(e.target.checked)}
            />
            <Star className="w-3.5 h-3.5 text-[#B8860B]" />
            <span>Thường xuyên sử dụng</span>
          </label>
        </div>

        {filteredTemplates.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-[#DCD8CF] rounded-lg">
            Không tìm thấy mẫu công việc phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE6] border border-[#E2E1DC] rounded-xl overflow-hidden">
            {filteredTemplates.map((tpl) => {
              const dom = domainMap.get(tpl.domainId);
              return (
                <div
                  key={tpl.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#231F1D]">{tpl.name}</span>
                      {tpl.isFrequent && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A6F04] bg-[#FBF7EB] border border-[#EAD8A6] px-2 py-0.5 rounded">
                          <Star className="w-3 h-3 fill-[#B8860B] text-[#B8860B]" />
                          <span>Thường xuyên</span>
                        </span>
                      )}
                      <span className="font-mono text-xs text-[#5C4033]">
                        · {dom?.name || 'Khác'}
                      </span>
                      <span className="font-mono text-xs text-[#64748B] tabular-nums">
                        · {tpl.stages.length} công đoạn · Ưu tiên: {tpl.defaultPriority} · Đã dùng {tpl.usageCount} lần
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E] leading-relaxed">
                      {tpl.description || 'Chưa có mô tả.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleTemplateFrequent(tpl.id)}
                      aria-label={
                        tpl.isFrequent
                          ? `Bỏ đánh dấu thường xuyên cho ${tpl.name}`
                          : `Đánh dấu thường xuyên cho ${tpl.name}`
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                        tpl.isFrequent
                          ? 'border-[#EAD8A6] bg-[#FBF7EB] text-[#9A6F04]'
                          : 'border-[#D6D3CD] text-[#57534E] hover:bg-[#F6F5F2]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${tpl.isFrequent ? 'fill-[#B8860B]' : ''}`} />
                      <span>{tpl.isFrequent ? 'Ưu tiên mẫu' : 'Đánh dấu'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setViewingTemplate(tpl)}
                      aria-label={`Xem chi tiết mẫu ${tpl.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Chi tiết</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingTemplate(tpl);
                        setTemplateModalOpen(true);
                      }}
                      aria-label={`Chỉnh sửa mẫu ${tpl.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTemplateTarget(tpl)}
                      aria-label={`Xóa mẫu ${tpl.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#DC2626] hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* 2. Cài đặt nhắc nhở, mặc định & hiển thị */}
      {section === 'settings-preferences' && (
      <section aria-label="Thiết lập nhắc nhở và cá nhân hóa giao diện" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-[#3E2723]">
          Thiết lập nhắc nhở &amp; Cá nhân hóa giao diện
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="set-rem-days" className="block text-xs font-medium text-[#3E2723] mb-1">
              Thời gian nhắc nhở mặc định
            </label>
            <select
              id="set-rem-days"
              value={state.settings.defaultReminderDays}
              onChange={(e) =>
                updateSettings({
                  defaultReminderDays: Number(e.target.value) as 2 | 3 | 5 | 7,
                })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg"
            >
              <option value={2}>Trước hạn 02 ngày (Mặc định)</option>
              <option value={3}>Trước hạn 03 ngày</option>
              <option value={5}>Trước hạn 05 ngày</option>
              <option value={7}>Trước hạn 07 ngày</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-def-prio" className="block text-xs font-medium text-[#3E2723] mb-1">
              Mức độ ưu tiên mặc định
            </label>
            <select
              id="set-def-prio"
              value={state.settings.defaultPriority}
              onChange={(e) =>
                updateSettings({ defaultPriority: e.target.value as PriorityLevel })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg"
            >
              <option value="Cao">Cao</option>
              <option value="Trung bình">Trung bình</option>
              <option value="Thấp">Thấp</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-density" className="block text-xs font-medium text-[#3E2723] mb-1">
              Chế độ hiển thị bảng dữ liệu
            </label>
            <select
              id="set-density"
              value={state.settings.density}
              onChange={(e) =>
                updateSettings({ density: e.target.value as 'comfortable' | 'compact' })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg"
            >
              <option value="comfortable">Thoải mái (Tiêu chuẩn)</option>
              <option value="compact">Gọn gàng (Mật độ cao)</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-def-view" className="block text-xs font-medium text-[#3E2723] mb-1">
              Chế độ xem công việc mặc định
            </label>
            <select
              id="set-def-view"
              value={state.settings.defaultTaskView}
              onChange={(e) =>
                updateSettings({ defaultTaskView: e.target.value as TaskViewMode })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg"
            >
              <option value="list">Danh sách (List View)</option>
              <option value="kanban">Kanban</option>
              <option value="timeline">Timeline / Gantt</option>
              <option value="calendar">Lịch công việc</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F0EC]">
          <div>
            <p className="text-xs font-semibold text-[#3E2723]">Thông báo trình duyệt (Web Notification)</p>
            <p className="text-xs text-[#64748B]">
              Nhận cảnh báo tức thời trên trình duyệt khi mở ứng dụng và có lịch thi/công việc đến hạn.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestBrowserNotif}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border ${
              state.settings.browserNotifications
                ? 'bg-[#F0FDF4] border-[#15803D] text-[#15803D]'
                : 'bg-white border-[#D6D3CD] text-[#3E2723] hover:bg-[#F6F5F2]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {state.settings.browserNotifications
                ? 'Đã bật thông báo trình duyệt'
                : 'Cấp quyền thông báo trình duyệt'}
            </span>
          </button>
        </div>
      </section>
      )}

      {/* 3A. Sao lưu, Khôi phục & Xuất nhập Excel */}
      {section === 'settings-backup-excel' && (
      <section aria-label="Sao lưu, Khôi phục và Xuất nhập Excel" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-[#3E2723]">
            Sao lưu, Khôi phục &amp; Xuất nhập Excel
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Dữ liệu luôn được lưu tự động trên trình duyệt và đồng bộ Cloud Firestore (khi đăng nhập Google). Bạn có thể tạo bản sao lưu tệp JSON hoặc nhập dữ liệu hàng loạt từ Excel.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                exportBackupJson(state);
                pushToast('success', 'Đã tải xuống bản sao lưu toàn bộ dữ liệu (.json).');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Sao lưu dữ liệu (.json)</span>
            </button>

            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Khôi phục từ tệp (.json)</span>
              <input type="file" accept=".json" onChange={handleRestoreFilePick} className="hidden" />
            </label>

            <button
              type="button"
              onClick={handleExportAllExcel}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#15803D] text-[#15803D] bg-[#F0FDF4] rounded-lg hover:bg-[#DCFCE7]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất toàn bộ dữ liệu (.xlsx)</span>
            </button>

            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#B8860B] text-[#9A6F04] bg-[#FBF7EB] rounded-lg hover:bg-[#F5E9C8] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Nhập dữ liệu từ Excel (.xlsx)</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleExcelImportPick}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => downloadExcelTemplate(state.domains)}
            className="text-xs font-medium text-[#5C4033] hover:underline"
          >
            Tải tệp Excel mẫu để nhập danh sách công việc
          </button>

          {importErrors.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E] space-y-1">
              <p className="font-semibold">Cảnh báo khi nhập Excel:</p>
              {importErrors.map((err, i) => (
                <p key={i}>• {err}</p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3B. Đồng bộ cơ sở dữ liệu Cloud Firestore */}
      {section === 'settings-cloud-sync' && (
      <section aria-label="Đồng bộ cơ sở dữ liệu Cloud Firestore" className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#3E2723] flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#B8860B]" />
                <span>Đồng bộ cơ sở dữ liệu Cloud Firestore</span>
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                Kết nối tài khoản Google để lưu trữ và đồng bộ dữ liệu công việc theo thời gian thực trên nhiều thiết bị.
              </p>
            </div>
            <button
              type="button"
              disabled={isCheckingAuthDomains}
              onClick={() => recheckAuthorizedDomains()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingAuthDomains ? 'animate-spin' : ''}`} />
              <span>{isCheckingAuthDomains ? 'Đang kiểm tra...' : 'Kiểm tra lại tên miền'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] rounded-lg">
              Gói Firebase: {FIREBASE_PUBLIC_INFO.planLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono bg-[#FAF9F6] border border-[#E2E1DC] text-[#5C4033] rounded-lg">
              DB: {FIREBASE_PUBLIC_INFO.firestoreDatabaseId}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3.5 text-xs space-y-1.5">
              <p className="font-semibold text-[#3E2723]">Trạng thái kết nối</p>
              <p>
                Tài khoản:{' '}
                <strong className="text-[#3E2723]">
                  {authUser
                    ? `${authUser.displayName || authUser.email} (${authUser.email})`
                    : 'Chưa đăng nhập (đang lưu cục bộ)'}
                </strong>
              </p>
              {authUser && (
                <p className="font-mono text-[11px] text-[#64748B] break-all">
                  UID: {authUser.uid}
                </p>
              )}
              <p className="text-[#64748B]">
                Đồng bộ:{' '}
                <strong
                  data-testid="settings-cloud-sync-status"
                  className={
                    cloudSyncStatus === 'synced'
                      ? 'text-[#15803D]'
                      : cloudSyncStatus === 'error'
                      ? 'text-[#DC2626]'
                      : cloudSyncStatus === 'offline' || cloudSyncStatus === 'pending'
                      ? 'text-[#B45309]'
                      : 'text-[#5C4033]'
                  }
                >
                  {cloudSyncStatus === 'synced'
                    ? 'Đã đồng bộ thời gian thực'
                    : cloudSyncStatus === 'syncing'
                    ? 'Đang đồng bộ...'
                    : cloudSyncStatus === 'pending'
                    ? 'Đang chờ đồng bộ các thay đổi cục bộ'
                    : cloudSyncStatus === 'offline'
                    ? 'Mất kết nối Internet (Đang lưu ngoại tuyến IndexedDB)'
                    : cloudSyncStatus === 'error'
                    ? 'Có lỗi đồng bộ'
                    : 'Sẵn sàng khi đăng nhập Google'}
                </strong>
              </p>
              <p className="text-[11px] text-[#78716C]">
                Mạng thiết bị: {isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
                {hasPendingWrites ? ' · Có thay đổi cục bộ chờ đẩy lên Cloud' : ''}
              </p>
            </div>

            <div
              data-testid="firebase-config-diagnostics"
              className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3.5 text-xs space-y-1.5"
            >
              <p className="font-semibold text-[#3E2723]">Thông số cấu hình Firebase Auth</p>
              <p className="text-[#44403C]">
                Project ID:{' '}
                <span className="font-mono font-semibold text-[#3E2723]">
                  {FIREBASE_PUBLIC_INFO.projectId}
                </span>
              </p>
              <p className="text-[#44403C] break-all">
                Auth Domain:{' '}
                <span className="font-mono font-semibold text-[#3E2723]">
                  {FIREBASE_PUBLIC_INFO.authDomain}
                </span>
              </p>
              <p className="text-[#44403C] break-all">
                Tên miền hiện tại:{' '}
                <span className="font-mono font-semibold text-[#3E2723]">
                  {domainAuthStatus?.normalizedHostname ||
                    (typeof window !== 'undefined' ? window.location.hostname : '—')}
                </span>{' '}
                {domainAuthStatus && !domainAuthStatus.fetchFailed && (
                  domainAuthStatus.isAuthorized ? (
                    <span className="inline-flex items-center gap-1 ml-1 text-[#15803D] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã cấp phép
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 ml-1 text-[#DC2626] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Chưa có trong Authorized domains
                    </span>
                  )
                )}
              </p>
            </div>
          </div>

          {(authError || (domainAuthStatus && !domainAuthStatus.fetchFailed && !domainAuthStatus.isAuthorized)) && (
            <div
              role="alert"
              data-testid="firebase-auth-domain-alert"
              className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 space-y-3 text-xs text-[#7F1D1D]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-[#730202]">
                      {authError
                        ? authError.title
                        : `Tên miền "${domainAuthStatus?.normalizedHostname}" chưa nằm trong Authorized domains`}
                    </p>
                    <p className="leading-relaxed">
                      {authError
                        ? authError.message
                        : 'Nếu đăng nhập Google từ tên miền này, Firebase sẽ trả về lỗi auth/unauthorized-domain cho tới khi quản trị viên bổ sung tên miền vào Firebase Authentication.'}
                    </p>
                    {authError?.code && (
                      <p className="font-mono text-[11px] text-[#991B1B]">
                        Mã lỗi Firebase: {authError.code}
                      </p>
                    )}
                  </div>
                </div>
                {authError && (
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="text-[11px] font-medium underline text-[#991B1B] shrink-0"
                  >
                    Ẩn thông báo
                  </button>
                )}
              </div>

              {(authError?.missingDomain || domainAuthStatus?.missingDomain) && (() => {
                const domainToAdd = authError?.missingDomain || domainAuthStatus?.missingDomain || '';
                return (
                  <div className="bg-white border border-[#FCA5A5] rounded-lg p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-[#5C4033] block">
                          Tên miền cần bổ sung vào Authorized domains:
                        </span>
                        <span
                          data-testid="missing-authorized-domain-value"
                          className="font-mono text-xs font-bold text-[#730202] break-all"
                        >
                          {domainToAdd}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyDomain(domainToAdd)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                        >
                          {copiedDomain === domainToAdd ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedDomain === domainToAdd ? 'Đã sao chép' : 'Sao chép tên miền'}</span>
                        </button>
                        <a
                          href={FIREBASE_PUBLIC_INFO.consoleAuthSettingsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#730202] text-white rounded-lg hover:bg-[#560101]"
                        >
                          <span>Mở Firebase Auth Settings</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#44403C]">
                      <li>
                        Truy cập Firebase Console dự án{' '}
                        <span className="font-mono font-semibold">{FIREBASE_PUBLIC_INFO.projectId}</span>{' '}
                        → <strong>Authentication</strong> → <strong>Settings</strong> → <strong>Authorized domains</strong>.
                      </li>
                      <li>
                        Nhấn <strong>Add domain</strong>, dán chính xác{' '}
                        <span className="font-mono font-semibold">{domainToAdd}</span> và nhấn <strong>Add</strong>.
                      </li>
                      <li>
                        Quay lại trang web, nhấn <strong>Kiểm tra lại tên miền</strong> và đăng nhập Google lại.
                      </li>
                    </ol>
                  </div>
                );
              })()}

              {authError && !authError.missingDomain && authError.troubleshootingSteps.length > 0 && (
                <ul className="list-disc list-inside space-y-1 text-[11px] text-[#44403C] bg-white border border-[#FCA5A5] rounded-lg p-3">
                  {authError.troubleshootingSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              )}

              {domainAuthStatus && domainAuthStatus.authorizedDomains.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] font-semibold text-[#5C4033] mb-1">
                    Danh sách Authorized domains hiện có trên dự án Firebase ({domainAuthStatus.authorizedDomains.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {domainAuthStatus.authorizedDomains.map((dom) => (
                      <span
                        key={dom}
                        className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-[#E2E1DC] text-[#3E2723]"
                      >
                        {dom}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {domainAuthStatus && domainAuthStatus.isAuthorized && !authError && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-3 text-xs text-[#166534] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
              <span>
                Tên miền <strong className="font-mono">{domainAuthStatus.normalizedHostname}</strong> đã nằm trong danh sách Authorized domains và sẵn sàng đăng nhập Google.
              </span>
            </div>
          )}

          {!isOnline && (
            <div
              role="status"
              data-testid="offline-sync-banner"
              className="bg-[#FFFBEB] border border-[#F59E0B] rounded-lg p-3 text-xs text-[#92400E] flex items-center gap-2"
            >
              <WifiOff className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>
                Thiết bị đang mất kết nối Internet. Bạn vẫn có thể tạo, sửa công việc và lịch thi bình thường; bộ nhớ đệm IndexedDB và localStorage sẽ tự động đồng bộ khi có mạng trở lại.
              </span>
            </div>
          )}

          {lastSyncError && (
            <div
              role="alert"
              data-testid="cloud-sync-error-banner"
              className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 text-xs text-[#991B1B]"
            >
              <p className="font-semibold">Thông báo đồng bộ Cloud Firestore:</p>
              <p className="mt-0.5 leading-relaxed">{lastSyncError}</p>
            </div>
          )}

          {syncConflicts.length > 0 && (
            <div
              data-testid="sync-conflicts-banner"
              className="bg-[#FFFBEB] border border-[#F59E0B] rounded-lg p-3.5 text-xs text-[#92400E] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>Đã tự động xử lý {syncConflicts.length} xung đột đồng bộ giữa các thiết bị (ưu tiên bản cập nhật mới hơn):</span>
                </p>
                <button
                  type="button"
                  onClick={clearSyncConflicts}
                  className="text-[11px] font-medium underline hover:text-[#78350F]"
                >
                  Đã hiểu
                </button>
              </div>
              <ul className="space-y-1 text-[11px]">
                {syncConflicts.slice(0, 5).map((c) => (
                  <li key={`${c.entityType}-${c.id}-${c.cloudUpdatedAt}`}>
                    • <strong>{c.title}</strong> ({c.entityType}) —{' '}
                    {c.resolution === 'kept_cloud_newer'
                      ? 'Giữ dữ liệu mới hơn trên Cloud'
                      : 'Giữ dữ liệu mới hơn trên thiết bị hiện tại'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Spark Free Quota & Cost Control */}
          <div
            data-testid="spark-quota-panel"
            className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-xl p-4 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#B8860B]" />
                <span className="font-semibold text-[#3E2723]">
                  Kiểm soát hạn mức gói Spark miễn phí (Ước tính trên thiết bị hôm nay:{' '}
                  {formatDisplayDate(sparkUsage.date)})
                </span>
              </div>
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                  sparkQuotaStatus.level === 'critical'
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                    : sparkQuotaStatus.level === 'warning'
                    ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#B45309]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                }`}
              >
                {sparkQuotaStatus.level === 'critical'
                  ? 'Cần kiểm tra hạn mức'
                  : sparkQuotaStatus.level === 'warning'
                  ? 'Đang tăng'
                  : 'An toàn trong gói Spark'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono tabular-nums">
              <div className="bg-white border border-[#E2E1DC] rounded-lg p-2.5">
                <p className="text-[11px] text-[#64748B]">Reads ước tính</p>
                <p className="text-sm font-bold text-[#3E2723]">
                  {sparkUsage.reads.toLocaleString('vi-VN')} / {SPARK_REFERENCE_DAILY_LIMITS.reads.toLocaleString('vi-VN')}
                </p>
                <p className="text-[10px] text-[#78716C]">{sparkQuotaStatus.readPercent}% mốc tham chiếu</p>
              </div>
              <div className="bg-white border border-[#E2E1DC] rounded-lg p-2.5">
                <p className="text-[11px] text-[#64748B]">Writes ước tính</p>
                <p className="text-sm font-bold text-[#3E2723]">
                  {sparkUsage.writes.toLocaleString('vi-VN')} / {SPARK_REFERENCE_DAILY_LIMITS.writes.toLocaleString('vi-VN')}
                </p>
                <p className="text-[10px] text-[#78716C]">{sparkQuotaStatus.writePercent}% mốc tham chiếu</p>
              </div>
              <div className="bg-white border border-[#E2E1DC] rounded-lg p-2.5">
                <p className="text-[11px] text-[#64748B]">Deletes ước tính</p>
                <p className="text-sm font-bold text-[#3E2723]">
                  {sparkUsage.deletes.toLocaleString('vi-VN')} / {SPARK_REFERENCE_DAILY_LIMITS.deletes.toLocaleString('vi-VN')}
                </p>
                <p className="text-[10px] text-[#78716C]">{sparkQuotaStatus.deletePercent}% mốc tham chiếu</p>
              </div>
            </div>

            <p className="text-[11px] text-[#57534E] leading-relaxed">
              {sparkQuotaStatus.message} Ứng dụng bật bộ nhớ đệm IndexedDB đa tab để giảm đọc lặp, bỏ qua ghi khi dữ liệu không thay đổi và chỉ dùng Firebase Authentication + Cloud Firestore (không dùng Cloud Functions, Cloud Storage hay dịch vụ yêu cầu nâng cấp Blaze). Hạn mức miễn phí thực tế theo gói Spark được quản lý trực tiếp trên Firebase Console.
            </p>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <a
                href={FIREBASE_PUBLIC_INFO.consoleUsageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#5C4033] hover:underline"
              >
                <span>Mở Firebase Usage &amp; Billing</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={FIREBASE_PUBLIC_INFO.consoleFirestoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#5C4033] hover:underline"
              >
                <span>Mở dữ liệu Cloud Firestore</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {!authUser ? (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-4 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
              >
                Đăng nhập Google &amp; Đồng bộ ngay
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={syncLocalToCloud}
                  disabled={!isOnline}
                  className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-50"
                >
                  Đẩy dữ liệu hiện tại lên Cloud
                </button>
                <button
                  type="button"
                  onClick={signOutGoogle}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất Google</span>
                </button>
              </>
            )}

            {hasPreSyncBackup && (
              <button
                type="button"
                onClick={restorePreSyncBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#B8860B] text-[#9A6F04] bg-[#FBF7EB] rounded-lg hover:bg-[#F5E9C8]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục bản cục bộ trước khi đồng bộ</span>
              </button>
            )}
          </div>
      </section>
      )}

      {/* Modals */}
      <DomainFormModal
        open={domainModalOpen}
        editingDomain={editingDomain}
        nextCode={generateUniqueDomainCode(state.domains)}
        onCreate={createDomain}
        onUpdate={updateDomain}
        onClose={() => setDomainModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteDomainTarget)}
        title="Xác nhận xóa mảng công việc"
        message={`Mảng công việc "${deleteDomainTarget?.name}" (${deleteDomainTarget?.code}) hiện không có công việc nào. Bạn có chắc chắn muốn xóa mảng này không?`}
        confirmLabel="Xóa mảng công việc"
        onConfirm={() => {
          if (deleteDomainTarget) deleteDomain(deleteDomainTarget.id);
        }}
        onClose={() => setDeleteDomainTarget(null)}
      />

      {pendingRestoreState && backupPreview && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="backup-restore-preview-modal"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E2E1DC] rounded-xl max-w-xl w-full p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#3E2723]">
                  Xem trước &amp; Kiểm tra trùng lặp bản sao lưu (.json)
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Kiểm tra số lượng bản ghi và chọn cách khôi phục an toàn trước khi áp dụng vào dữ liệu hiện tại.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingRestoreState(null)}
                aria-label="Đóng cửa sổ xem trước khôi phục"
                className="p-1 text-[#78716C] hover:text-[#3E2723]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono tabular-nums">
              <div className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E2E1DC]">
                <p className="text-[11px] text-[#64748B]">Tổng trong file</p>
                <p className="font-bold text-[#3E2723]">{backupPreview.totalInBackup.tasks} công việc</p>
                <p className="text-[10px] text-[#78716C]">
                  {backupPreview.totalInBackup.domains} mảng · {backupPreview.totalInBackup.reminders} lịch thi ·{' '}
                  {backupPreview.totalInBackup.inspectionReminders} lịch thanh tra
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0]">
                <p className="text-[11px] text-[#15803D]">Công việc mới chưa có</p>
                <p className="font-bold text-[#15803D]">{backupPreview.newTaskCount}</p>
                <p className="text-[10px] text-[#166534]">
                  +{backupPreview.newDomainCount} mảng · +{backupPreview.newReminderCount} lịch thi · +
                  {backupPreview.newInspectionReminderCount} lịch thanh tra
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#F59E0B]">
                <p className="text-[11px] text-[#B45309]">Bản ghi trùng ID / Mã CV</p>
                <p className="font-bold text-[#B45309]">
                  {backupPreview.duplicateTaskIds + backupPreview.duplicateTaskCodes}
                </p>
                <p className="text-[10px] text-[#92400E]">
                  File mới hơn: {backupPreview.newerInBackupTaskCount} · Hiện tại mới hơn: {backupPreview.newerInCurrentTaskCount}
                </p>
              </div>
            </div>

            {backupPreview.sampleDuplicateCodes.length > 0 && (
              <p className="text-[11px] text-[#57534E]">
                Mã công việc trùng phát hiện:{' '}
                <span className="font-mono font-semibold text-[#5C4033]">
                  {backupPreview.sampleDuplicateCodes.join(', ')}
                </span>
              </p>
            )}

            <div className="space-y-2 text-xs">
              <p className="font-semibold text-[#3E2723]">Chọn phương thức khôi phục:</p>
              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E2E1DC] bg-[#FAF9F6] cursor-pointer">
                <input
                  type="radio"
                  name="restore-mode"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-semibold text-[#3E2723]">
                    Gộp thông minh (Khuyến nghị)
                  </span>
                  <p className="text-[11px] text-[#64748B]">
                    Thêm bản ghi mới và chỉ cập nhật bản ghi trùng nếu bản trong file mới hơn; không ghi đè dữ liệu mới hơn hiện có.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E2E1DC] cursor-pointer">
                <input
                  type="radio"
                  name="restore-mode"
                  checked={restoreMode === 'add_only'}
                  onChange={() => setRestoreMode('add_only')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-semibold text-[#3E2723]">
                    Chỉ thêm dữ liệu mới chưa có (Không sửa dữ liệu hiện tại)
                  </span>
                  <p className="text-[11px] text-[#64748B]">
                    Giữ nguyên 100% các mục đã tồn tại theo ID và Mã công việc, chỉ bổ sung các mục mới.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2]/50 cursor-pointer">
                <input
                  type="radio"
                  name="restore-mode"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-semibold text-[#991B1B]">
                    Thay thế toàn bộ dữ liệu hiện tại bằng file sao lưu
                  </span>
                  <p className="text-[11px] text-[#7F1D1D]">
                    Chỉ dùng khi bạn muốn đưa toàn bộ không gian làm việc về đúng trạng thái của file sao lưu.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE6]">
              <button
                type="button"
                onClick={() => setPendingRestoreState(null)}
                className="px-3.5 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                data-testid="confirm-backup-restore-btn"
                onClick={() => {
                  restoreWorkspaceState(pendingRestoreState, restoreMode);
                  setPendingRestoreState(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
              >
                Xác nhận khôi phục
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingExcelTasks && excelDuplicateCheck && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="excel-task-import-preview-modal"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E2E1DC] rounded-xl max-w-xl w-full p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#3E2723]">
                  Xem trước &amp; Kiểm tra trùng lặp nhập Excel (.xlsx)
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Đã đọc {pendingExcelTasks.length} công việc hợp lệ từ file. Kiểm tra trước khi cấp mã và lưu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingExcelTasks(null)}
                aria-label="Đóng xem trước Excel"
                className="p-1 text-[#78716C] hover:text-[#3E2723]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums">
              <div className="p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0]">
                <p className="text-[11px] text-[#15803D]">Công việc mới</p>
                <p className="text-sm font-bold text-[#15803D]">{excelDuplicateCheck.uniqueTasks.length}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#F59E0B]">
                <p className="text-[11px] text-[#B45309]">Trùng tên + mảng + ngày bắt đầu</p>
                <p className="text-sm font-bold text-[#B45309]">{excelDuplicateCheck.duplicateTasks.length}</p>
              </div>
            </div>

            {excelDuplicateCheck.duplicateTasks.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-[#3E2723] bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excelSkipDuplicates}
                  onChange={(e) => setExcelSkipDuplicates(e.target.checked)}
                />
                <span>
                  Bỏ qua {excelDuplicateCheck.duplicateTasks.length} công việc trùng lặp khi nhập
                </span>
              </label>
            )}

            <div className="border border-[#E2E1DC] rounded-lg divide-y divide-[#EFECE6] max-h-48 overflow-y-auto text-xs">
              {(excelSkipDuplicates ? excelDuplicateCheck.uniqueTasks : pendingExcelTasks)
                .slice(0, 15)
                .map((t, idx) => (
                  <div key={`${t.id}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#231F1D] truncate">{t.title}</span>
                    <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                      Năm {getTaskManagementYear(t)} · {formatDisplayDate(t.currentDueDate)}
                    </span>
                  </div>
                ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE6]">
              <button
                type="button"
                onClick={() => setPendingExcelTasks(null)}
                className="px-3.5 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={
                  (excelSkipDuplicates ? excelDuplicateCheck.uniqueTasks : pendingExcelTasks)
                    .length === 0
                }
                onClick={async () => {
                  const chosen = excelSkipDuplicates
                    ? excelDuplicateCheck.uniqueTasks
                    : pendingExcelTasks;
                  setPendingExcelTasks(null);
                  if (chosen.length > 0) {
                    await importTasksBatch(chosen);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04] disabled:opacity-50"
              >
                Xác nhận nhập ({(excelSkipDuplicates ? excelDuplicateCheck.uniqueTasks : pendingExcelTasks).length} việc)
              </button>
            </div>
          </div>
        </div>
      )}

      <YearFormModal
        open={yearModalOpen}
        editingYear={editingYear}
        linkedTaskCount={
          editingYear
            ? state.tasks.filter((t) => getTaskManagementYear(t) === editingYear.year).length
            : 0
        }
        onCreate={createManagedYear}
        onUpdate={updateManagedYear}
        onClose={() => setYearModalOpen(false)}
      />

      <BulkTransferYearModal
        open={Boolean(transferSourceYear)}
        sourceYear={transferSourceYear}
        availableTargets={sortedYears}
        linkedCount={
          transferSourceYear
            ? state.tasks.filter((t) => getTaskManagementYear(t) === transferSourceYear.year).length
            : 0
        }
        onConfirm={transferAllTasksBetweenYears}
        onClose={() => setTransferSourceYear(null)}
      />

      <ConfirmModal
        open={Boolean(deleteYearTarget)}
        title="Xác nhận xóa năm quản lý"
        message={`"${deleteYearTarget?.name}" hiện không có công việc nào liên kết và không phải năm mặc định. Bạn có chắc chắn muốn xóa năm này khỏi hệ thống không?`}
        confirmLabel="Xác nhận xóa năm"
        onConfirm={() => {
          if (deleteYearTarget) deleteManagedYear(deleteYearTarget.id);
        }}
        onClose={() => setDeleteYearTarget(null)}
      />

      <TemplateFormModal
        open={templateModalOpen}
        editingTemplate={editingTemplate}
        domains={state.domains}
        defaultPriority={state.settings.defaultPriority}
        onCreate={createTemplate}
        onUpdate={updateTemplate}
        onClose={() => setTemplateModalOpen(false)}
      />

      <TemplateDetailModal
        template={viewingTemplate}
        domain={viewingTemplate ? domainMap.get(viewingTemplate.domainId) : undefined}
        onEdit={(tpl) => {
          setEditingTemplate(tpl);
          setTemplateModalOpen(true);
        }}
        onClose={() => setViewingTemplate(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTemplateTarget)}
        title="Xác nhận xóa mẫu công việc"
        message={`Bạn có chắc chắn muốn xóa mẫu "${deleteTemplateTarget?.name}"? Các công việc đã được tạo từ mẫu này trước đây vẫn được giữ nguyên hoàn toàn độc lập.`}
        confirmLabel="Xóa mẫu công việc"
        onConfirm={() => {
          if (deleteTemplateTarget) deleteTemplate(deleteTemplateTarget.id);
        }}
        onClose={() => setDeleteTemplateTarget(null)}
      />
    </div>
  );
};
