import React, { useEffect, useState } from 'react';
import {
  X,
  AlertTriangle,
  Calendar,
  Clock,
  ArrowRightLeft,
  BellRing,
  MapPin,
  Link2,
  CheckCircle2,
  Edit3,
  CalendarPlus,
  XCircle,
  Trash2,
  Building2,
  Users,
  FileText,
} from 'lucide-react';
import {
  DomainColorKey,
  ExamReminder,
  InspectionReminder,
  ManagedYear,
  WorkDomain,
  WorkTask,
  YearStatus,
} from '../types/work';
import {
  evaluateExamReminder,
  evaluateInspectionReminder,
  formatDisplayDate,
  formatDisplayDateTime,
  getVietnamCurrentYear,
  getVietnamTodayIso,
  isValidIsoCalendarDate,
} from '../utils/workRules';
import { exportExamReminderIcs, exportInspectionReminderIcs } from '../utils/exporters';
import { VietnameseDateInput } from './VietnameseDateInput';

/* 1. Confirm Dialog */
export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ open, title, message, confirmLabel = 'Xác nhận', danger = true, onConfirm, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        className="w-full max-w-md bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className={`w-5 h-5 shrink-0 ${danger ? 'text-[#DC2626]' : 'text-[#B8860B]'}`} />
            <h3 id="confirm-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại xác nhận"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#44403C] leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-4 py-2 text-xs font-medium text-white rounded-lg ${
              danger ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#5C4033] hover:bg-[#3E2723]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Extension Modal (Task or Stage) */
export const ExtensionModal: React.FC<{
  open: boolean;
  targetTitle: string;
  initialDueDate: string;
  currentDueDate: string;
  onSubmit: (data: {
    newDueDate: string;
    reason: string;
    extendedAt: string;
    notes: string;
  }) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({ open, targetTitle, initialDueDate, currentDueDate, onSubmit, onClose }) => {
  const [newDueDate, setNewDueDate] = useState(currentDueDate);
  const [newDueError, setNewDueError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [extendedAt, setExtendedAt] = useState(() => getVietnamTodayIso());
  const [extendedAtError, setExtendedAtError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setNewDueDate(currentDueDate);
      setNewDueError(null);
      setReason('');
      setExtendedAt(getVietnamTodayIso());
      setExtendedAtError(null);
      setNotes('');
      setError('');
    }
  }, [open, currentDueDate]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newDueError) {
      setError(newDueError);
      return;
    }
    if (!newDueDate || !isValidIsoCalendarDate(newDueDate)) {
      setError('Vui lòng nhập hạn hoàn thành mới hợp lệ theo định dạng dd/mm/yyyy.');
      return;
    }
    if (extendedAtError || !extendedAt || !isValidIsoCalendarDate(extendedAt)) {
      setError(extendedAtError || 'Vui lòng nhập ngày thực hiện gia hạn hợp lệ theo định dạng dd/mm/yyyy.');
      return;
    }
    if (!reason.trim()) {
      setError('Bắt buộc nhập lý do gia hạn để lưu lịch sử.');
      return;
    }
    const res = onSubmit({ newDueDate, reason, extendedAt, notes });
    if (!res.ok) {
      setError(res.error || 'Không thể gia hạn.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ext-modal-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 id="ext-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              Gia hạn thời gian hoàn thành
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5 truncate max-w-md">{targetTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu gia hạn"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3 bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-3 text-xs">
            <div>
              <span className="text-[#64748B] block">Hạn hoàn thành ban đầu</span>
              <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
                {formatDisplayDate(initialDueDate)}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">Hạn hiện tại trước gia hạn</span>
              <span className="font-mono font-semibold text-[#5C4033] tabular-nums">
                {formatDisplayDate(currentDueDate)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ext-new-due" className="block text-xs font-medium text-[#3E2723] mb-1">
                Hạn hoàn thành mới (dd/mm/yyyy) *
              </label>
              <VietnameseDateInput
                id="ext-new-due"
                required
                value={newDueDate}
                onChange={setNewDueDate}
                onValidityChange={setNewDueError}
                ariaLabel="Hạn hoàn thành mới"
              />
            </div>
            <div>
              <label htmlFor="ext-date" className="block text-xs font-medium text-[#3E2723] mb-1">
                Ngày thực hiện gia hạn (dd/mm/yyyy) *
              </label>
              <VietnameseDateInput
                id="ext-date"
                required
                value={extendedAt}
                onChange={setExtendedAt}
                onValidityChange={setExtendedAtError}
                ariaLabel="Ngày thực hiện gia hạn"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ext-reason" className="block text-xs font-medium text-[#3E2723] mb-1">
              Lý do gia hạn *
            </label>
            <textarea
              id="ext-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ghi rõ lý do khách quan/chuyên môn cần gia hạn..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label htmlFor="ext-notes" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ghi chú bổ sung
            </label>
            <input
              id="ext-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Thông tin phê duyệt hoặc phương án bù tiến độ (nếu có)"
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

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
              className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              Xác nhận gia hạn
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 3. Pause Task Modal */
export const PauseTaskModal: React.FC<{
  open: boolean;
  taskTitle: string;
  currentProgress: number;
  onSubmit: (reason: string) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({ open, taskTitle, currentProgress, onSubmit, onClose }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSubmit(reason);
    if (!res.ok) {
      setError(res.error || 'Vui lòng nhập lý do tạm hoãn.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-modal-title"
        className="w-full max-w-md bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="pause-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              Tạm hoãn công việc
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5 truncate max-w-sm">{taskTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tạm hoãn"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#57534E] bg-[#F8F7F4] border border-[#E2E1DC] rounded-lg p-3 leading-relaxed">
          Hệ thống giữ nguyên tiến độ hiện tại (<strong className="font-mono">{currentProgress}%</strong>) và toàn bộ trạng thái các công đoạn đã hoàn thành trước đó.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="pause-reason-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Lý do tạm hoãn *
            </label>
            <textarea
              id="pause-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do tạm hoãn công việc..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>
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
              className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              Xác nhận tạm hoãn
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 4. Complete Task Actual Date Modal */
export const CompleteTaskModal: React.FC<{
  open: boolean;
  taskTitle: string;
  onSubmit: (actualDate: string) => void;
  onClose: () => void;
}> = ({ open, taskTitle, onSubmit, onClose }) => {
  const [actualDate, setActualDate] = useState(() => getVietnamTodayIso());
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (open) {
      setActualDate(getVietnamTodayIso());
      setDateError(null);
      setSubmitError('');
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="complete-modal-title"
        className="w-full max-w-md bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="complete-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              Xác nhận hoàn thành công việc
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5 truncate max-w-sm">{taskTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (dateError || !actualDate || !isValidIsoCalendarDate(actualDate)) {
              setSubmitError(dateError || 'Vui lòng nhập ngày hoàn thành thực tế hợp lệ (dd/mm/yyyy).');
              return;
            }
            onSubmit(actualDate);
            onClose();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="actual-completed-date" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ngày hoàn thành thực tế (dd/mm/yyyy) *
            </label>
            <VietnameseDateInput
              id="actual-completed-date"
              required
              value={actualDate}
              onChange={setActualDate}
              onValidityChange={(err) => {
                setDateError(err);
                if (!err) setSubmitError('');
              }}
              ariaLabel="Ngày hoàn thành thực tế"
            />
            {submitError && <p className="mt-1 text-xs text-[#DC2626] font-medium">{submitError}</p>}
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#15803D] text-white rounded-lg hover:bg-[#166534]"
            >
              Lưu hoàn thành
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 5. Domain Create / Edit Modal */
export const DomainFormModal: React.FC<{
  open: boolean;
  editingDomain: WorkDomain | null;
  nextCode: string;
  onCreate: (data: { name: string; description: string; colorKey: DomainColorKey }) => { ok: boolean; error?: string };
  onUpdate: (id: string, data: { name: string; description: string; colorKey: DomainColorKey }) => void;
  onClose: () => void;
}> = ({ open, editingDomain, nextCode, onCreate, onUpdate, onClose }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [colorKey, setColorKey] = useState<DomainColorKey>('gold');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(editingDomain?.name || '');
      setDescription(editingDomain?.description || '');
      setColorKey(editingDomain?.colorKey || 'gold');
      setError('');
    }
  }, [open, editingDomain]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Vui lòng nhập tên mảng công việc.');
      return;
    }
    if (editingDomain) {
      onUpdate(editingDomain.id, { name, description, colorKey });
      onClose();
    } else {
      const res = onCreate({ name, description, colorKey });
      if (!res.ok) {
        setError(res.error || 'Không thể tạo mảng công việc.');
        return;
      }
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="domain-modal-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <h3 id="domain-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
            {editingDomain ? 'Chỉnh sửa mảng công việc' : 'THÊM MẢNG CÔNG VIỆC'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu mảng công việc"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#3E2723] mb-1">
              Mã mảng công việc
            </label>
            <input
              type="text"
              readOnly
              value={editingDomain ? editingDomain.code : nextCode}
              className="w-full px-3 py-2 text-xs font-mono bg-[#F6F5F2] border border-[#DCD8CF] rounded-lg text-[#5C4033]"
            />
          </div>
          <div>
            <label htmlFor="domain-name-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Tên mảng công việc *
            </label>
            <input
              id="domain-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Hợp tác đối ngoại / Kiểm định quốc tế"
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>
          <div>
            <label htmlFor="domain-desc-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Nội dung mảng công việc
            </label>
            <textarea
              id="domain-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả chi tiết phạm vi nhiệm vụ của mảng..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>
          <div>
            <label htmlFor="domain-color-select" className="block text-xs font-medium text-[#3E2723] mb-1">
              Màu nhận diện
            </label>
            <select
              id="domain-color-select"
              value={colorKey}
              onChange={(e) => setColorKey(e.target.value as DomainColorKey)}
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
            >
              <option value="brown">Nâu đất (ĐBCL)</option>
              <option value="gold">Vàng đồng (Khảo thí)</option>
              <option value="silver">Bạc xám (Thanh tra)</option>
              <option value="slate">Trung tính (Công việc khác)</option>
              <option value="emerald">Xanh lục</option>
              <option value="amber">Hổ phách</option>
            </select>
          </div>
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
              className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              {editingDomain ? 'Lưu thay đổi' : 'Tạo mảng công việc'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 6. Exam Reminder Create / Edit Modal */
const EXAM_FORMAT_OPTIONS = [
  'Trắc nghiệm trực tuyến',
  'Tự luận',
  'Vấn đáp',
  'Thực hành',
  'Kết hợp',
];

export const ExamReminderModal: React.FC<{
  open: boolean;
  editingReminder: ExamReminder | null;
  examTasks?: WorkTask[];
  onSave: (data: {
    title: string;
    examFormat: string;
    examDate: string;
    startTime: string;
    endTime: string;
    location: string;
    proctor: string;
    notes: string;
    linkedTaskId: string;
  }) => void;
  onClose: () => void;
}> = ({ open, editingReminder, examTasks = [], onSave, onClose }) => {
  const [title, setTitle] = useState('');
  const [examFormat, setExamFormat] = useState('Trắc nghiệm trực tuyến');
  const [examDate, setExamDate] = useState(() => getVietnamTodayIso());
  const [examDateError, setExamDateError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [proctor, setProctor] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle(editingReminder?.title || '');
      setExamFormat(editingReminder?.examFormat || 'Trắc nghiệm trực tuyến');
      setExamDate(editingReminder?.examDate || getVietnamTodayIso());
      setExamDateError(null);
      setStartTime(editingReminder?.startTime || '07:30');
      setEndTime(editingReminder?.endTime || '');
      setLocation(editingReminder?.location || '');
      setProctor(editingReminder?.proctor || '');
      setNotes(editingReminder?.notes || '');
      setLinkedTaskId(editingReminder?.linkedTaskId || '');
      setError('');
    }
  }, [open, editingReminder]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tên kỳ thi / môn thi hoặc nội dung tổ chức thi, coi thi.');
      return;
    }
    if (examDateError || !examDate || !isValidIsoCalendarDate(examDate)) {
      setError(examDateError || 'Vui lòng nhập ngày thi hợp lệ theo định dạng dd/mm/yyyy.');
      return;
    }
    if (!startTime) {
      setError('Vui lòng chọn giờ bắt đầu.');
      return;
    }
    if (endTime && endTime <= startTime) {
      setError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    onSave({ title, examFormat, examDate, startTime, endTime, location, proctor, notes, linkedTaskId });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-rem-modal-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 id="exam-rem-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              {editingReminder ? 'Chỉnh sửa lịch tổ chức thi / coi thi' : 'Thêm lịch tổ chức thi / coi thi'}
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Hệ thống tự động hiển thị thông báo nhắc lịch trên thanh tiêu đề trước giờ thi 24 giờ.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu lịch thi"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="rem-title" className="block text-xs font-medium text-[#3E2723] mb-1">
              Tên kỳ thi / Môn thi / Nội dung coi thi *
            </label>
            <input
              id="rem-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Coi thi học phần Dược lý 1"
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-format" className="block text-xs font-medium text-[#3E2723] mb-1">
                Hình thức thi
              </label>
              <select
                id="rem-format"
                value={EXAM_FORMAT_OPTIONS.includes(examFormat) ? examFormat : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') setExamFormat(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                {EXAM_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                <option value="__custom">Hình thức khác...</option>
              </select>
            </div>
            <div>
              <label htmlFor="rem-linked-task" className="block text-xs font-medium text-[#3E2723] mb-1">
                Liên kết công việc Khảo thí (tùy chọn)
              </label>
              <select
                id="rem-linked-task"
                value={linkedTaskId}
                onChange={(e) => setLinkedTaskId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                <option value="">-- Không liên kết công việc --</option>
                {examTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.code}] {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rem-date" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Ngày thi (dd/mm/yyyy) *
                </span>
              </label>
              <VietnameseDateInput
                id="rem-date"
                required
                value={examDate}
                onChange={setExamDate}
                onValidityChange={setExamDateError}
                ariaLabel="Ngày thi"
              />
            </div>
            <div>
              <label htmlFor="rem-time" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Giờ bắt đầu *
                </span>
              </label>
              <input
                id="rem-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
            <div>
              <label htmlFor="rem-end-time" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Giờ kết thúc
                </span>
              </label>
              <input
                id="rem-end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-location" className="block text-xs font-medium text-[#3E2723] mb-1">
                Địa điểm / phòng thi
              </label>
              <input
                id="rem-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ví dụ: Phòng thi máy P201 – Nhà C"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
            <div>
              <label htmlFor="rem-proctor" className="block text-xs font-medium text-[#3E2723] mb-1">
                Cán bộ coi thi
              </label>
              <input
                id="rem-proctor"
                type="text"
                value={proctor}
                onChange={(e) => setProctor(e.target.value)}
                placeholder="Ví dụ: Bùi Minh Đức, Nguyễn Thị Lan"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rem-notes" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ghi chú bổ sung
            </label>
            <textarea
              id="rem-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Lưu ý về ca thi, túi đề, thiết bị..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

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
              {editingReminder ? 'Cập nhật lịch thi' : 'Lưu lịch thi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 6b. Exam Reminder Detail Modal */
export const ExamReminderDetailModal: React.FC<{
  reminder: ExamReminder | null;
  linkedTask?: WorkTask | null;
  now: Date;
  onClose: () => void;
  onEdit: (rem: ExamReminder) => void;
  onToggleCompleted: (id: string) => void;
  onCancel: (rem: ExamReminder) => void;
  onDelete: (rem: ExamReminder) => void;
  onOpenLinkedTask?: (taskId: string) => void;
}> = ({
  reminder,
  linkedTask,
  now,
  onClose,
  onEdit,
  onToggleCompleted,
  onCancel,
  onDelete,
  onOpenLinkedTask,
}) => {
  if (!reminder) return null;
  const ev = evaluateExamReminder(reminder, now);

  const statusText = reminder.cancelled
    ? 'Đã hủy lịch'
    : reminder.completed
    ? 'Đã hoàn thành'
    : ev.isWithin24hWindow
    ? `Nhắc trước 24h (${ev.remainingLabel})`
    : ev.isPast
    ? 'Đã diễn ra'
    : `Sắp diễn ra (${ev.remainingLabel})`;

  const statusClass = reminder.cancelled
    ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
    : reminder.completed
    ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
    : ev.isWithin24hWindow
    ? 'bg-[#FBF7EB] text-[#B45309] border-[#EAD8A6]'
    : 'bg-[#F8F7F4] text-[#3E2723] border-[#DCD8CF]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-detail-title"
        className="w-full max-w-xl bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BellRing className="w-4 h-4 text-[#B8860B] shrink-0" />
              <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border rounded ${statusClass}`}>
                {statusText}
              </span>
              {reminder.examFormat && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F6F5F2] border border-[#DCD8CF] text-[#5C4033]">
                  {reminder.examFormat}
                </span>
              )}
            </div>
            <h3 id="exam-detail-title" className="font-display text-base font-bold text-[#3E2723]">
              {reminder.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết lịch thi"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3.5 text-xs">
          <div>
            <span className="text-[#64748B] block">Ngày tổ chức thi / coi thi</span>
            <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
              {formatDisplayDate(reminder.examDate)}
            </span>
          </div>
          <div>
            <span className="text-[#64748B] block">Khung giờ thi</span>
            <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
              {reminder.endTime ? `${reminder.startTime} – ${reminder.endTime}` : reminder.startTime}
            </span>
          </div>
          <div className={reminder.proctor ? '' : 'sm:col-span-2'}>
            <span className="text-[#64748B] block">Địa điểm / Phòng thi</span>
            <span className="font-medium text-[#231F1D] inline-flex items-center gap-1.5 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
              <span>{reminder.location || 'Chưa cập nhật địa điểm'}</span>
            </span>
          </div>
          {reminder.proctor && (
            <div>
              <span className="text-[#64748B] block">Cán bộ coi thi</span>
              <span className="font-medium text-[#231F1D] block mt-0.5">{reminder.proctor}</span>
            </div>
          )}
          {reminder.notes && (
            <div className="sm:col-span-2 pt-2 border-t border-[#EFECE6]">
              <span className="text-[#64748B] block">Ghi chú</span>
              <p className="text-[#231F1D] mt-0.5 leading-relaxed">{reminder.notes}</p>
            </div>
          )}
        </div>

        {linkedTask && (
          <div className="bg-[#FBF7EB] border border-[#EAD8A6] rounded-lg p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              <span className="text-[#78716C] flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5 text-[#B8860B]" />
                <span>Công việc Khảo thí liên kết</span>
              </span>
              <p className="font-semibold text-[#3E2723] truncate mt-0.5">
                <span className="font-mono text-[#6F4E37] mr-1">[{linkedTask.code}]</span>
                {linkedTask.title}
              </p>
            </div>
            {onOpenLinkedTask && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLinkedTask(linkedTask.id);
                }}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D6D3CD] rounded-md text-[#3E2723] hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
              >
                Mở công việc
              </button>
            )}
          </div>
        )}

        <div className="text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 pt-1">
          <span>
            Nhắc tự động lúc: <strong className="font-mono">{formatDisplayDateTime(ev.reminderTriggerTime.toISOString())}</strong>
          </span>
          {reminder.completed && reminder.completedAt && (
            <span>Hoàn thành: {formatDisplayDateTime(reminder.completedAt)}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EFECE6]">
          <div className="flex flex-wrap items-center gap-2">
            {!reminder.cancelled && (
              <button
                type="button"
                onClick={() => onToggleCompleted(reminder.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg ${
                  reminder.completed
                    ? 'border border-[#D6D3CD] bg-white text-[#3E2723] hover:bg-[#F6F5F2]'
                    : 'bg-[#15803D] text-white hover:bg-[#166534]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{reminder.completed ? 'Mở lại lịch' : 'Đánh dấu đã hoàn thành'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(reminder)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa</span>
            </button>
            {!reminder.cancelled && (
              <button
                type="button"
                onClick={() => exportExamReminderIcs(reminder)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2]"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Xuất .ics</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!reminder.cancelled && !reminder.completed && (
              <button
                type="button"
                onClick={() => onCancel(reminder)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#B45309] hover:bg-[#FFFBEB]"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Hủy lịch</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(reminder)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#FECACA] rounded-lg text-[#DC2626] hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa lịch</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 6c. Inspection Reminder Create / Edit Modal */
export const InspectionReminderModal: React.FC<{
  open: boolean;
  editingReminder: InspectionReminder | null;
  inspectionTasks?: WorkTask[];
  onSave: (data: {
    title: string;
    content: string;
    inspectionDate: string;
    startTime: string;
    endTime: string;
    location: string;
    inspectedUnit: string;
    participants: string;
    notes: string;
    linkedTaskId: string;
  }) => void;
  onClose: () => void;
}> = ({ open, editingReminder, inspectionTasks = [], onSave, onClose }) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [inspectionDate, setInspectionDate] = useState(() => getVietnamTodayIso());
  const [inspectionDateError, setInspectionDateError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [inspectedUnit, setInspectedUnit] = useState('');
  const [participants, setParticipants] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle(editingReminder?.title || '');
      setContent(editingReminder?.content || '');
      setInspectionDate(editingReminder?.inspectionDate || getVietnamTodayIso());
      setInspectionDateError(null);
      setStartTime(editingReminder?.startTime || '08:00');
      setEndTime(editingReminder?.endTime || '');
      setLocation(editingReminder?.location || '');
      setInspectedUnit(editingReminder?.inspectedUnit || '');
      setParticipants(editingReminder?.participants || '');
      setNotes(editingReminder?.notes || '');
      setLinkedTaskId(editingReminder?.linkedTaskId || '');
      setError('');
    }
  }, [open, editingReminder]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tên cuộc thanh tra / kiểm tra.');
      return;
    }
    if (inspectionDateError || !inspectionDate || !isValidIsoCalendarDate(inspectionDate)) {
      setError(
        inspectionDateError || 'Vui lòng nhập ngày thực hiện hợp lệ theo định dạng dd/mm/yyyy.'
      );
      return;
    }
    if (!startTime) {
      setError('Vui lòng chọn giờ bắt đầu.');
      return;
    }
    if (endTime && endTime <= startTime) {
      setError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    onSave({
      title,
      content,
      inspectionDate,
      startTime,
      endTime,
      location,
      inspectedUnit,
      participants,
      notes,
      linkedTaskId,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspect-rem-modal-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 id="inspect-rem-modal-title" className="font-display text-base font-semibold text-[#3E2723]">
              {editingReminder ? 'Chỉnh sửa lịch thanh tra' : 'Thêm lịch thanh tra'}
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Hệ thống tự động hiển thị thông báo nhắc lịch trên thanh tiêu đề trước giờ thanh tra 24 giờ.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu lịch thanh tra"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="insp-rem-title" className="block text-xs font-medium text-[#3E2723] mb-1">
              Tên cuộc thanh tra / kiểm tra *
            </label>
            <input
              id="insp-rem-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Kiểm tra công tác coi thi học kỳ I"
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div>
            <label htmlFor="insp-rem-content" className="block text-xs font-medium text-[#3E2723] mb-1">
              Nội dung thanh tra
            </label>
            <textarea
              id="insp-rem-content"
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nội dung, phạm vi, hồ sơ cần kiểm tra..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="insp-rem-date" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Ngày thực hiện (dd/mm/yyyy) *
                </span>
              </label>
              <VietnameseDateInput
                id="insp-rem-date"
                required
                value={inspectionDate}
                onChange={setInspectionDate}
                onValidityChange={setInspectionDateError}
                ariaLabel="Ngày thực hiện thanh tra"
              />
            </div>
            <div>
              <label htmlFor="insp-rem-time" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Giờ bắt đầu *
                </span>
              </label>
              <input
                id="insp-rem-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
            <div>
              <label htmlFor="insp-rem-end-time" className="block text-xs font-medium text-[#3E2723] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Giờ kết thúc
                </span>
              </label>
              <input
                id="insp-rem-end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="insp-rem-location" className="block text-xs font-medium text-[#3E2723] mb-1">
                Địa điểm
              </label>
              <input
                id="insp-rem-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ví dụ: Giảng đường A1 / Bộ môn..."
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
            <div>
              <label htmlFor="insp-rem-unit" className="block text-xs font-medium text-[#3E2723] mb-1">
                Đơn vị / đối tượng được thanh tra
              </label>
              <input
                id="insp-rem-unit"
                type="text"
                value={inspectedUnit}
                onChange={(e) => setInspectedUnit(e.target.value)}
                placeholder="Ví dụ: Bộ môn Bào chế"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="insp-rem-participants" className="block text-xs font-medium text-[#3E2723] mb-1">
                Thành phần tham gia
              </label>
              <input
                id="insp-rem-participants"
                type="text"
                value={participants}
                onChange={(e) => setParticipants(e.target.value)}
                placeholder="Ví dụ: Tổ Thanh tra nội bộ"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>
            <div>
              <label htmlFor="insp-rem-linked-task" className="block text-xs font-medium text-[#3E2723] mb-1">
                Liên kết công việc Thanh tra (tùy chọn)
              </label>
              <select
                id="insp-rem-linked-task"
                value={linkedTaskId}
                onChange={(e) => setLinkedTaskId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                <option value="">-- Không liên kết công việc --</option>
                {inspectionTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.code}] {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="insp-rem-notes" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ghi chú
            </label>
            <textarea
              id="insp-rem-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú biên bản, tài liệu chuẩn bị..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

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
              className="px-4 py-2 text-xs font-medium bg-[#730202] text-white rounded-lg hover:bg-[#560101]"
            >
              {editingReminder ? 'Cập nhật lịch thanh tra' : 'Lưu lịch thanh tra'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 6d. Inspection Reminder Detail Modal */
export const InspectionReminderDetailModal: React.FC<{
  reminder: InspectionReminder | null;
  linkedTask?: WorkTask | null;
  now: Date;
  onClose: () => void;
  onEdit: (rem: InspectionReminder) => void;
  onToggleCompleted: (id: string) => void;
  onCancel: (rem: InspectionReminder) => void;
  onDelete: (rem: InspectionReminder) => void;
  onOpenLinkedTask?: (taskId: string) => void;
}> = ({
  reminder,
  linkedTask,
  now,
  onClose,
  onEdit,
  onToggleCompleted,
  onCancel,
  onDelete,
  onOpenLinkedTask,
}) => {
  if (!reminder) return null;
  const ev = evaluateInspectionReminder(reminder, now);

  const statusText = reminder.cancelled
    ? 'Đã hủy lịch'
    : reminder.completed
    ? 'Đã hoàn thành'
    : ev.isWithin24hWindow
    ? `Nhắc trước 24h (${ev.remainingLabel})`
    : ev.isPast
    ? 'Đã diễn ra'
    : `Sắp diễn ra (${ev.remainingLabel})`;

  const statusClass = reminder.cancelled
    ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
    : reminder.completed
    ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
    : ev.isWithin24hWindow
    ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FCA5A5]'
    : 'bg-[#F8F7F4] text-[#3E2723] border-[#DCD8CF]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspect-detail-title"
        className="w-full max-w-xl bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BellRing className="w-4 h-4 text-[#730202] shrink-0" />
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#730202]">
                Lịch thanh tra
              </span>
              <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border rounded ${statusClass}`}>
                {statusText}
              </span>
            </div>
            <h3 id="inspect-detail-title" className="font-display text-base font-bold text-[#3E2723]">
              {reminder.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết lịch thanh tra"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF9F6] border border-[#E2E1DC] rounded-lg p-3.5 text-xs">
          <div>
            <span className="text-[#64748B] block">Ngày thực hiện</span>
            <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
              {formatDisplayDate(reminder.inspectionDate)}
            </span>
          </div>
          <div>
            <span className="text-[#64748B] block">Thời gian</span>
            <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
              {reminder.endTime ? `${reminder.startTime} – ${reminder.endTime}` : reminder.startTime}
            </span>
          </div>
          <div className={reminder.inspectedUnit ? '' : 'sm:col-span-2'}>
            <span className="text-[#64748B] block">Địa điểm</span>
            <span className="font-medium text-[#231F1D] inline-flex items-center gap-1.5 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
              <span>{reminder.location || 'Chưa cập nhật địa điểm'}</span>
            </span>
          </div>
          {reminder.inspectedUnit && (
            <div>
              <span className="text-[#64748B] block">Đơn vị / Đối tượng được thanh tra</span>
              <span className="font-medium text-[#231F1D] inline-flex items-center gap-1.5 mt-0.5">
                <Building2 className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <span>{reminder.inspectedUnit}</span>
              </span>
            </div>
          )}
          {reminder.participants && (
            <div className="sm:col-span-2">
              <span className="text-[#64748B] block">Thành phần tham gia</span>
              <span className="font-medium text-[#231F1D] inline-flex items-center gap-1.5 mt-0.5">
                <Users className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <span>{reminder.participants}</span>
              </span>
            </div>
          )}
          {reminder.content && (
            <div className="sm:col-span-2 pt-2 border-t border-[#EFECE6]">
              <span className="text-[#64748B] inline-flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" />
                <span>Nội dung thanh tra</span>
              </span>
              <p className="text-[#231F1D] mt-0.5 leading-relaxed">{reminder.content}</p>
            </div>
          )}
          {reminder.notes && (
            <div className="sm:col-span-2 pt-2 border-t border-[#EFECE6]">
              <span className="text-[#64748B] block">Ghi chú</span>
              <p className="text-[#231F1D] mt-0.5 leading-relaxed">{reminder.notes}</p>
            </div>
          )}
        </div>

        {linkedTask && (
          <div className="bg-[#FBF7EB] border border-[#EAD8A6] rounded-lg p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              <span className="text-[#78716C] flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5 text-[#B8860B]" />
                <span>Công việc Thanh tra liên kết</span>
              </span>
              <p className="font-semibold text-[#3E2723] truncate mt-0.5">
                <span className="font-mono text-[#6F4E37] mr-1">[{linkedTask.code}]</span>
                {linkedTask.title}
              </p>
            </div>
            {onOpenLinkedTask && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLinkedTask(linkedTask.id);
                }}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D6D3CD] rounded-md text-[#3E2723] hover:bg-[#F6F5F2] whitespace-nowrap shrink-0"
              >
                Mở công việc
              </button>
            )}
          </div>
        )}

        <div className="text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 pt-1">
          <span>
            Nhắc tự động lúc:{' '}
            <strong className="font-mono">{formatDisplayDateTime(ev.reminderTriggerTime.toISOString())}</strong>
          </span>
          {reminder.completed && reminder.completedAt && (
            <span>Hoàn thành: {formatDisplayDateTime(reminder.completedAt)}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EFECE6]">
          <div className="flex flex-wrap items-center gap-2">
            {!reminder.cancelled && (
              <button
                type="button"
                onClick={() => onToggleCompleted(reminder.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg ${
                  reminder.completed
                    ? 'border border-[#D6D3CD] bg-white text-[#3E2723] hover:bg-[#F6F5F2]'
                    : 'bg-[#15803D] text-white hover:bg-[#166534]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{reminder.completed ? 'Mở lại lịch' : 'Đánh dấu đã hoàn thành'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(reminder)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#3E2723] hover:bg-[#F6F5F2]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa</span>
            </button>
            {!reminder.cancelled && (
              <button
                type="button"
                onClick={() => exportInspectionReminderIcs(reminder)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#5C4033] hover:bg-[#F6F5F2]"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Xuất .ics</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!reminder.cancelled && !reminder.completed && (
              <button
                type="button"
                onClick={() => onCancel(reminder)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6D3CD] rounded-lg text-[#B45309] hover:bg-[#FFFBEB]"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Hủy lịch</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(reminder)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#FECACA] rounded-lg text-[#DC2626] hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa lịch</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 7. Managed Year Create / Edit Modal */
export const YearFormModal: React.FC<{
  open: boolean;
  editingYear: ManagedYear | null;
  linkedTaskCount: number;
  onCreate: (data: {
    name: string;
    startDate: string;
    endDate: string;
    status: YearStatus;
    notes: string;
  }) => { ok: boolean; error?: string };
  onUpdate: (
    id: string,
    data: {
      name: string;
      startDate: string;
      endDate: string;
      status: YearStatus;
      notes: string;
    }
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({ open, editingYear, linkedTaskCount, onCreate, onUpdate, onClose }) => {
  const nextDefaultYear = getVietnamCurrentYear() + 1;
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startDateError, setStartDateError] = useState<string | null>(null);
  const [endDateError, setEndDateError] = useState<string | null>(null);
  const [status, setStatus] = useState<YearStatus>('Lập kế hoạch');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingYear) {
      setName(editingYear.name);
      setStartDate(editingYear.startDate);
      setEndDate(editingYear.endDate);
      setStatus(editingYear.status);
      setNotes(editingYear.notes);
    } else {
      setName(`Năm ${nextDefaultYear}`);
      setStartDate(`${nextDefaultYear}-01-01`);
      setEndDate(`${nextDefaultYear}-12-31`);
      setStatus('Lập kế hoạch');
      setNotes('');
    }
    setStartDateError(null);
    setEndDateError(null);
    setError('');
  }, [open, editingYear, nextDefaultYear]);

  if (!open) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!editingYear) {
      const m = val.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
      if (m) {
        const yNum = m[1];
        setStartDate(`${yNum}-01-01`);
        setEndDate(`${yNum}-12-31`);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (startDateError) {
      setError(startDateError);
      return;
    }
    if (endDateError) {
      setError(endDateError);
      return;
    }
    const res = editingYear
      ? onUpdate(editingYear.id, { name, startDate, endDate, status, notes })
      : onCreate({ name, startDate, endDate, status, notes });

    if (!res.ok) {
      setError(res.error || 'Thông tin năm quản lý không hợp lệ.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="year-modal-title"
        className="w-full max-w-lg bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 id="year-modal-title" className="font-display text-base font-bold text-[#3E2723]">
              {editingYear ? `Chỉnh sửa ${editingYear.name}` : 'THÊM NĂM QUẢN LÝ MỚI'}
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Cho phép tạo năm tương lai để lập kế hoạch công việc sớm hoặc chỉnh sửa thông tin năm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu năm quản lý"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {editingYear && linkedTaskCount > 0 && (
          <div className="p-3 rounded-lg bg-[#FBF7EB] border border-[#EAD8A6] text-xs text-[#5C4033] leading-relaxed">
            Hiện có <strong className="font-mono">{linkedTaskCount}</strong> công việc đang liên kết với năm{' '}
            <strong className="font-mono">{editingYear.year}</strong>. Việc cập nhật thông tin năm sẽ{' '}
            <strong>không tự động thay đổi</strong> ngày bắt đầu, hạn hoàn thành hoặc ngày hoàn thành của các công việc đã tạo.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="year-name-input" className="block text-xs font-medium text-[#3E2723] mb-1">
                Tên năm *
              </label>
              <input
                id="year-name-input"
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ví dụ: Năm 2028"
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
              />
            </div>

            <div>
              <label htmlFor="year-status-select" className="block text-xs font-medium text-[#3E2723] mb-1">
                Trạng thái năm
              </label>
              <select
                id="year-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as YearStatus)}
                className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white focus:outline-none focus:border-[#B8860B]"
              >
                <option value="Đang hoạt động">Đang hoạt động</option>
                <option value="Lập kế hoạch">Lập kế hoạch</option>
                <option value="Lưu trữ">Lưu trữ</option>
                <option value="Đã khóa">Đã khóa (Chỉ xem)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="year-start-input" className="block text-xs font-medium text-[#3E2723] mb-1">
                Ngày bắt đầu (dd/mm/yyyy) *
              </label>
              <VietnameseDateInput
                id="year-start-input"
                required
                value={startDate}
                onChange={setStartDate}
                onValidityChange={setStartDateError}
                ariaLabel="Ngày bắt đầu năm"
              />
            </div>
            <div>
              <label htmlFor="year-end-input" className="block text-xs font-medium text-[#3E2723] mb-1">
                Ngày kết thúc (dd/mm/yyyy) *
              </label>
              <VietnameseDateInput
                id="year-end-input"
                required
                value={endDate}
                onChange={setEndDate}
                onValidityChange={setEndDateError}
                ariaLabel="Ngày kết thúc năm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="year-notes-input" className="block text-xs font-medium text-[#3E2723] mb-1">
              Ghi chú
            </label>
            <textarea
              id="year-notes-input"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú kế hoạch công tác, mốc kiểm định hoặc đánh giá năm..."
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg focus:outline-none focus:border-[#B8860B]"
            />
          </div>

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
              className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723]"
            >
              {editingYear ? 'Lưu thay đổi' : 'Tạo năm quản lý'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 8. Bulk Transfer Tasks Between Years Modal */
export const BulkTransferYearModal: React.FC<{
  open: boolean;
  sourceYear: ManagedYear | null;
  availableTargets: ManagedYear[];
  linkedCount: number;
  onConfirm: (sourceYearNum: number, targetYearNum: number) => { ok: boolean; error?: string };
  onClose: () => void;
}> = ({ open, sourceYear, availableTargets, linkedCount, onConfirm, onClose }) => {
  const unlockedTargets = availableTargets.filter(
    (y) => sourceYear && y.year !== sourceYear.year && y.status !== 'Đã khóa'
  );
  const [targetYear, setTargetYear] = useState<number>(unlockedTargets[0]?.year || 0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && sourceYear) {
      const firstUnlocked = availableTargets.find(
        (y) => y.year !== sourceYear.year && y.status !== 'Đã khóa'
      );
      setTargetYear(firstUnlocked?.year || 0);
      setError('');
    }
  }, [open, sourceYear, availableTargets]);

  if (!open || !sourceYear) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetYear) {
      setError('Không có năm đích khả dụng (chưa bị khóa) để chuyển công việc.');
      return;
    }
    const res = onConfirm(sourceYear.year, targetYear);
    if (!res.ok) {
      setError(res.error || 'Không thể chuyển năm cho các công việc.');
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-transfer-title"
        className="w-full max-w-md bg-white border border-[#DCD8CF] rounded-xl p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#5C4033]" />
            <h3 id="bulk-transfer-title" className="font-display text-base font-bold text-[#3E2723]">
              Chuyển công việc sang năm khác
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chuyển năm"
            className="p-1 rounded-md text-[#78716C] hover:bg-[#F1F0EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#44403C] leading-relaxed">
          Chuyển toàn bộ <strong className="font-mono">{linkedCount}</strong> công việc đang thuộc{' '}
          <strong>{sourceYear.name}</strong> sang năm quản lý mới. Toàn bộ lịch sử xử lý, công đoạn, gia hạn và ghi chú sẽ được giữ nguyên vẹn.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="bulk-transfer-target" className="block text-xs font-medium text-[#3E2723] mb-1">
              Chọn năm quản lý đích *
            </label>
            <select
              id="bulk-transfer-target"
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#D6D3CD] rounded-lg bg-white"
            >
              {availableTargets
                .filter((y) => y.year !== sourceYear.year)
                .map((y) => (
                  <option key={y.id} value={y.year} disabled={y.status === 'Đã khóa'}>
                    {y.name} {y.status === 'Đã khóa' ? '(Đã khóa)' : ''}
                  </option>
                ))}
            </select>
          </div>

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
              disabled={unlockedTargets.length === 0}
              className="px-4 py-2 text-xs font-medium bg-[#5C4033] text-white rounded-lg hover:bg-[#3E2723] disabled:opacity-50"
            >
              Xác nhận chuyển {linkedCount} công việc
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

