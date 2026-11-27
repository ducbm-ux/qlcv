import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Layers,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  PriorityLevel,
  WorkDomain,
  WorkTask,
  WorkTemplate,
  WorkTemplateStage,
} from '../types/work';
import {
  buildTemplateFromTask,
  formatDisplayDateTime,
} from '../utils/workRules';

/* 1. Create / Edit Template Modal */
export const TemplateFormModal: React.FC<{
  open: boolean;
  editingTemplate: WorkTemplate | null;
  domains: WorkDomain[];
  defaultPriority: PriorityLevel;
  onCreate: (input: {
    name: string;
    domainId: string;
    description: string;
    defaultNotes: string;
    defaultPriority: PriorityLevel;
    isFrequent: boolean;
    stages: Omit<WorkTemplateStage, 'id'>[];
  }) => { ok: boolean; error?: string };
  onUpdate: (
    id: string,
    input: {
      name: string;
      domainId: string;
      description: string;
      defaultNotes: string;
      defaultPriority: PriorityLevel;
      isFrequent: boolean;
      stages: Omit<WorkTemplateStage, 'id'>[];
    }
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({
  open,
  editingTemplate,
  domains,
  defaultPriority,
  onCreate,
  onUpdate,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState('');
  const [description, setDescription] = useState('');
  const [defaultNotes, setDefaultNotes] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>(defaultPriority);
  const [isFrequent, setIsFrequent] = useState(false);
  const [stages, setStages] = useState<Array<Omit<WorkTemplateStage, 'id'>>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTemplate) {
      setName(editingTemplate.name);
      setDomainId(editingTemplate.domainId);
      setDescription(editingTemplate.description);
      setDefaultNotes(editingTemplate.defaultNotes);
      setPriority(editingTemplate.defaultPriority);
      setIsFrequent(editingTemplate.isFrequent);
      setStages(
        [...editingTemplate.stages]
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            order: s.order,
            title: s.title,
            description: s.description,
            offsetDays: s.offsetDays,
            sequential: s.sequential,
            defaultNotes: s.defaultNotes,
          }))
      );
    } else {
      setName('');
      setDomainId(domains[0]?.id || 'domain-qa');
      setDescription('');
      setDefaultNotes('');
      setPriority(defaultPriority);
      setIsFrequent(false);
      setStages([
        {
          order: 1,
          title: '',
          description: '',
          offsetDays: 3,
          sequential: true,
          defaultNotes: '',
        },
      ]);
    }
    setError('');
  }, [open, editingTemplate, domains, defaultPriority]);

  if (!open) return null;

  const moveStage = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= stages.length) return;
    const copy = [...stages];
    [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
    setStages(copy.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Vui lòng nhập tên mẫu công việc.');
      return;
    }
    if (!domainId) {
      setError('Vui lòng chọn mảng công việc.');
      return;
    }

    const cleanStages = stages
      .filter((s) => s.title.trim().length > 0)
      .map((s, idx) => ({
        ...s,
        order: idx + 1,
        title: s.title.trim(),
        description: s.description.trim(),
        offsetDays: Math.max(0, Math.round(Number(s.offsetDays) || 0)),
        defaultNotes: s.defaultNotes.trim(),
      }));

    const payload = {
      name,
      domainId,
      description,
      defaultNotes,
      defaultPriority: priority,
      isFrequent,
      stages: cleanStages,
    };

    const res = editingTemplate
      ? onUpdate(editingTemplate.id, payload)
      : onCreate(payload);

    if (!res.ok) {
      setError(res.error || 'Không thể lưu mẫu công việc.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-form-title"
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white border border-[#DCD8CF] rounded-xl shadow-xl"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-[#EFECE6] px-6 py-4 flex items-center justify-between gap-3">
          <div>
            <h3 id="template-form-title" className="font-display text-base font-bold text-[#3E2723]">
              {editingTemplate ? `CHỈNH SỬA MẪU: ${editingTemplate.name}` : 'THÊM MẪU CÔNG VIỆC MỚI'}
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Chỉnh sửa mẫu công việc không làm thay đổi các công việc đã được tạo từ mẫu trước đây.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu mẫu công việc"
            className="p-1.5 rounded-lg text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="tpl-name-input" className="block text-xs font-medium text-[#3E2723] mb-1">
                Tên mẫu công việc *
              </label>
              <input
                id="tpl-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Mẫu xây dựng kế hoạch kiểm định"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>

            <div>
              <label htmlFor="tpl-domain-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Mảng công việc *
              </label>
              <select
                id="tpl-domain-select"
                value={domainId}
                onChange={(e) => setDomainId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} – {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tpl-desc-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Mô tả mẫu công việc
            </label>
            <textarea
              id="tpl-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả mục đích, phạm vi áp dụng của mẫu công việc..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="tpl-prio-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Mức độ ưu tiên mặc định
              </label>
              <select
                id="tpl-prio-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white"
              >
                <option value="Cao">Cao</option>
                <option value="Trung bình">Trung bình</option>
                <option value="Thấp">Thấp</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="tpl-notes-input" className="block text-xs font-medium text-[#3E2723] mb-1">
                Ghi chú mặc định
              </label>
              <input
                id="tpl-notes-input"
                type="text"
                value={defaultNotes}
                onChange={(e) => setDefaultNotes(e.target.value)}
                placeholder="Lưu ý mặc định khi tạo công việc từ mẫu..."
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3E2723] cursor-pointer">
            <input
              type="checkbox"
              checked={isFrequent}
              onChange={(e) => setIsFrequent(e.target.checked)}
            />
            <Star className={`w-3.5 h-3.5 ${isFrequent ? 'text-[#B8860B] fill-[#B8860B]' : 'text-[#78716C]'}`} />
            <span>Đánh dấu là mẫu thường xuyên sử dụng</span>
          </label>

          {/* Template Stages */}
          <div className="border-t border-[#EFECE6] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-[#3E2723]">
                  Danh sách công đoạn mẫu ({stages.length})
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Thời hạn hoàn thành dự kiến được tính tương đối theo số ngày kể từ Ngày bắt đầu công việc.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setStages((prev) => [
                    ...prev,
                    {
                      order: prev.length + 1,
                      title: '',
                      description: '',
                      offsetDays: (prev[prev.length - 1]?.offsetDays || 0) + 3,
                      sequential: true,
                      defaultNotes: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm công đoạn mẫu</span>
              </button>
            </div>

            {stages.length === 0 ? (
              <p className="text-xs text-[#64748B] italic border border-dashed border-[#DCD8CF] rounded-lg p-3">
                Mẫu này chưa có công đoạn nào. Bạn có thể thêm các bước thực hiện chuẩn.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stages.map((st, idx) => (
                  <div
                    key={idx}
                    className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-xl p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#5C4033]">
                        Công đoạn #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStage(idx, -1)}
                          aria-label={`Đưa công đoạn mẫu ${idx + 1} lên`}
                          className="p-1 border border-[#D6D3CD] rounded bg-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === stages.length - 1}
                          onClick={() => moveStage(idx, 1)}
                          aria-label={`Đưa công đoạn mẫu ${idx + 1} xuống`}
                          className="p-1 border border-[#D6D3CD] rounded bg-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStages((prev) =>
                              prev
                                .filter((_, i) => i !== idx)
                                .map((item, i) => ({ ...item, order: i + 1 }))
                            )
                          }
                          aria-label={`Xóa công đoạn mẫu ${idx + 1}`}
                          className="p-1 border border-[#D6D3CD] rounded bg-white text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={st.title}
                          onChange={(e) =>
                            setStages((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, title: e.target.value } : item
                              )
                            )
                          }
                          aria-label={`Tên công đoạn mẫu ${idx + 1}`}
                          placeholder="Tên công đoạn..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-md"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`tpl-st-offset-${idx}`}
                          className="text-[11px] text-[#57534E] whitespace-nowrap"
                        >
                          Sau (ngày):
                        </label>
                        <input
                          id={`tpl-st-offset-${idx}`}
                          type="number"
                          min={0}
                          max={3650}
                          value={st.offsetDays}
                          onChange={(e) =>
                            setStages((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, offsetDays: Math.max(0, Number(e.target.value) || 0) }
                                  : item
                              )
                            )
                          }
                          className="w-20 px-2 py-1.5 text-xs font-mono bg-white border border-[#D6D3CD] rounded-md"
                        />
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#3E2723]">
                        <input
                          type="checkbox"
                          checked={st.sequential}
                          onChange={(e) =>
                            setStages((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, sequential: e.target.checked } : item
                              )
                            )
                          }
                        />
                        <span>Tuần tự</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={st.description}
                        onChange={(e) =>
                          setStages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, description: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Mô tả công đoạn..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-md"
                      />
                      <input
                        type="text"
                        value={st.defaultNotes}
                        onChange={(e) =>
                          setStages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, defaultNotes: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Ghi chú mặc định công đoạn..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D6D3CD] rounded-md"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#EFECE6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              {editingTemplate ? 'Lưu cập nhật mẫu' : 'Lưu mẫu công việc'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 2. View Template Detail Modal */
export const TemplateDetailModal: React.FC<{
  template: WorkTemplate | null;
  domain?: WorkDomain;
  onEdit: (tpl: WorkTemplate) => void;
  onClose: () => void;
}> = ({ template, domain, onEdit, onClose }) => {
  if (!template) return null;
  const sortedStages = [...template.stages].sort((a, b) => a.order - b.order);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpl-detail-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span className="font-mono font-semibold text-[#5C4033]">
                {domain?.code || 'MCV'} · {domain?.name || 'Khác'}
              </span>
              {template.isFrequent && (
                <span className="inline-flex items-center gap-1 text-[#9A6F04] font-semibold">
                  <Star className="w-3.5 h-3.5 fill-[#B8860B] text-[#B8860B]" />
                  <span>Thường xuyên sử dụng</span>
                </span>
              )}
            </div>
            <h3 id="tpl-detail-title" className="font-display text-base font-bold text-[#3E2723] mt-1">
              {template.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết mẫu công việc"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs text-[#44403C]">
          <p>{template.description || 'Chưa có mô tả chi tiết.'}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3">
            <div>
              <span className="text-[#64748B] block">Ưu tiên mặc định</span>
              <strong className="text-[#3E2723]">{template.defaultPriority}</strong>
            </div>
            <div>
              <span className="text-[#64748B] block">Số công đoạn</span>
              <strong className="font-mono text-[#3E2723]">{sortedStages.length} bước</strong>
            </div>
            <div>
              <span className="text-[#64748B] block">Số lần sử dụng</span>
              <strong className="font-mono text-[#3E2723]">{template.usageCount} lần</strong>
            </div>
            <div>
              <span className="text-[#64748B] block">Cập nhật gần nhất</span>
              <strong className="font-mono text-[#3E2723]">
                {formatDisplayDateTime(template.updatedAt)}
              </strong>
            </div>
          </div>
          {template.defaultNotes && (
            <p className="text-xs text-[#57534E]">
              <strong>Ghi chú mặc định:</strong> {template.defaultNotes}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#5C4033]" />
            <span>Các công đoạn chuẩn theo thứ tự</span>
          </h4>
          {sortedStages.length === 0 ? (
            <p className="text-xs text-[#64748B]">Mẫu này chưa cấu hình công đoạn.</p>
          ) : (
            <ol className="space-y-2">
              {sortedStages.map((st) => (
                <li
                  key={st.id}
                  className="bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#231F1D]">
                      <span className="font-mono text-[#5C4033] mr-1.5">Bước {st.order}.</span>
                      {st.title}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#B8860B]">
                      +{st.offsetDays} ngày từ ngày bắt đầu · {st.sequential ? 'Tuần tự' : 'Độc lập'}
                    </span>
                  </div>
                  {st.description && <p className="text-[#57534E]">{st.description}</p>}
                  {st.defaultNotes && (
                    <p className="text-[11px] text-[#64748B]">Ghi chú: {st.defaultNotes}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFECE6]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(template);
            }}
            className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
          >
            Chỉnh sửa mẫu
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

/* 3. Save Existing Task as Template Modal (18.4) */
export const SaveAsTemplateModal: React.FC<{
  open: boolean;
  task: WorkTask | null;
  domains: WorkDomain[];
  onSave: (input: { name: string; domainId: string }) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({ open, task, domains, onSave, onClose }) => {
  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && task) {
      setName(`Mẫu: ${task.title}`);
      setDomainId(task.domainId);
      setError('');
    }
  }, [open, task]);

  if (!open || !task) return null;

  const preview = buildTemplateFromTask(task, name || task.title, domainId || task.domainId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Vui lòng nhập tên mẫu công việc.');
      return;
    }
    const res = onSave({ name, domainId });
    if (!res.ok) {
      setError(res.error || 'Không thể lưu thành mẫu.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-tpl-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="w-4 h-4 text-[#B8860B] shrink-0" />
            <div>
              <h3 id="save-tpl-title" className="font-display text-base font-bold text-[#3E2723]">
                Lưu thành mẫu công việc
              </h3>
              <p className="text-xs text-[#64748B]">
                Từ công việc [{task.code}] {task.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại lưu mẫu"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#FBF7EB] border border-[#EAD8A6] rounded-lg p-3 text-xs text-[#5C4033] leading-relaxed">
          Hệ thống sẽ sao chép tên công việc, mô tả, mức độ ưu tiên, ghi chú mặc định và{' '}
          <strong className="font-mono">{preview.stages.length}</strong> công đoạn kèm thời hạn tương đối.{' '}
          <strong>Không sao chép</strong> trạng thái hoàn thành, tiến độ cũ, lịch sử gia hạn, nhật ký xử lý hay tệp đính kèm.
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="save-tpl-name" className="block text-xs font-medium text-[#3E2723] mb-1">
              Tên mẫu công việc *
            </label>
            <input
              id="save-tpl-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label htmlFor="save-tpl-domain" className="block text-xs font-medium text-[#3E2723] mb-1">
              Mảng công việc lưu mẫu *
            </label>
            <select
              id="save-tpl-domain"
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} – {d.name}
                </option>
              ))}
            </select>
          </div>

          {preview.stages.length > 0 && (
            <div className="max-h-36 overflow-y-auto border border-[#E2E1DC] rounded-lg p-2.5 bg-[#FAF9F6] space-y-1">
              <p className="text-[11px] font-semibold text-[#64748B]">
                Công đoạn sẽ đưa vào mẫu:
              </p>
              {preview.stages.map((s) => (
                <p key={s.id} className="text-xs text-[#231F1D]">
                  <span className="font-mono text-[#5C4033]">{s.order}.</span> {s.title}{' '}
                  <span className="font-mono text-[11px] text-[#B8860B]">
                    (+{s.offsetDays} ngày)
                  </span>
                </p>
              ))}
            </div>
          )}

          {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#B8860B] text-white rounded-lg hover:bg-[#9A6F04]"
            >
              Lưu mẫu công việc
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
