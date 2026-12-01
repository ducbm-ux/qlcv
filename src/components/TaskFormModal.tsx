import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Layers, Paperclip, Plus, Sparkles, Star, Trash2, X } from 'lucide-react';
import {
  AttachmentItem,
  PriorityLevel,
  TaskStatus,
  WorkStage,
  WorkTask,
  WorkTemplate,
} from '../types/work';
import { useWork } from '../context/WorkContext';
import {
  addDaysToIsoDate,
  diffDaysBetweenDates,
  DraftStageFromTemplate,
  getEffectiveCreationYear,
  getTaskManagementYear,
  getVietnamTodayIso,
  instantiateDraftStagesFromTemplate,
  isValidIsoCalendarDate,
  isYearLocked,
  recalculateDraftStagesForStartDate,
  sortManagedYearsNewestFirst,
} from '../utils/workRules';
import { getNextTaskCodePreview } from '../utils/taskCode';
import { VietnameseDateInput } from './VietnameseDateInput';

interface TaskFormModalProps {
  open: boolean;
  editingTask: WorkTask | null;
  defaultDomainId?: string;
  onClose: () => void;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  open,
  editingTask,
  defaultDomainId,
  onClose,
}) => {
  const { state, selectedYear, createTask, updateTask, transferTaskYear, openTaskDetail } = useWork();
  const today = getVietnamTodayIso(new Date());

  const [createMode, setCreateMode] = useState<'manual' | 'template'>('manual');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [selectedTemplateName, setSelectedTemplateName] = useState('');
  const [showRecalcPrompt, setShowRecalcPrompt] = useState(false);

  const [title, setTitle] = useState('');
  const [domainId, setDomainId] = useState('');
  const [managementYear, setManagementYear] = useState<number>(() =>
    getEffectiveCreationYear(selectedYear, state.settings.defaultYear, state.managedYears)
  );
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [initialDueDate, setInitialDueDate] = useState('');
  const [startDateError, setStartDateError] = useState<string | null>(null);
  const [dueDateError, setDueDateError] = useState<string | null>(null);
  const [stageDateErrors, setStageDateErrors] = useState<Record<number, string | null>>({});
  const [priority, setPriority] = useState<PriorityLevel>(state.settings.defaultPriority);
  const [status, setStatus] = useState<TaskStatus>('Chưa thực hiện');
  const [notesSummary, setNotesSummary] = useState('');
  const [waitingReason, setWaitingReason] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [draftStages, setDraftStages] = useState<DraftStageFromTemplate[]>([]);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sortedTemplates = useMemo(() => {
    return [...(state.templates || [])].sort((a, b) => {
      if (a.isFrequent !== b.isFrequent) return a.isFrequent ? -1 : 1;
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [state.templates]);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setCreateMode('manual');
      setSelectedTemplateId('');
      setSelectedTemplateName('');
      setShowRecalcPrompt(false);
      setTitle(editingTask.title);
      setDomainId(editingTask.domainId);
      setManagementYear(getTaskManagementYear(editingTask));
      setDescription(editingTask.description);
      setStartDate(editingTask.startDate);
      setInitialDueDate(editingTask.initialDueDate);
      setPriority(editingTask.priority);
      setStatus(editingTask.status);
      setNotesSummary(editingTask.notesSummary);
      setWaitingReason(editingTask.waitingReason || '');
      setAttachments(editingTask.attachments);
      setDraftStages([]);
    } else {
      const effectiveYear = getEffectiveCreationYear(
        selectedYear,
        state.settings.defaultYear,
        state.managedYears
      );
      setCreateMode('manual');
      setSelectedTemplateId('');
      setSelectedTemplateName('');
      setShowRecalcPrompt(false);
      setTitle('');
      setDomainId(defaultDomainId || state.domains[0]?.id || 'domain-qa');
      setManagementYear(effectiveYear);
      setDescription('');
      setStartDate('');
      setInitialDueDate('');
      setPriority(state.settings.defaultPriority);
      setStatus('Chưa thực hiện');
      setNotesSummary('');
      setWaitingReason('');
      setAttachments([]);
      setDraftStages([]);
    }
    setStartDateError(null);
    setDueDateError(null);
    setStageDateErrors({});
    setError('');
    setIsSubmitting(false);
  }, [
    open,
    editingTask,
    defaultDomainId,
    selectedYear,
    state.domains,
    state.managedYears,
    state.settings.defaultYear,
    state.settings.defaultPriority,
  ]);

  if (!open) return null;

  const sortedManagedYears = sortManagedYearsNewestFirst(state.managedYears);
  const editingLockedYear = editingTask
    ? isYearLocked(getTaskManagementYear(editingTask), state.managedYears)
    : false;

  const previewCode = editingTask
    ? editingTask.code
    : getNextTaskCodePreview(managementYear, state.taskCounters, state.tasks).code;

  const effectiveStatus = editingTask && editingTask.stages.length > 0 ? editingTask.status : status;

  const applyTemplate = (template: WorkTemplate) => {
    const hasStart = Boolean(startDate);
    const instantiated = hasStart
      ? instantiateDraftStagesFromTemplate(template, startDate)
      : [...(template.stages || [])]
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            title: s.title,
            description: s.description || '',
            offsetDays: Math.max(0, Number(s.offsetDays) || 0),
            dueDate: '',
            sequential: Boolean(s.sequential),
            notes: s.defaultNotes || '',
          }));
    const maxStageDue = hasStart
      ? instantiated.reduce((maxD, s) => (s.dueDate > maxD ? s.dueDate : maxD), startDate)
      : '';
    setCreateMode('template');
    setSelectedTemplateId(template.id);
    setSelectedTemplateName(template.name);
    setTitle(template.name);
    setDomainId(template.domainId || state.domains[0]?.id || 'domain-qa');
    setDescription(template.description || '');
    setNotesSummary(template.defaultNotes || '');
    setPriority(template.defaultPriority || state.settings.defaultPriority);
    setDraftStages(instantiated);
    setInitialDueDate(maxStageDue);
    setShowRecalcPrompt(false);
    setError('');
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (!editingTask && draftStages.length > 0 && nextStart) {
      setShowRecalcPrompt(true);
    }
  };

  const handleRecalculateStageDates = () => {
    if (!startDate) return;
    const recalculated = recalculateDraftStagesForStartDate(draftStages, startDate);
    setDraftStages(recalculated);
    const maxStageDue = recalculated.reduce(
      (maxD, s) => (s.dueDate > maxD ? s.dueDate : maxD),
      startDate
    );
    setInitialDueDate(maxStageDue);
    setShowRecalcPrompt(false);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added: AttachmentItem[] = [];
    for (const file of files) {
      let dataUrl: string | undefined;
      if (file.size <= 300_000) {
        dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
      }
      added.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
        dataUrl,
      });
    }
    setAttachments((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!title.trim()) {
      setError('Vui lòng nhập tên công việc.');
      return;
    }
    if (!domainId) {
      setError('Vui lòng chọn mảng công việc.');
      return;
    }
    if (startDateError) {
      setError(startDateError);
      return;
    }
    if (!editingTask && dueDateError) {
      setError(dueDateError);
      return;
    }
    if (!startDate || !isValidIsoCalendarDate(startDate) || !initialDueDate || !isValidIsoCalendarDate(initialDueDate)) {
      setError('Vui lòng nhập đầy đủ ngày bắt đầu và hạn hoàn thành hợp lệ (dd/mm/yyyy).');
      return;
    }
    if (!editingTask) {
      const firstInvalidStage = Object.entries(stageDateErrors).find(([, msg]) => Boolean(msg));
      if (firstInvalidStage) {
        setError(`Công đoạn ${Number(firstInvalidStage[0]) + 1}: ${firstInvalidStage[1]}`);
        return;
      }
      for (let i = 0; i < draftStages.length; i += 1) {
        const ds = draftStages[i];
        if (ds.dueDate && !isValidIsoCalendarDate(ds.dueDate)) {
          setError(`Hạn hoàn thành công đoạn ${i + 1} không hợp lệ (định dạng dd/mm/yyyy).`);
          return;
        }
      }
    }
    if (editingLockedYear) {
      setError(`Năm quản lý ${getTaskManagementYear(editingTask!)} đang bị khóa. Không thể chỉnh sửa công việc.`);
      return;
    }
    if (isYearLocked(managementYear, state.managedYears)) {
      setError(`Năm quản lý ${managementYear} đang bị khóa. Vui lòng chọn năm khác chưa bị khóa.`);
      return;
    }
    if (initialDueDate < startDate) {
      setError('Hạn hoàn thành phải lớn hơn hoặc bằng ngày bắt đầu.');
      return;
    }

    if (editingTask) {
      if (managementYear !== getTaskManagementYear(editingTask)) {
        const transferRes = transferTaskYear(editingTask.id, managementYear);
        if (!transferRes.ok) {
          setError(transferRes.error || 'Không thể chuyển năm quản lý cho công việc.');
          return;
        }
      }
      updateTask(editingTask.id, {
        title,
        domainId,
        description,
        startDate,
        priority,
        status: effectiveStatus,
        notesSummary,
        waitingReason: effectiveStatus === 'Chờ xử lý' ? waitingReason.trim() : '',
        attachments,
      });
      onClose();
    } else {
      const stagesToCreate: Omit<WorkStage, 'id' | 'extensions' | 'workNotes'>[] =
        draftStages
          .filter((s) => s.title.trim().length > 0)
          .map((s, idx) => ({
            order: idx + 1,
            title: s.title.trim(),
            description: s.description.trim(),
            startDate,
            initialDueDate: s.dueDate || '',
            currentDueDate: s.dueDate || '',
            status: 'Chưa thực hiện',
            priority,
            sequential: s.sequential,
            notes: s.notes.trim(),
          }));

      setIsSubmitting(true);
      try {
        const created = await createTask({
          title,
          domainId,
          managementYear,
          description,
          startDate,
          initialDueDate,
          priority,
          status,
          notesSummary,
          waitingReason: status === 'Chờ xử lý' ? waitingReason.trim() : undefined,
          sourceTemplateId:
            createMode === 'template' && selectedTemplateId ? selectedTemplateId : undefined,
          sourceTemplateName:
            createMode === 'template' && selectedTemplateName ? selectedTemplateName : undefined,
          attachments,
          stages: stagesToCreate,
        });
        if (created) {
          onClose();
          openTaskDetail(created.id);
        }
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-form-title"
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white border border-[#DCD8CF] rounded-xl shadow-xl"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-[#EFECE6] px-6 py-4 flex items-center justify-between">
          <div>
            <h2 id="task-form-title" className="font-display text-base font-bold text-[#3E2723]">
              {editingTask ? 'CHỈNH SỬA THÔNG TIN CÔNG VIỆC' : 'THÊM CÔNG VIỆC'}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {editingTask ? (
                <>
                  Mã công việc cố định:{' '}
                  <span data-testid="task-form-code-preview" className="font-mono font-semibold text-[#5C4033]">
                    {previewCode}
                  </span>
                </>
              ) : (
                <>
                  Tự động cấp khi lưu theo năm {managementYear} · Dự kiến:{' '}
                  <span data-testid="task-form-code-preview" className="font-mono font-semibold text-[#5C4033]">
                    {previewCode}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu công việc"
            className="p-1.5 rounded-lg text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Creation mode switcher: Manual vs From Template */}
          {!editingTask && (
            <div className="space-y-3 bg-[#F8F7F4] border border-[#E2E1DC] rounded-xl p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#3E2723] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#B8860B]" />
                  Hình thức khởi tạo công việc
                </span>
                <div className="inline-flex rounded-lg border border-[#D6D3CD] bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMode('manual');
                      setSelectedTemplateId('');
                      setSelectedTemplateName('');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      createMode === 'manual'
                        ? 'bg-[#5C4033] text-white'
                        : 'text-[#3E2723] hover:bg-[#F6F5F2]'
                    }`}
                  >
                    Nhập thủ công
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode('template')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      createMode === 'template'
                        ? 'bg-[#5C4033] text-white'
                        : 'text-[#3E2723] hover:bg-[#F6F5F2]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    Tạo từ mẫu có sẵn ({sortedTemplates.length})
                  </button>
                </div>
              </div>

              {createMode === 'template' && (
                <div className="space-y-2.5 pt-1">
                  {sortedTemplates.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      Chưa có mẫu công việc nào. Bạn có thể tạo mẫu trong mục Cài đặt → Mẫu công việc.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="template-picker-select"
                          className="block text-[11px] font-medium text-[#5C4033] mb-1"
                        >
                          Chọn mẫu công việc (ưu tiên mẫu thường dùng)
                        </label>
                        <select
                          id="template-picker-select"
                          value={selectedTemplateId}
                          onChange={(e) => {
                            const tpl = sortedTemplates.find((t) => t.id === e.target.value);
                            if (tpl) applyTemplate(tpl);
                          }}
                          className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
                        >
                          <option value="">-- Chọn một mẫu công việc --</option>
                          {sortedTemplates.map((tpl) => {
                            const d = state.domains.find((dom) => dom.id === tpl.domainId);
                            return (
                              <option key={tpl.id} value={tpl.id}>
                                {tpl.isFrequent ? '★ ' : ''}
                                {tpl.name} ({d ? d.code : 'MCV'} · {tpl.stages.length} công đoạn)
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {sortedTemplates.slice(0, 5).map((tpl) => {
                          const active = selectedTemplateId === tpl.id;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => applyTemplate(tpl)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-md border transition-colors ${
                                active
                                  ? 'bg-[#B8860B]/15 border-[#B8860B] text-[#3E2723] font-semibold'
                                  : 'bg-white border-[#DCD8CF] text-[#44403C] hover:border-[#B8860B]'
                              }`}
                            >
                              {tpl.isFrequent && (
                                <Star className="w-3 h-3 text-[#B8860B] fill-[#B8860B]" />
                              )}
                              <span className="truncate max-w-[200px]">{tpl.name}</span>
                              <span className="font-mono text-[#64748B]">
                                ({tpl.stages.length})
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {selectedTemplateId && (
                        <p className="text-[11px] text-[#5C4033]">
                          Đã nạp thông tin từ mẫu{' '}
                          <span className="font-semibold">"{selectedTemplateName}"</span>. Công việc
                          mới sẽ được tạo độc lập và không làm thay đổi mẫu gốc.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="task-auto-code" className="block text-xs font-medium text-[#3E2723] mb-1">
                Mã công việc (tự động)
              </label>
              <input
                id="task-auto-code"
                type="text"
                readOnly
                value={previewCode}
                title={
                  editingTask
                    ? 'Mã công việc được giữ nguyên cố định trong suốt vòng đời công việc'
                    : `Mã công việc sẽ tự động cấp theo cấu trúc CV-${managementYear}-Thứ tự khi lưu`
                }
                className="w-full px-3 py-2 text-xs font-mono font-semibold bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg text-[#5C4033]"
              />
            </div>
            <div>
              <label htmlFor="task-management-year" className="block text-xs font-medium text-[#3E2723] mb-1">
                Năm quản lý *
              </label>
              <select
                id="task-management-year"
                value={managementYear}
                disabled={editingLockedYear}
                onChange={(e) => setManagementYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-[#D6D3CD] rounded-lg bg-white disabled:bg-[#F6F5F2] focus:outline-none focus:border-[#B8860B]"
              >
                {sortedManagedYears.map((y) => (
                  <option key={y.id} value={y.year} disabled={y.status === 'Đã khóa'}>
                    {y.name} {y.status === 'Đã khóa' ? '(Đã khóa)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="task-domain-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Mảng công việc *
              </label>
              <select
                id="task-domain-select"
                value={domainId}
                onChange={(e) => setDomainId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                {state.domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} – {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-title-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Tên công việc *
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nhập tên công việc cụ thể..."
              className="w-full px-3 py-2 text-sm border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label htmlFor="task-desc-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Nội dung công việc
            </label>
            <textarea
              id="task-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả chi tiết phạm vi, mục tiêu và đầu ra của công việc..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="task-start-date" className="block text-xs font-medium text-[#3E2723] mb-1">
                Ngày bắt đầu (dd/mm/yyyy) *
              </label>
              <VietnameseDateInput
                id="task-start-date"
                required
                value={startDate}
                onChange={handleStartDateChange}
                onValidityChange={setStartDateError}
                ariaLabel="Ngày bắt đầu"
              />
            </div>

            <div>
              <label htmlFor="task-due-date" className="block text-xs font-medium text-[#3E2723] mb-1">
                Hạn hoàn thành {editingTask ? '(Ban đầu)' : '(dd/mm/yyyy) *'}
              </label>
              <VietnameseDateInput
                id="task-due-date"
                required={!editingTask}
                disabled={Boolean(editingTask)}
                value={initialDueDate}
                onChange={setInitialDueDate}
                onValidityChange={setDueDateError}
                ariaLabel="Hạn hoàn thành"
                title={editingTask ? 'Sử dụng chức năng Gia hạn để thay đổi hạn hoàn thành' : 'Định dạng dd/mm/yyyy'}
              />
            </div>

            <div>
              <label htmlFor="task-priority-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Mức độ ưu tiên
              </label>
              <select
                id="task-priority-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                <option value="Cao">Cao</option>
                <option value="Trung bình">Trung bình</option>
                <option value="Thấp">Thấp</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-status-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Trạng thái
              </label>
              <select
                id="task-status-select"
                value={status}
                disabled={Boolean(editingTask && editingTask.stages.length > 0)}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white disabled:bg-[#F6F5F2] focus:outline-none focus:border-[#B8860B]"
              >
                <option value="Chưa thực hiện">Chưa thực hiện</option>
                <option value="Đang thực hiện">Đang thực hiện</option>
                <option value="Chờ xử lý">Chờ xử lý</option>
                <option value="Hoàn thành">Hoàn thành</option>
                <option value="Tạm hoãn">Tạm hoãn</option>
              </select>
            </div>
          </div>

          {effectiveStatus === 'Chờ xử lý' && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3">
              <label
                htmlFor="task-waiting-reason"
                className="block text-xs font-semibold text-[#5C4033] mb-1"
              >
                Lý do đang chờ xử lý
              </label>
              <input
                id="task-waiting-reason"
                type="text"
                value={waitingReason}
                onChange={(e) => setWaitingReason(e.target.value)}
                placeholder="Ví dụ: Đang chờ phê duyệt từ Ban Giám hiệu hoặc phản hồi đơn vị liên quan..."
                className="w-full px-3 py-2 text-xs bg-white border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
          )}

          {showRecalcPrompt && !editingTask && draftStages.length > 0 && (
            <div className="bg-[#FDFBF5] border border-[#B8860B]/40 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-[#3E2723]">
                <CalendarClock className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
                <span>
                  Ngày bắt đầu vừa thay đổi. Hệ thống gợi ý tính lại thời hạn cho{' '}
                  <strong className="font-mono">{draftStages.length}</strong> công đoạn theo số ngày
                  tương đối từ ngày bắt đầu mới.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRecalculateStageDates}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[#5C4033] text-white rounded-md hover:bg-[#3E2723]"
                >
                  Áp dụng tính lại
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecalcPrompt(false)}
                  className="px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] bg-white text-[#3E2723] rounded-md hover:bg-[#F6F5F2]"
                >
                  Giữ nguyên
                </button>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="task-notes-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ghi chú
            </label>
            <input
              id="task-notes-input"
              type="text"
              value={notesSummary}
              onChange={(e) => setNotesSummary(e.target.value)}
              placeholder="Thông tin phối hợp, đầu mối liên hệ hoặc lưu ý..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          {/* Attachments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#3E2723]">Tệp đính kèm</span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg cursor-pointer hover:bg-[#F6F5F2] text-[#3E2723]">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Chọn tài liệu</span>
                <input type="file" multiple onChange={handleFilePick} className="hidden" />
              </label>
            </div>
            {attachments.length > 0 && (
              <ul className="space-y-1.5 bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-2.5">
                {attachments.map((att) => (
                  <li key={att.id} className="flex items-center justify-between text-xs">
                    <span className="truncate text-[#231F1D]">
                      {att.name}{' '}
                      <span className="text-[#64748B] font-mono">
                        ({Math.max(1, Math.round(att.size / 1024))} KB)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                      aria-label={`Gỡ tệp ${att.name}`}
                      className="text-[#DC2626] hover:underline ml-2"
                    >
                      Gỡ
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quick initial stages builder on creation */}
          {!editingTask && (
            <div className="border-t border-[#EFECE6] pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-[#3E2723]">
                    Danh sách công đoạn thực hiện ({draftStages.length})
                  </span>
                  <p className="text-[11px] text-[#64748B]">
                    Nhập hạn hoàn thành cụ thể hoặc số ngày tương đối (+ngày) tính từ ngày bắt đầu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const defaultOffset =
                      startDate && initialDueDate
                        ? Math.max(0, diffDaysBetweenDates(startDate, initialDueDate))
                        : 0;
                    setDraftStages((prev) => [
                      ...prev,
                      {
                        title: '',
                        description: '',
                        offsetDays: defaultOffset,
                        dueDate: initialDueDate || '',
                        sequential: true,
                        notes: '',
                      },
                    ]);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm công đoạn</span>
                </button>
              </div>
              {draftStages.map((ds, idx) => (
                <div
                  key={idx}
                  className="bg-[#F8F7F4] p-2.5 rounded-lg border border-[#E2E1DC] space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[#5C4033] w-5">{idx + 1}.</span>
                    <input
                      type="text"
                      value={ds.title}
                      aria-label={`Tên công đoạn nháp ${idx + 1}`}
                      onChange={(e) =>
                        setDraftStages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      placeholder={`Tên công đoạn ${idx + 1}...`}
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-md"
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-[#64748B]">+</span>
                      <input
                        type="number"
                        min={0}
                        value={ds.offsetDays}
                        aria-label={`Số ngày tương đối công đoạn ${idx + 1}`}
                        onChange={(e) => {
                          const offset = Math.max(0, Number(e.target.value) || 0);
                          const nextDue = startDate ? addDaysToIsoDate(startDate, offset) : '';
                          setDraftStages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, offsetDays: offset, dueDate: nextDue } : item
                            )
                          );
                        }}
                        className="w-16 px-2 py-1.5 text-xs font-mono bg-white border border-[#D6D3CD] rounded-md text-right"
                      />
                      <span className="text-[11px] text-[#64748B]">ngày</span>
                    </div>
                    <VietnameseDateInput
                      compact
                      value={ds.dueDate}
                      ariaLabel={`Hạn hoàn thành công đoạn ${idx + 1}`}
                      onValidityChange={(msg) =>
                        setStageDateErrors((prev) => ({ ...prev, [idx]: msg }))
                      }
                      onChange={(newDue) => {
                        const computedOffset =
                          startDate && newDue
                            ? Math.max(0, diffDaysBetweenDates(startDate, newDue))
                            : ds.offsetDays;
                        setDraftStages((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, dueDate: newDue, offsetDays: computedOffset }
                              : item
                          )
                        );
                      }}
                      className="w-[140px]"
                    />
                    <label className="inline-flex items-center gap-1 text-xs text-[#44403C]">
                      <input
                        type="checkbox"
                        checked={ds.sequential}
                        onChange={(e) =>
                          setDraftStages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, sequential: e.target.checked } : item
                            )
                          )
                        }
                      />
                      <span>Tuần tự</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setDraftStages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Xóa công đoạn nháp ${idx + 1}`}
                      className="p-1 text-[#DC2626] hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-7">
                    <input
                      type="text"
                      value={ds.description}
                      aria-label={`Mô tả công đoạn nháp ${idx + 1}`}
                      onChange={(e) =>
                        setDraftStages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, description: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Mô tả công đoạn (tùy chọn)..."
                      className="px-2.5 py-1 text-[11px] bg-white border border-[#E2E1DC] rounded-md"
                    />
                    <input
                      type="text"
                      value={ds.notes}
                      aria-label={`Ghi chú công đoạn nháp ${idx + 1}`}
                      onChange={(e) =>
                        setDraftStages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, notes: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Ghi chú mặc định công đoạn (tùy chọn)..."
                      className="px-2.5 py-1 text-[11px] bg-white border border-[#E2E1DC] rounded-md"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EFECE6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting
                ? 'Đang cấp mã & lưu...'
                : editingTask
                ? 'Lưu thay đổi'
                : 'Lưu công việc'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

