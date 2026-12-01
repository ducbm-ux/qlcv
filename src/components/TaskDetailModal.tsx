import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BookmarkPlus,
  CalendarClock,
  CheckCircle2,
  Copy,
  Edit3,
  GripVertical,
  History,
  Lock,
  MessageSquarePlus,
  Paperclip,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { AttachmentItem, PriorityLevel, StageStatus, WorkStage } from '../types/work';
import {
  calculateTaskProgress,
  checkSequentialStageWarning,
  formatDisplayDate,
  formatDisplayDateTime,
  getDeadlineStatus,
  getTaskManagementYear,
  getVietnamTodayIso,
  isYearLocked,
  sortManagedYearsNewestFirst,
} from '../utils/workRules';
import {
  DeadlineStatusDisplay,
  PriorityDisplay,
  ProgressBar,
  TaskStatusDisplay,
} from './StatusBadge';
import {
  CompleteTaskModal,
  ConfirmModal,
  ExtensionModal,
  PauseTaskModal,
} from './ActionModals';
import { SaveAsTemplateModal } from './TemplateModals';
import { VietnameseDateInput } from './VietnameseDateInput';

interface TaskDetailModalProps {
  onEditTask: (taskId: string) => void;
}

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({ onEditTask }) => {
  const {
    state,
    selectedTaskId,
    closeTaskDetail,
    updateTask,
    deleteTask,
    duplicateTask,
    transferTaskDomain,
    transferTaskYear,
    pauseTask,
    resumeTask,
    completeTaskWithDate,
    extendTask,
    addStage,
    updateStage,
    deleteStage,
    duplicateStage,
    reorderStages,
    extendStage,
    addWorkNote,
    saveTaskAsTemplate,
    openTaskDetail,
    pushToast,
  } = useWork();

  const task = useMemo(
    () => state.tasks.find((t) => t.id === selectedTaskId) || null,
    [state.tasks, selectedTaskId]
  );

  const todayStr = getVietnamTodayIso(new Date());

  // Local modals/forms state
  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [saveTemplateModalOpen, setSaveTemplateModalOpen] = useState(false);
  const [extendTarget, setExtendTarget] = useState<{
    type: 'task' | 'stage';
    id: string;
    title: string;
    initialDueDate: string;
    currentDueDate: string;
  } | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(false);
  const [confirmDeleteStage, setConfirmDeleteStage] = useState<WorkStage | null>(null);
  const [transferDomainId, setTransferDomainId] = useState('');
  const [showTransferBox, setShowTransferBox] = useState(false);
  const [transferYearTarget, setTransferYearTarget] = useState<number>(0);
  const [showTransferYearBox, setShowTransferYearBox] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);

  // Add Stage form
  const [addingStage, setAddingStage] = useState(false);
  const [stTitle, setStTitle] = useState('');
  const [stDesc, setStDesc] = useState('');
  const [stStart, setStStart] = useState('');
  const [stDue, setStDue] = useState('');
  const [stStartErr, setStStartErr] = useState<string | null>(null);
  const [stDueErr, setStDueErr] = useState<string | null>(null);
  const [stPrio, setStPrio] = useState<PriorityLevel>('Trung bình');
  const [stSeq, setStSeq] = useState(true);
  const [stNotes, setStNotes] = useState('');

  // Edit Stage inline
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editStTitle, setEditStTitle] = useState('');
  const [editStDesc, setEditStDesc] = useState('');
  const [editStPrio, setEditStPrio] = useState<PriorityLevel>('Trung bình');
  const [editStSeq, setEditStSeq] = useState(true);
  const [editStNotes, setEditStNotes] = useState('');

  // Sequential warning confirmation
  const [seqWarningPrompt, setSeqWarningPrompt] = useState<{
    stageId: string;
    nextStatus: StageStatus;
    warningText: string;
  } | null>(null);

  // Drag & Drop state for stages
  const [dragStageId, setDragStageId] = useState<string | null>(null);

  // Append-only Note form
  const [noteTargetType, setNoteTargetType] = useState<'task' | 'stage'>('task');
  const [noteTargetStageId, setNoteTargetStageId] = useState('');
  const [notePerformed, setNotePerformed] = useState('');
  const [noteResult, setNoteResult] = useState('');
  const [noteDifficulties, setNoteDifficulties] = useState('');
  const [noteNext, setNoteNext] = useState('');
  const [noteAttachments, setNoteAttachments] = useState<AttachmentItem[]>([]);

  if (!task) return null;

  const domain = state.domains.find((d) => d.id === task.domainId);
  const taskManagementYear = getTaskManagementYear(task);
  const yearLocked = isYearLocked(taskManagementYear, state.managedYears);
  const sortedManagedYears = sortManagedYearsNewestFirst(state.managedYears);
  const progress = calculateTaskProgress(task);
  const deadlineStatus = getDeadlineStatus(
    task.currentDueDate,
    task.status === 'Hoàn thành',
    todayStr
  );
  const sortedStages = [...task.stages].sort((a, b) => a.order - b.order);
  const taskLogs = state.activityLogs.filter((l) => l.taskId === task.id);

  // Combine task workNotes + stage workNotes chronologically
  const allNotes = [
    ...task.workNotes,
    ...task.stages.flatMap((s) => s.workNotes || []),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Combine task extensions + stage extensions
  const allExtensions = [
    ...task.extensions,
    ...task.stages.flatMap((s) => s.extensions || []),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const latestTaskExtension =
    task.extensions.length > 0 ? task.extensions[task.extensions.length - 1] : null;

  const handleToggleStageComplete = (stage: WorkStage) => {
    const nextStatus: StageStatus =
      stage.status === 'Hoàn thành' ? 'Đang thực hiện' : 'Hoàn thành';

    if (nextStatus === 'Hoàn thành') {
      const warning = checkSequentialStageWarning(sortedStages, stage.id);
      if (warning) {
        setSeqWarningPrompt({ stageId: stage.id, nextStatus, warningText: warning });
        return;
      }
    }
    updateStage(task.id, stage.id, {
      status: nextStatus,
      actualCompletedDate: nextStatus === 'Hoàn thành' ? todayStr : undefined,
    });
  };

  const handleMoveStage = (stageId: string, direction: -1 | 1) => {
    const ids = sortedStages.map((s) => s.id);
    const idx = ids.indexOf(stageId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return;
    [ids[idx], ids[targetIdx]] = [ids[targetIdx], ids[idx]];
    reorderStages(task.id, ids);
  };

  const handleDropStage = (targetStageId: string) => {
    if (!dragStageId || dragStageId === targetStageId) return;
    const ids = sortedStages.map((s) => s.id);
    const fromIdx = ids.indexOf(dragStageId);
    const toIdx = ids.indexOf(targetStageId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [removed] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, removed);
    reorderStages(task.id, ids);
    setDragStageId(null);
  };

  const handleAddStageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stTitle.trim()) {
      pushToast('error', 'Vui lòng nhập tên công đoạn.');
      return;
    }
    if (stStartErr) {
      pushToast('error', stStartErr);
      return;
    }
    if (stDueErr) {
      pushToast('error', stDueErr);
      return;
    }
    if (stStart && stDue && stDue < stStart) {
      pushToast('error', 'Hạn hoàn thành công đoạn phải lớn hơn hoặc bằng ngày bắt đầu.');
      return;
    }
    addStage(task.id, {
      title: stTitle,
      description: stDesc,
      startDate: stStart,
      initialDueDate: stDue,
      priority: stPrio,
      sequential: stSeq,
      notes: stNotes,
    });
    setStTitle('');
    setStDesc('');
    setStStart('');
    setStDue('');
    setStNotes('');
    setAddingStage(false);
  };

  const handleNoteFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const added: AttachmentItem[] = [];
    for (const f of files) {
      added.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
      });
    }
    setNoteAttachments((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleTaskAttachmentPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const added: AttachmentItem[] = [];
    for (const f of files) {
      let dataUrl: string | undefined;
      if (f.size <= 300_000) {
        dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(f);
        });
      }
      added.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
        dataUrl,
      });
    }
    updateTask(task.id, { attachments: [...task.attachments, ...added] });
    pushToast('success', `Đã đính kèm ${added.length} tài liệu.`);
    e.target.value = '';
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !notePerformed.trim() &&
      !noteResult.trim() &&
      !noteDifficulties.trim() &&
      !noteNext.trim()
    ) {
      pushToast('error', 'Vui lòng nhập ít nhất một nội dung ghi chú.');
      return;
    }
    const targetId =
      noteTargetType === 'stage' && noteTargetStageId ? noteTargetStageId : task.id;
    addWorkNote(task.id, {
      targetType: noteTargetType === 'stage' && noteTargetStageId ? 'stage' : 'task',
      targetId,
      performedContent: notePerformed,
      achievedResult: noteResult,
      difficulties: noteDifficulties,
      nextSteps: noteNext,
      attachments: noteAttachments,
    });
    setNotePerformed('');
    setNoteResult('');
    setNoteDifficulties('');
    setNoteNext('');
    setNoteAttachments([]);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex justify-end">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết công việc ${task.title}`}
        className="w-full max-w-5xl bg-[#F6F5F2] h-full overflow-y-auto shadow-2xl border-l border-[#DCD8CF]"
      >
        {/* Top sticky bar */}
        <div className="sticky top-0 z-20 bg-white border-b border-[#E2E1DC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span className="font-mono font-semibold text-[#5C4033]">{task.code}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-medium text-[#3E2723]">Năm QL: {taskManagementYear}</span>
              <span aria-hidden="true">·</span>
              <span>{domain?.name || 'Khác'}</span>
              <span aria-hidden="true">·</span>
              <TaskStatusDisplay status={task.status} />
              <span aria-hidden="true">·</span>
              <DeadlineStatusDisplay status={deadlineStatus} />
            </div>
            <h2 className="font-display text-lg font-bold text-[#3E2723] mt-0.5 leading-snug">
              {task.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={yearLocked}
              onClick={() => onEditTask(task.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#3E2723] hover:bg-[#F6F5F2] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Sửa</span>
            </button>

            <button
              type="button"
              disabled={yearLocked}
              onClick={() =>
                setExtendTarget({
                  type: 'task',
                  id: task.id,
                  title: task.title,
                  initialDueDate: task.initialDueDate,
                  currentDueDate: task.currentDueDate,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#B45309] hover:bg-[#FFFBEB] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Gia hạn</span>
            </button>

            {task.status === 'Tạm hoãn' ? (
              <button
                type="button"
                disabled={yearLocked}
                onClick={() => resumeTask(task.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>Tiếp tục thực hiện</span>
              </button>
            ) : (
              task.status !== 'Hoàn thành' && (
                <>
                  <button
                    type="button"
                    disabled={yearLocked}
                    onClick={() => setPauseModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white rounded-lg text-[#5C4033] hover:bg-[#F6F5F2] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Tạm hoãn</span>
                  </button>
                  <button
                    type="button"
                    disabled={yearLocked}
                    onClick={() => setCompleteModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Hoàn thành</span>
                  </button>
                </>
              )
            )}

            <button
              type="button"
              onClick={closeTaskDetail}
              aria-label="Đóng chi tiết công việc"
              className="p-2 rounded-lg border border-[#D6D3CD] text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Năm đã khóa banner */}
          {yearLocked && (
            <div
              role="status"
              className="bg-[#F1F5F9] border border-[#94A3B8] rounded-xl p-4 flex items-start gap-3"
            >
              <Lock className="w-4 h-4 text-[#334155] shrink-0 mt-0.5" />
              <div className="text-xs text-[#334155] leading-relaxed">
                <p className="font-semibold">
                  Năm quản lý {taskManagementYear} đang ở trạng thái ĐÃ KHÓA (Chế độ chỉ xem)
                </p>
                <p className="mt-0.5">
                  Toàn bộ thao tác chỉnh sửa, gia hạn, cập nhật công đoạn, thêm ghi chú hoặc chuyển năm cho công việc này đã được khóa để bảo toàn dữ liệu lịch sử. Vào{' '}
                  <strong>Cài đặt &gt; QUẢN LÝ NĂM</strong> để mở khóa khi cần thiết.
                </p>
              </div>
            </div>
          )}

          {/* Tạm hoãn banner if paused */}
          {task.status === 'Tạm hoãn' && (
            <div className="bg-[#F1F5F9] border border-[#CBD5E1] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#334155]">
                  Công việc đang ở trạng thái TẠM HOÃN (từ {formatDisplayDateTime(task.pausedAt)})
                </p>
                <p className="text-xs text-[#475569] mt-1">
                  Lý do tạm hoãn: <strong>{task.pauseReason}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={yearLocked}
                onClick={() => resumeTask(task.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>Tiếp tục thực hiện</span>
              </button>
            </div>
          )}

          {/* 3. Tiến độ tổng thể */}
          <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                  Tiến độ thực hiện tổng thể
                </h3>
                <p className="text-xs text-[#64748B]">
                  {task.stages.length > 0
                    ? `Tính tự động theo công đoạn: ${
                        task.stages.filter((s) => s.status === 'Hoàn thành').length
                      }/${task.stages.length} công đoạn đã hoàn thành.`
                    : 'Công việc chưa chia công đoạn — có thể cập nhật tiến độ thủ công (0–100%).'}
                </p>
              </div>
              <span className="font-mono text-xl font-bold tabular-nums text-[#3E2723]">
                {progress}%
              </span>
            </div>
            <ProgressBar value={progress} status={task.status} showLabel={false} heightClass="h-3" />
            {task.stages.length === 0 && task.status !== 'Tạm hoãn' && !yearLocked && (
              <div className="flex items-center gap-3 pt-1">
                <label htmlFor="manual-progress-range" className="text-xs text-[#57534E]">
                  Điều chỉnh tiến độ thủ công:
                </label>
                <input
                  id="manual-progress-range"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={task.manualProgress}
                  onChange={(e) =>
                    updateTask(task.id, { manualProgress: Number(e.target.value) })
                  }
                  className="flex-1 max-w-xs accent-[#5C4033]"
                />
                <span className="font-mono text-xs tabular-nums text-[#3E2723]">
                  {task.manualProgress}%
                </span>
              </div>
            )}
          </section>

          {/* 1. Thông tin chung & 4. Thời hạn và gia hạn */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                  1. Thông tin chung
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSaveTemplateModalOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#EAD8A6] bg-[#FBF7EB] rounded-md text-[#9A6F04] hover:bg-[#F5E9C8]"
                  >
                    <BookmarkPlus className="w-3 h-3" />
                    <span>Lưu thành mẫu</span>
                  </button>
                  <button
                    type="button"
                    disabled={yearLocked || isDuplicating}
                    onClick={async () => {
                      if (isDuplicating) return;
                      setIsDuplicating(true);
                      try {
                        const cloned = await duplicateTask(task.id);
                        if (cloned) openTaskDetail(cloned.id);
                      } finally {
                        setIsDuplicating(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#D6D3CD] rounded-md text-[#3E2723] hover:bg-[#F6F5F2] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{isDuplicating ? 'Đang nhân bản...' : 'Nhân bản'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={yearLocked}
                    onClick={() => {
                      setTransferDomainId(task.domainId);
                      setShowTransferBox((s) => !s);
                      setShowTransferYearBox(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#D6D3CD] rounded-md text-[#3E2723] hover:bg-[#F6F5F2] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>Chuyển mảng</span>
                  </button>
                  <button
                    type="button"
                    disabled={yearLocked}
                    onClick={() => {
                      const fallbackTarget =
                        sortedManagedYears.find(
                          (y) => y.year !== taskManagementYear && y.status !== 'Đã khóa'
                        )?.year || taskManagementYear;
                      setTransferYearTarget(fallbackTarget);
                      setShowTransferYearBox((s) => !s);
                      setShowTransferBox(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#D6D3CD] rounded-md text-[#5C4033] hover:bg-[#F6F5F2] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>Chuyển năm</span>
                  </button>
                  <button
                    type="button"
                    disabled={yearLocked}
                    onClick={() => setConfirmDeleteTask(true)}
                    aria-label="Xóa công việc này"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#D6D3CD] rounded-md text-[#DC2626] hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>

              {showTransferBox && !yearLocked && (
                <div className="flex items-center gap-2 bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-2.5">
                  <select
                    value={transferDomainId}
                    onChange={(e) => setTransferDomainId(e.target.value)}
                    aria-label="Chọn mảng công việc đích"
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-md"
                  >
                    {state.domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} – {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      transferTaskDomain(task.id, transferDomainId);
                      setShowTransferBox(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-md"
                  >
                    Chuyển
                  </button>
                </div>
              )}

              {showTransferYearBox && !yearLocked && (
                <div className="flex items-center gap-2 bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-2.5">
                  <select
                    value={transferYearTarget}
                    onChange={(e) => setTransferYearTarget(Number(e.target.value))}
                    aria-label="Chọn năm quản lý đích"
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D6D3CD] rounded-md"
                  >
                    {sortedManagedYears.map((y) => (
                      <option
                        key={y.id}
                        value={y.year}
                        disabled={y.status === 'Đã khóa' || y.year === taskManagementYear}
                      >
                        {y.name}
                        {y.year === taskManagementYear ? ' (Hiện tại)' : ''}
                        {y.status === 'Đã khóa' ? ' (Đã khóa)' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={
                      transferYearTarget === taskManagementYear ||
                      isYearLocked(transferYearTarget, state.managedYears)
                    }
                    onClick={() => {
                      const res = transferTaskYear(task.id, transferYearTarget);
                      if (res.ok) setShowTransferYearBox(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-md disabled:opacity-40"
                  >
                    Chuyển năm
                  </button>
                </div>
              )}

              <p className="text-xs text-[#44403C] leading-relaxed">
                {task.description || 'Chưa có mô tả chi tiết.'}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F1F0EC] text-xs">
                <div>
                  <span className="text-[#64748B] block">Năm quản lý</span>
                  <span className="font-mono font-semibold text-[#3E2723] mt-0.5 inline-block">
                    Năm {taskManagementYear}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Mức độ ưu tiên</span>
                  <div className="mt-0.5">
                    <PriorityDisplay priority={task.priority} />
                  </div>
                </div>
                <div>
                  <span className="text-[#64748B] block">Trạng thái xử lý</span>
                  <div className="mt-0.5">
                    <TaskStatusDisplay status={task.status} />
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <span className="text-[#64748B] block">Ghi chú tóm tắt</span>
                  <span className="text-[#231F1D]">{task.notesSummary || '—'}</span>
                </div>
                {task.status === 'Chờ xử lý' && (
                  <div className="col-span-2 sm:col-span-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-2.5 space-y-0.5">
                    <span className="text-[#92400E] font-semibold block">
                      Thông tin chờ xử lý
                      {task.waitingSince ? ` (từ ${formatDisplayDateTime(task.waitingSince)})` : ''}
                    </span>
                    <span className="text-[#44403C]">
                      {task.waitingReason || task.notesSummary || 'Đang chờ phản hồi / phê duyệt xử lý.'}
                    </span>
                  </div>
                )}
                {task.sourceTemplateName && (
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-[#64748B] block">Khởi tạo từ mẫu</span>
                    <span className="text-[#5C4033] font-medium">{task.sourceTemplateName}</span>
                  </div>
                )}
              </div>
            </section>

            {/* 4. Thời hạn và gia hạn */}
            <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                  4. Thời hạn và gia hạn
                </h3>
                <button
                  type="button"
                  disabled={yearLocked}
                  onClick={() =>
                    setExtendTarget({
                      type: 'task',
                      id: task.id,
                      title: task.title,
                      initialDueDate: task.initialDueDate,
                      currentDueDate: task.currentDueDate,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#FBF7EB] border border-[#EAD8A6] rounded-md text-[#9A6F04] hover:bg-[#F5E9C8] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Gia hạn công việc</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-3">
                <div>
                  <span className="text-[#64748B] block">Ngày bắt đầu</span>
                  <span className="font-mono font-semibold tabular-nums text-[#231F1D]">
                    {formatDisplayDate(task.startDate)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Hạn ban đầu</span>
                  <span className="font-mono font-semibold tabular-nums text-[#231F1D]">
                    {formatDisplayDate(task.initialDueDate)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Hạn hiện tại</span>
                  <span className="font-mono font-semibold tabular-nums text-[#5C4033]">
                    {formatDisplayDate(task.currentDueDate)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Hoàn thành thực tế</span>
                  <span className="font-mono font-semibold tabular-nums text-[#15803D]">
                    {task.actualCompletedDate ? formatDisplayDate(task.actualCompletedDate) : '—'}
                  </span>
                </div>
              </div>

              <div className="text-xs space-y-1">
                <p className="text-[#44403C]">
                  Số lần gia hạn công việc:{' '}
                  <strong className="font-mono tabular-nums text-[#3E2723]">
                    {task.extensions.length} lần
                  </strong>
                </p>
                {latestTaskExtension && (
                  <p className="text-[#57534E]">
                    Lý do gia hạn gần nhất: <em>{latestTaskExtension.reason}</em>
                  </p>
                )}
              </div>

              {allExtensions.length > 0 && (
                <div className="border-t border-[#F1F0EC] pt-2.5 space-y-2 max-h-40 overflow-y-auto">
                  <p className="text-[11px] font-semibold text-[#64748B]">
                    Lịch sử các lần gia hạn (không thể ghi đè)
                  </p>
                  {allExtensions.map((ext, i) => (
                    <div key={ext.id} className="text-xs bg-[#FAF9F6] border border-[#EFECE6] rounded-lg p-2.5">
                      <div className="flex items-center justify-between gap-2 font-medium text-[#3E2723]">
                        <span>
                          #{allExtensions.length - i} ·{' '}
                          {ext.targetType === 'stage' ? `Công đoạn: ${ext.targetTitle}` : 'Công việc chính'}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                          Ngày gia hạn: {formatDisplayDate(ext.extendedAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#57534E] font-mono tabular-nums mt-0.5">
                        Ban đầu: {formatDisplayDate(ext.initialDueDate)} · Trước đó:{' '}
                        {formatDisplayDate(ext.previousDueDate)} → Mới:{' '}
                        <strong className="text-[#B45309]">{formatDisplayDate(ext.newDueDate)}</strong>
                      </p>
                      <p className="text-xs text-[#231F1D] mt-1">Lý do: {ext.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 2. Danh sách công đoạn */}
          <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                  2. Danh sách công đoạn ({sortedStages.length})
                </h3>
                <p className="text-xs text-[#64748B]">
                  Kéo thả hoặc dùng nút mũi tên để sắp xếp thứ tự. Đánh dấu hoàn thành từng công đoạn để tự động cập nhật tiến độ.
                </p>
              </div>
              <button
                type="button"
                disabled={yearLocked}
                onClick={() => {
                  setStStart('');
                  setStDue('');
                  setAddingStage((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm công đoạn mới</span>
              </button>
            </div>

            {addingStage && !yearLocked && (
              <form
                onSubmit={handleAddStageSubmit}
                className="bg-[#F8F7F4] border border-[#DCD8CF] rounded-xl p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="new-stage-title" className="block text-xs font-medium text-[#3E2723] mb-1">
                      Tên công đoạn *
                    </label>
                    <input
                      id="new-stage-title"
                      type="text"
                      value={stTitle}
                      onChange={(e) => setStTitle(e.target.value)}
                      placeholder="Nhập tên công đoạn..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-stage-prio" className="block text-xs font-medium text-[#3E2723] mb-1">
                      Ưu tiên
                    </label>
                    <select
                      id="new-stage-prio"
                      value={stPrio}
                      onChange={(e) => setStPrio(e.target.value as PriorityLevel)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg"
                    >
                      <option value="Cao">Cao</option>
                      <option value="Trung bình">Trung bình</option>
                      <option value="Thấp">Thấp</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="new-stage-start" className="block text-xs font-medium text-[#3E2723] mb-1">
                      Ngày bắt đầu (dd/mm/yyyy)
                    </label>
                    <VietnameseDateInput
                      id="new-stage-start"
                      compact
                      value={stStart}
                      onChange={setStStart}
                      onValidityChange={setStStartErr}
                      ariaLabel="Ngày bắt đầu công đoạn"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-stage-due" className="block text-xs font-medium text-[#3E2723] mb-1">
                      Hạn hoàn thành (dd/mm/yyyy)
                    </label>
                    <VietnameseDateInput
                      id="new-stage-due"
                      compact
                      value={stDue}
                      onChange={setStDue}
                      onValidityChange={setStDueErr}
                      ariaLabel="Hạn hoàn thành công đoạn"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-xs text-[#3E2723]">
                      <input
                        type="checkbox"
                        checked={stSeq}
                        onChange={(e) => setStSeq(e.target.checked)}
                      />
                      <span>Thực hiện tuần tự</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label htmlFor="new-stage-desc" className="block text-xs font-medium text-[#3E2723] mb-1">
                    Nội dung cần thực hiện
                  </label>
                  <input
                    id="new-stage-desc"
                    type="text"
                    value={stDesc}
                    onChange={(e) => setStDesc(e.target.value)}
                    placeholder="Chi tiết công việc cần thực hiện ở công đoạn này..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingStage(false)}
                    className="px-3 py-1.5 text-xs border border-[#D6D3CD] rounded-lg bg-white text-[#3E2723]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg"
                  >
                    Thêm công đoạn
                  </button>
                </div>
              </form>
            )}

            {sortedStages.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-[#DCD8CF] rounded-lg">
                Công việc này chưa chia công đoạn. Nhấn "Thêm công đoạn mới" để thiết lập quy trình thực hiện.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedStages.map((st, idx) => {
                  const hasStageDue = Boolean(st.currentDueDate && st.currentDueDate.length >= 10);
                  const stDeadline = hasStageDue
                    ? getDeadlineStatus(
                        st.currentDueDate,
                        st.status === 'Hoàn thành',
                        todayStr
                      )
                    : null;
                  const isEditingThis = editingStageId === st.id;
                  return (
                    <div
                      key={st.id}
                      draggable={!isEditingThis && !yearLocked}
                      onDragStart={() => {
                        if (!yearLocked) setDragStageId(st.id);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (!yearLocked) handleDropStage(st.id);
                      }}
                      className={`border border-[#E2E1DC] rounded-xl p-3.5 bg-[#FDFCFB] transition-colors ${
                        dragStageId === st.id ? 'opacity-60 border-[#B8860B]' : ''
                      }`}
                    >
                      {isEditingThis ? (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={editStTitle}
                              onChange={(e) => setEditStTitle(e.target.value)}
                              aria-label="Sửa tên công đoạn"
                              className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-md bg-white"
                            />
                            <select
                              value={editStPrio}
                              onChange={(e) => setEditStPrio(e.target.value as PriorityLevel)}
                              aria-label="Sửa ưu tiên công đoạn"
                              className="px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-md bg-white"
                            >
                              <option value="Cao">Cao</option>
                              <option value="Trung bình">Trung bình</option>
                              <option value="Thấp">Thấp</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={editStDesc}
                            onChange={(e) => setEditStDesc(e.target.value)}
                            placeholder="Nội dung thực hiện..."
                            className="w-full px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-md bg-white"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-xs text-[#3E2723]">
                              <input
                                type="checkbox"
                                checked={editStSeq}
                                onChange={(e) => setEditStSeq(e.target.checked)}
                              />
                              <span>Tuần tự</span>
                            </label>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingStageId(null)}
                                className="px-3 py-1 text-xs border border-[#D6D3CD] rounded-md bg-white"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  updateStage(task.id, st.id, {
                                    title: editStTitle,
                                    description: editStDesc,
                                    priority: editStPrio,
                                    sequential: editStSeq,
                                    notes: editStNotes,
                                  });
                                  setEditingStageId(null);
                                }}
                                className="px-3 py-1 text-xs font-medium bg-[#5C4033] text-white rounded-md"
                              >
                                Lưu
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className="mt-0.5 text-[#A8A29E] cursor-grab shrink-0"
                              title="Kéo thả để đổi thứ tự"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                            <button
                              type="button"
                              disabled={yearLocked}
                              onClick={() => handleToggleStageComplete(st)}
                              aria-label={
                                st.status === 'Hoàn thành'
                                  ? `Bỏ đánh dấu hoàn thành công đoạn ${st.title}`
                                  : `Đánh dấu hoàn thành công đoạn ${st.title}`
                              }
                              className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                st.status === 'Hoàn thành'
                                  ? 'bg-[#15803D] border-[#15803D] text-white'
                                  : 'bg-white border-[#A8A29E] hover:border-[#5C4033]'
                              }`}
                            >
                              {st.status === 'Hoàn thành' && <CheckCircle2 className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[#5C4033]">
                                  Bước {st.order}.
                                </span>
                                <span
                                  className={`text-xs font-semibold ${
                                    st.status === 'Hoàn thành'
                                      ? 'line-through text-[#64748B]'
                                      : 'text-[#231F1D]'
                                  }`}
                                >
                                  {st.title}
                                </span>
                                <span className="text-[11px] text-[#78716C]">
                                  · {st.sequential ? 'Tuần tự' : 'Độc lập'}
                                </span>
                              </div>
                              {st.description && (
                                <p className="text-xs text-[#57534E]">{st.description}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                                <span className="font-mono tabular-nums">
                                  {st.startDate ? formatDisplayDate(st.startDate) : 'Chưa rõ ngày bắt đầu'} →{' '}
                                  {st.currentDueDate ? formatDisplayDate(st.currentDueDate) : 'Chưa đặt hạn'}
                                </span>
                                <TaskStatusDisplay status={st.status} />
                                {stDeadline && <DeadlineStatusDisplay status={stDeadline} />}
                                <PriorityDisplay priority={st.priority} />
                                {st.actualCompletedDate && (
                                  <span className="font-mono text-[#15803D]">
                                    Xong ngày {formatDisplayDate(st.actualCompletedDate)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={yearLocked || idx === 0}
                              onClick={() => handleMoveStage(st.id, -1)}
                              aria-label={`Đưa công đoạn ${st.title} lên`}
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#57534E] hover:bg-[#F1F0EC] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={yearLocked || idx === sortedStages.length - 1}
                              onClick={() => handleMoveStage(st.id, 1)}
                              aria-label={`Đưa công đoạn ${st.title} xuống`}
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#57534E] hover:bg-[#F1F0EC] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            {st.status !== 'Hoàn thành' && (
                              <button
                                type="button"
                                disabled={yearLocked}
                                onClick={() =>
                                  updateStage(task.id, st.id, {
                                    status: st.status === 'Tạm hoãn' ? 'Đang thực hiện' : 'Tạm hoãn',
                                  })
                                }
                                title={st.status === 'Tạm hoãn' ? 'Tiếp tục công đoạn' : 'Tạm dừng công đoạn'}
                                aria-label={
                                  st.status === 'Tạm hoãn'
                                    ? `Tiếp tục công đoạn ${st.title}`
                                    : `Tạm dừng công đoạn ${st.title}`
                                }
                                className="p-1.5 border border-[#E2E1DC] rounded text-[#5C4033] hover:bg-[#F1F0EC] disabled:opacity-30"
                              >
                                {st.status === 'Tạm hoãn' ? (
                                  <PlayCircle className="w-3.5 h-3.5" />
                                ) : (
                                  <PauseCircle className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={yearLocked}
                              onClick={() =>
                                setExtendTarget({
                                  type: 'stage',
                                  id: st.id,
                                  title: st.title,
                                  initialDueDate: st.initialDueDate,
                                  currentDueDate: st.currentDueDate,
                                })
                              }
                              aria-label={`Gia hạn công đoạn ${st.title}`}
                              title="Gia hạn công đoạn"
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#B45309] hover:bg-[#FFFBEB] disabled:opacity-30"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={yearLocked}
                              onClick={() => duplicateStage(task.id, st.id)}
                              aria-label={`Sao chép công đoạn ${st.title}`}
                              title="Sao chép công đoạn"
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#57534E] hover:bg-[#F1F0EC] disabled:opacity-30"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={yearLocked}
                              onClick={() => {
                                setEditingStageId(st.id);
                                setEditStTitle(st.title);
                                setEditStDesc(st.description);
                                setEditStPrio(st.priority);
                                setEditStSeq(st.sequential);
                                setEditStNotes(st.notes);
                              }}
                              aria-label={`Chỉnh sửa công đoạn ${st.title}`}
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#3E2723] hover:bg-[#F1F0EC] disabled:opacity-30"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={yearLocked}
                              onClick={() => setConfirmDeleteStage(st)}
                              aria-label={`Xóa công đoạn ${st.title}`}
                              className="p-1.5 border border-[#E2E1DC] rounded text-[#DC2626] hover:bg-red-50 disabled:opacity-30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 5 & 6. Ghi chú & Nhật ký thực hiện (Append-only) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-4">
              <h3 className="font-display text-sm font-semibold text-[#3E2723] flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-[#B8860B]" />
                <span>5. Cập nhật ghi chú mới (Không ghi đè lịch sử cũ)</span>
              </h3>

              <form onSubmit={handleAddNoteSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[#3E2723] mb-1">
                      Đối tượng ghi chú
                    </label>
                    <select
                      value={noteTargetType}
                      onChange={(e) => setNoteTargetType(e.target.value as 'task' | 'stage')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg"
                    >
                      <option value="task">Công việc chính</option>
                      {sortedStages.length > 0 && <option value="stage">Công đoạn cụ thể</option>}
                    </select>
                  </div>
                  {noteTargetType === 'stage' && sortedStages.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-[#3E2723] mb-1">
                        Chọn công đoạn
                      </label>
                      <select
                        value={noteTargetStageId || sortedStages[0]?.id}
                        onChange={(e) => setNoteTargetStageId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-lg"
                      >
                        {sortedStages.map((s) => (
                          <option key={s.id} value={s.id}>
                            Bước {s.order}: {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3E2723] mb-1">
                    Nội dung đã thực hiện
                  </label>
                  <textarea
                    rows={2}
                    value={notePerformed}
                    onChange={(e) => setNotePerformed(e.target.value)}
                    placeholder="Mô tả công việc đã triển khai..."
                    className="w-full px-3 py-1.5 text-xs border border-[#D6D3CD] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3E2723] mb-1">
                    Kết quả đạt được
                  </label>
                  <input
                    type="text"
                    value={noteResult}
                    onChange={(e) => setNoteResult(e.target.value)}
                    placeholder="Sản phẩm, minh chứng hoặc kết quả cụ thể..."
                    className="w-full px-3 py-1.5 text-xs border border-[#D6D3CD] rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[#3E2723] mb-1">
                      Khó khăn, vướng mắc
                    </label>
                    <input
                      type="text"
                      value={noteDifficulties}
                      onChange={(e) => setNoteDifficulties(e.target.value)}
                      placeholder="Nếu có..."
                      className="w-full px-3 py-1.5 text-xs border border-[#D6D3CD] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3E2723] mb-1">
                      Nội dung cần tiếp tục xử lý
                    </label>
                    <input
                      type="text"
                      value={noteNext}
                      onChange={(e) => setNoteNext(e.target.value)}
                      placeholder="Bước xử lý tiếp theo..."
                      className="w-full px-3 py-1.5 text-xs border border-[#D6D3CD] rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[#D6D3CD] rounded-lg text-[#3E2723] ${
                      yearLocked ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-[#F6F5F2]'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Đính kèm tệp ({noteAttachments.length})</span>
                    <input
                      type="file"
                      multiple
                      disabled={yearLocked}
                      onChange={handleNoteFilePick}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={yearLocked}
                    className="px-4 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Lưu vào nhật ký ghi chú
                  </button>
                </div>
              </form>

              <div className="border-t border-[#EFECE6] pt-3 space-y-2.5 max-h-72 overflow-y-auto">
                <p className="text-xs font-semibold text-[#64748B]">
                  6. Lịch sử ghi chú ({allNotes.length})
                </p>
                {allNotes.length === 0 ? (
                  <p className="text-xs text-[#78716C]">Chưa có ghi chú nào được cập nhật.</p>
                ) : (
                  allNotes.map((n) => (
                    <div key={n.id} className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#5C4033]">
                          {n.targetType === 'stage' ? `Công đoạn: ${n.targetTitle}` : 'Công việc chính'}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                          {formatDisplayDateTime(n.createdAt)}
                        </span>
                      </div>
                      {n.performedContent && (
                        <p className="text-[#231F1D]">
                          <strong>Đã thực hiện:</strong> {n.performedContent}
                        </p>
                      )}
                      {n.achievedResult && (
                        <p className="text-[#15803D]">
                          <strong>Kết quả:</strong> {n.achievedResult}
                        </p>
                      )}
                      {n.difficulties && (
                        <p className="text-[#B45309]">
                          <strong>Vướng mắc:</strong> {n.difficulties}
                        </p>
                      )}
                      {n.nextSteps && (
                        <p className="text-[#44403C]">
                          <strong>Tiếp tục xử lý:</strong> {n.nextSteps}
                        </p>
                      )}
                      {n.attachments.length > 0 && (
                        <p className="text-[11px] text-[#64748B]">
                          Tệp: {n.attachments.map((a) => a.name).join(', ')}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* 7. Tài liệu đính kèm & 8. Lịch sử thay đổi */}
            <div className="space-y-5">
              <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-[#3E2723]">
                    7. Tài liệu đính kèm ({task.attachments.length})
                  </h3>
                  <label
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] ${
                      yearLocked ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-[#F6F5F2]'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Thêm tài liệu</span>
                    <input
                      type="file"
                      multiple
                      disabled={yearLocked}
                      onChange={handleTaskAttachmentPick}
                      className="hidden"
                    />
                  </label>
                </div>
                {task.attachments.length === 0 ? (
                  <p className="text-xs text-[#64748B]">Chưa có tài liệu đính kèm.</p>
                ) : (
                  <ul className="divide-y divide-[#F1F0EC]">
                    {task.attachments.map((att) => (
                      <li key={att.id} className="py-2 flex items-center justify-between text-xs gap-2">
                        <div className="min-w-0">
                          {att.dataUrl ? (
                            <a
                              href={att.dataUrl}
                              download={att.name}
                              className="font-medium text-[#5C4033] hover:underline truncate block"
                            >
                              {att.name}
                            </a>
                          ) : (
                            <span className="font-medium text-[#231F1D] truncate block">{att.name}</span>
                          )}
                          <span className="text-[11px] text-[#64748B] font-mono">
                            {Math.max(1, Math.round(att.size / 1024))} KB · {formatDisplayDateTime(att.uploadedAt)}
                          </span>
                        </div>
                        {!yearLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTask(task.id, {
                                attachments: task.attachments.filter((a) => a.id !== att.id),
                              })
                            }
                            aria-label={`Xóa tệp ${att.name}`}
                            className="text-xs text-[#DC2626] hover:underline shrink-0"
                          >
                            Gỡ
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="bg-white border border-[#E2E1DC] rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-[#3E2723] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#5C4033]" />
                  <span>8. Lịch sử thay đổi &amp; Nhật ký hệ thống ({taskLogs.length})</span>
                </h3>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F0EC]">
                  {taskLogs.length === 0 ? (
                    <p className="text-xs text-[#64748B]">Chưa có lịch sử biến động.</p>
                  ) : (
                    taskLogs.map((log) => (
                      <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#231F1D]">{log.summary}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B] shrink-0">
                            {formatDisplayDateTime(log.timestamp)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#57534E]">{log.details}</p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-modals */}
      <PauseTaskModal
        open={pauseModalOpen}
        taskTitle={task.title}
        currentProgress={progress}
        onSubmit={(reason) => pauseTask(task.id, reason)}
        onClose={() => setPauseModalOpen(false)}
      />

      <CompleteTaskModal
        open={completeModalOpen}
        taskTitle={task.title}
        onSubmit={(date) => completeTaskWithDate(task.id, date)}
        onClose={() => setCompleteModalOpen(false)}
      />

      {extendTarget && (
        <ExtensionModal
          open={Boolean(extendTarget)}
          targetTitle={extendTarget.title}
          initialDueDate={extendTarget.initialDueDate}
          currentDueDate={extendTarget.currentDueDate}
          onSubmit={(data) =>
            extendTarget.type === 'task'
              ? extendTask(task.id, data)
              : extendStage(task.id, extendTarget.id, data)
          }
          onClose={() => setExtendTarget(null)}
        />
      )}

      <ConfirmModal
        open={confirmDeleteTask}
        title="Xác nhận xóa công việc"
        message={`Bạn có chắc chắn muốn xóa công việc "${task.title}" (${task.code})? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa công việc"
        onConfirm={() => deleteTask(task.id)}
        onClose={() => setConfirmDeleteTask(false)}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteStage)}
        title="Xác nhận xóa công đoạn"
        message={`Xác nhận xóa công đoạn "${confirmDeleteStage?.title}"? Tiến độ công việc sẽ được tính lại tự động.`}
        confirmLabel="Xóa công đoạn"
        onConfirm={() => {
          if (confirmDeleteStage) deleteStage(task.id, confirmDeleteStage.id);
        }}
        onClose={() => setConfirmDeleteStage(null)}
      />

      {seqWarningPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-display text-sm font-semibold text-[#3E2723]">
                  Cảnh báo thứ tự công đoạn tuần tự
                </h4>
                <p className="text-xs text-[#44403C] mt-1.5 leading-relaxed">
                  {seqWarningPrompt.warningText}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSeqWarningPrompt(null)}
                className="px-3.5 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723]"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={() => {
                  updateStage(task.id, seqWarningPrompt.stageId, {
                    status: seqWarningPrompt.nextStatus,
                    actualCompletedDate: todayStr,
                  });
                  setSeqWarningPrompt(null);
                }}
                className="px-3.5 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg"
              >
                Vẫn cập nhật hoàn thành
              </button>
            </div>
          </div>
        </div>
      )}

      <SaveAsTemplateModal
        open={saveTemplateModalOpen}
        task={task}
        domains={state.domains}
        onSave={(input) => saveTaskAsTemplate(task.id, input)}
        onClose={() => setSaveTemplateModalOpen(false)}
      />
    </div>
  );
};
