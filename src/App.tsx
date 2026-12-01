import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { WorkProvider, useWork } from './context/WorkContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { DashboardView } from './components/DashboardView';
import { TodayWorkPanel } from './components/TodayWorkPanel';
import { TasksWorkspaceView } from './components/TasksWorkspaceView';
import { ExamSchedulesView } from './components/ExamSchedulesView';
import { InspectionSchedulesView } from './components/InspectionSchedulesView';
import { WorkCalendarView } from './components/WorkCalendarView';
import { ActivityLogView } from './components/ActivityLogView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TaskFormModal } from './components/TaskFormModal';
import { TaskDetailModal } from './components/TaskDetailModal';
import {
  ConfirmModal,
  ExamReminderDetailModal,
  ExamReminderModal,
  InspectionReminderDetailModal,
  InspectionReminderModal,
} from './components/ActionModals';
import { ExamReminder, InspectionReminder } from './types/work';

const WorkspaceShell: React.FC = () => {
  const {
    activeNav,
    state,
    nowTick,
    toasts,
    dismissToast,
    selectedExamReminderId,
    closeExamReminderDetail,
    selectedInspectionReminderId,
    closeInspectionReminderDetail,
    openTaskDetail,
    updateExamReminder,
    createExamReminder,
    toggleExamReminderCompleted,
    deleteOrCancelExamReminder,
    updateInspectionReminder,
    createInspectionReminder,
    toggleInspectionReminderCompleted,
    deleteOrCancelInspectionReminder,
  } = useWork();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [activeNav]);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [defaultDomainForNew, setDefaultDomainForNew] = useState<string | undefined>(undefined);

  // Root-level Exam Reminder edit / cancel / delete modals (accessible from Header & Detail modal anywhere)
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamReminder | null>(null);
  const [examConfirmTarget, setExamConfirmTarget] = useState<{
    reminder: ExamReminder;
    mode: 'cancel' | 'delete';
  } | null>(null);

  // Root-level Inspection Reminder edit / cancel / delete modals (accessible from Header & Detail modal anywhere)
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);
  const [editingInspection, setEditingInspection] = useState<InspectionReminder | null>(null);
  const [inspectionConfirmTarget, setInspectionConfirmTarget] = useState<{
    reminder: InspectionReminder;
    mode: 'cancel' | 'delete';
  } | null>(null);

  const editingTask = editingTaskId
    ? state.tasks.find((t) => t.id === editingTaskId) || null
    : null;

  const selectedExamReminder = useMemo(
    () =>
      selectedExamReminderId
        ? state.examReminders.find((r) => r.id === selectedExamReminderId) || null
        : null,
    [selectedExamReminderId, state.examReminders]
  );

  const linkedTaskForExam = useMemo(() => {
    if (!selectedExamReminder?.linkedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedExamReminder.linkedTaskId) || null;
  }, [selectedExamReminder, state.tasks]);

  const examTasks = useMemo(
    () => state.tasks.filter((t) => t.domainId === 'domain-exam'),
    [state.tasks]
  );

  const selectedInspectionReminder = useMemo(
    () =>
      selectedInspectionReminderId
        ? (state.inspectionReminders || []).find((r) => r.id === selectedInspectionReminderId) ||
          null
        : null,
    [selectedInspectionReminderId, state.inspectionReminders]
  );

  const linkedTaskForInspection = useMemo(() => {
    if (!selectedInspectionReminder?.linkedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedInspectionReminder.linkedTaskId) || null;
  }, [selectedInspectionReminder, state.tasks]);

  const inspectionTasks = useMemo(
    () => state.tasks.filter((t) => t.domainId === 'domain-inspect'),
    [state.tasks]
  );

  const openNewTask = (domainId?: string) => {
    setEditingTaskId(null);
    setDefaultDomainForNew(domainId);
    setTaskModalOpen(true);
  };

  const openEditTask = (taskId: string) => {
    setEditingTaskId(taskId);
    setTaskModalOpen(true);
  };

  const resolveDomainFilterId = (): string | undefined => {
    if (activeNav === 'domain-qa') return 'domain-qa';
    if (activeNav === 'domain-exam') return 'domain-exam';
    if (activeNav === 'domain-inspect') return 'domain-inspect';
    if (activeNav === 'domain-other') return 'domain-other';
    if (state.domains.some((d) => d.id === activeNav)) return activeNav;
    return undefined;
  };

  const domainFilterId = resolveDomainFilterId();

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden print:h-auto print:overflow-visible flex bg-[#F6F5F2] text-[#231F1D]">
      <Sidebar mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col lg:h-full print:h-auto">
        <TopHeader
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenNewTaskModal={() => openNewTask(domainFilterId)}
        />

        <main
          ref={mainRef}
          className="flex-1 lg:overflow-y-auto print:overflow-visible p-4 lg:p-6"
        >
          <div className="max-w-[1600px] w-full mx-auto">
          {activeNav === 'dashboard' && <DashboardView />}

          {activeNav === 'today-work' && <TodayWorkPanel />}

          {(activeNav === 'all-tasks' || Boolean(domainFilterId)) && (
            <TasksWorkspaceView
              key={domainFilterId || 'all-tasks'}
              domainFilterId={domainFilterId}
              onOpenNewTask={openNewTask}
              onEditTask={openEditTask}
            />
          )}

          {activeNav === 'exam-schedules' && <ExamSchedulesView />}

          {activeNav === 'inspection-schedules' && <InspectionSchedulesView />}

          {activeNav === 'calendar' && <WorkCalendarView onOpenNewTask={openNewTask} />}

          {activeNav === 'logs' && <ActivityLogView />}
          {activeNav === 'reports' && <ReportsView />}
          {(activeNav === 'settings' || activeNav.startsWith('settings-')) && (
            <SettingsView
              section={
                activeNav === 'settings' || activeNav.startsWith('settings-')
                  ? (activeNav as Parameters<typeof SettingsView>[0]['section'])
                  : 'settings-years'
              }
            />
          )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <TaskFormModal
        open={taskModalOpen}
        editingTask={editingTask}
        defaultDomainId={defaultDomainForNew}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTaskId(null);
        }}
      />

      <TaskDetailModal onEditTask={openEditTask} />

      <ExamReminderDetailModal
        reminder={selectedExamReminder}
        linkedTask={linkedTaskForExam}
        now={nowTick}
        onClose={closeExamReminderDetail}
        onEdit={(rem) => {
          setEditingExam(rem);
          setExamModalOpen(true);
        }}
        onToggleCompleted={toggleExamReminderCompleted}
        onCancel={(rem) => setExamConfirmTarget({ reminder: rem, mode: 'cancel' })}
        onDelete={(rem) => setExamConfirmTarget({ reminder: rem, mode: 'delete' })}
        onOpenLinkedTask={openTaskDetail}
      />

      <ExamReminderModal
        open={examModalOpen}
        editingReminder={editingExam}
        examTasks={examTasks}
        onSave={(data) => {
          if (editingExam) updateExamReminder(editingExam.id, data);
          else createExamReminder(data);
        }}
        onClose={() => {
          setExamModalOpen(false);
          setEditingExam(null);
        }}
      />

      <ConfirmModal
        open={Boolean(examConfirmTarget)}
        title={
          examConfirmTarget?.mode === 'cancel' ? 'Hủy lịch thi / coi thi' : 'Xóa lịch thi / coi thi'
        }
        message={
          examConfirmTarget?.mode === 'cancel'
            ? `Xác nhận hủy lịch "${examConfirmTarget.reminder.title}"? Hệ thống sẽ ngừng hiển thị nhắc lịch trên thanh tiêu đề nhưng vẫn lưu lịch sử.`
            : `Xác nhận xóa lịch "${examConfirmTarget?.reminder.title}"? Công việc Khảo thí liên kết (nếu có) vẫn được giữ nguyên.`
        }
        confirmLabel={examConfirmTarget?.mode === 'cancel' ? 'Xác nhận hủy' : 'Xóa lịch'}
        onConfirm={() => {
          if (examConfirmTarget) {
            deleteOrCancelExamReminder(examConfirmTarget.reminder.id, examConfirmTarget.mode);
            if (examConfirmTarget.mode === 'delete') {
              closeExamReminderDetail();
            }
          }
        }}
        onClose={() => setExamConfirmTarget(null)}
      />

      <InspectionReminderDetailModal
        reminder={selectedInspectionReminder}
        linkedTask={linkedTaskForInspection}
        now={nowTick}
        onClose={closeInspectionReminderDetail}
        onEdit={(rem) => {
          setEditingInspection(rem);
          setInspectionModalOpen(true);
        }}
        onToggleCompleted={toggleInspectionReminderCompleted}
        onCancel={(rem) => setInspectionConfirmTarget({ reminder: rem, mode: 'cancel' })}
        onDelete={(rem) => setInspectionConfirmTarget({ reminder: rem, mode: 'delete' })}
        onOpenLinkedTask={openTaskDetail}
      />

      <InspectionReminderModal
        open={inspectionModalOpen}
        editingReminder={editingInspection}
        inspectionTasks={inspectionTasks}
        onSave={(data) => {
          if (editingInspection) updateInspectionReminder(editingInspection.id, data);
          else createInspectionReminder(data);
        }}
        onClose={() => {
          setInspectionModalOpen(false);
          setEditingInspection(null);
        }}
      />

      <ConfirmModal
        open={Boolean(inspectionConfirmTarget)}
        title={
          inspectionConfirmTarget?.mode === 'cancel'
            ? 'Hủy lịch thanh tra'
            : 'Xóa lịch thanh tra'
        }
        message={
          inspectionConfirmTarget?.mode === 'cancel'
            ? `Xác nhận hủy lịch "${inspectionConfirmTarget.reminder.title}"? Hệ thống sẽ ngừng hiển thị nhắc lịch trên thanh tiêu đề nhưng vẫn lưu lịch sử.`
            : `Xác nhận xóa lịch "${inspectionConfirmTarget?.reminder.title}"? Công việc Thanh tra liên kết (nếu có) vẫn được giữ nguyên.`
        }
        confirmLabel={inspectionConfirmTarget?.mode === 'cancel' ? 'Xác nhận hủy' : 'Xóa lịch'}
        onConfirm={() => {
          if (inspectionConfirmTarget) {
            deleteOrCancelInspectionReminder(
              inspectionConfirmTarget.reminder.id,
              inspectionConfirmTarget.mode
            );
            if (inspectionConfirmTarget.mode === 'delete') {
              closeInspectionReminderDetail();
            }
          }
        }}
        onClose={() => setInspectionConfirmTarget(null)}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 no-print"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs font-medium ${
                t.type === 'error'
                  ? 'bg-red-50 border-red-200 text-[#991B1B]'
                  : t.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-[#92400E]'
                  : t.type === 'success'
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                  : 'bg-white border-[#DCD8CF] text-[#3E2723]'
              }`}
            >
              <span className="leading-relaxed">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Đóng thông báo"
                className="p-0.5 rounded hover:bg-black/5 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <WorkProvider>
        <WorkspaceShell />
      </WorkProvider>
    </ErrorBoundary>
  );
}
