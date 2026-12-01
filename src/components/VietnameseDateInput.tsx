import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  formatDisplayDate,
  getVietnamTodayIso,
  isValidIsoCalendarDate,
  parseVietnameseDateInput,
} from '../utils/workRules';

export interface VietnameseDateInputProps {
  id?: string;
  value: string; // YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  onValidityChange?: (error: string | null) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
  compact?: boolean;
}

const WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export const VietnameseDateInput: React.FC<VietnameseDateInputProps> = ({
  id,
  value,
  onChange,
  onValidityChange,
  disabled = false,
  required = false,
  placeholder = 'dd/mm/yyyy',
  ariaLabel,
  title,
  className = '',
  compact = false,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lastEmittedIsoRef = useRef<string>(value || '');

  const [text, setText] = useState<string>(() =>
    isValidIsoCalendarDate(value) ? formatDisplayDate(value) : ''
  );
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const todayVn = getVietnamTodayIso(new Date());
  const initialRefIso = isValidIsoCalendarDate(value) ? value : todayVn;
  const [viewYear, setViewYear] = useState<number>(() => Number(initialRefIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState<number>(() => Number(initialRefIso.slice(5, 7))); // 1..12

  // Sync external value changes without clobbering user typing of partial/invalid text
  useEffect(() => {
    if (value === lastEmittedIsoRef.current) {
      if (isValidIsoCalendarDate(value)) {
        const formatted = formatDisplayDate(value);
        setText((prev) => (prev === '' && value ? formatted : prev));
      }
      return;
    }
    lastEmittedIsoRef.current = value || '';
    if (isValidIsoCalendarDate(value)) {
      setText(formatDisplayDate(value));
      setInlineError(null);
      onValidityChange?.(null);
      setViewYear(Number(value.slice(0, 4)));
      setViewMonth(Number(value.slice(5, 7)));
    } else if (!value) {
      setText('');
      setInlineError(null);
      onValidityChange?.(null);
    }
  }, [value, onValidityChange]);

  const updatePopoverPosition = () => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = 280;
    const popHeight = 315;
    const margin = 8;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popWidth - margin);
    }
    if (left < margin) left = margin;

    let top = rect.bottom + 4;
    if (top + popHeight > window.innerHeight - margin && rect.top - popHeight - 4 >= margin) {
      top = rect.top - popHeight - 4;
    }
    setPopoverPos({ top, left });
  };

  useEffect(() => {
    if (!pickerOpen) return;
    updatePopoverPosition();

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapperRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setPickerOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    const handleScrollOrResize = () => {
      updatePopoverPosition();
    };

    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [pickerOpen]);

  const handleInputChange = (rawNext: string) => {
    setText(rawNext);
    const trimmed = rawNext.trim();

    if (!trimmed) {
      const err = required ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' : null;
      setInlineError(null);
      onValidityChange?.(err);
      lastEmittedIsoRef.current = '';
      onChange('');
      return;
    }

    if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(trimmed)) {
      const parsed = parseVietnameseDateInput(trimmed);
      if (parsed.ok && parsed.iso) {
        setInlineError(null);
        onValidityChange?.(null);
        lastEmittedIsoRef.current = parsed.iso;
        setViewYear(Number(parsed.iso.slice(0, 4)));
        setViewMonth(Number(parsed.iso.slice(5, 7)));
        onChange(parsed.iso);
      } else {
        const msg = parsed.error || 'Ngày không hợp lệ (định dạng dd/mm/yyyy).';
        setInlineError(msg);
        onValidityChange?.(msg);
      }
      return;
    }

    // Incomplete or malformed while typing: report invalid to parent without flashing error mid-typing
    setInlineError(null);
    onValidityChange?.(
      `Ngày "${trimmed}" chưa đúng định dạng dd/mm/yyyy (ví dụ: 05/12/2026).`
    );
  };

  const handleInputBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setInlineError(required ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' : null);
      onValidityChange?.(required ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' : null);
      return;
    }
    const parsed = parseVietnameseDateInput(trimmed);
    if (parsed.ok && parsed.iso) {
      setText(formatDisplayDate(parsed.iso));
      setInlineError(null);
      onValidityChange?.(null);
      if (parsed.iso !== value) {
        lastEmittedIsoRef.current = parsed.iso;
        onChange(parsed.iso);
      }
    } else {
      const msg = parsed.error || 'Ngày không hợp lệ (định dạng dd/mm/yyyy).';
      setInlineError(msg);
      onValidityChange?.(msg);
    }
  };

  const handlePickIsoDate = (iso: string) => {
    setText(formatDisplayDate(iso));
    setInlineError(null);
    onValidityChange?.(null);
    lastEmittedIsoRef.current = iso;
    onChange(iso);
    setPickerOpen(false);
  };

  const handleClear = () => {
    setText('');
    setInlineError(required ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' : null);
    onValidityChange?.(required ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.' : null);
    lastEmittedIsoRef.current = '';
    onChange('');
    setPickerOpen(false);
  };

  const calendarCells = useMemo(() => {
    const first = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    const startWeekday = (first.getUTCDay() + 6) % 7; // 0 = T2
    const gridStart = new Date(first);
    gridStart.setUTCDate(first.getUTCDate() - startWeekday);

    return Array.from({ length: 42 }, (_, i) => {
      const dt = new Date(gridStart);
      dt.setUTCDate(gridStart.getUTCDate() + i);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const dateStr = `${y}-${pad2(m)}-${pad2(d)}`;
      return {
        dateStr,
        dayNum: d,
        inMonth: m === viewMonth && y === viewYear,
      };
    });
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth() + 1);
  };

  const yearOptions = useMemo(() => {
    const currentYr = Number(todayVn.slice(0, 4));
    const minY = Math.min(2020, currentYr - 5, viewYear - 2);
    const maxY = Math.max(2035, currentYr + 5, viewYear + 2);
    const arr: number[] = [];
    for (let y = minY; y <= maxY; y += 1) arr.push(y);
    return arr;
  }, [todayVn, viewYear]);

  const padClasses = compact ? 'pl-2.5 pr-8 py-1.5 text-xs' : 'pl-3 pr-8 py-2 text-xs';

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={text}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={handleInputBlur}
          placeholder={placeholder}
          aria-label={ariaLabel}
          title={title || 'Định dạng dd/mm/yyyy (Ngày/Tháng/Năm)'}
          aria-invalid={Boolean(inlineError)}
          className={`w-full font-mono tabular-nums border rounded-lg focus:outline-none ${padClasses} ${
            disabled
              ? 'bg-[#F6F5F2] text-[#64748B] border-[#D6D3CD] cursor-not-allowed'
              : inlineError
              ? 'bg-white border-[#DC2626] ring-1 ring-[#DC2626]/20 text-[#3E2723]'
              : 'bg-white border-[#D6D3CD] text-[#3E2723] focus:border-[#B8860B]'
          }`}
        />
        {!disabled && text && !required && !pickerOpen && (
          <button
            type="button"
            tabIndex={-1}
            onClick={handleClear}
            aria-label="Xóa ngày"
            title="Xóa ngày"
            className="absolute right-7 p-0.5 text-[#94A3B8] hover:text-[#3E2723]"
          >
            <X className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            if (!pickerOpen) {
              const refIso = isValidIsoCalendarDate(value) ? value : todayVn;
              setViewYear(Number(refIso.slice(0, 4)));
              setViewMonth(Number(refIso.slice(5, 7)));
              updatePopoverPosition();
            }
            setPickerOpen((o) => !o);
          }}
          aria-label={`Chọn ngày từ lịch${ariaLabel ? `: ${ariaLabel}` : ''}`}
          title="Chọn ngày từ lịch (dd/mm/yyyy)"
          className="absolute right-1.5 p-1 rounded text-[#5C4033] hover:bg-[#F1F0EC] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Calendar className="w-3.5 h-3.5" />
        </button>
      </div>

      {inlineError && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-[#DC2626] leading-snug">
          {inlineError}
        </p>
      )}

      {pickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Bộ chọn ngày (dd/mm/yyyy)"
            style={{ top: popoverPos.top, left: popoverPos.left }}
            className="fixed z-[120] w-[280px] bg-white border border-[#DCD8CF] rounded-xl shadow-2xl p-3 space-y-2.5 text-xs select-none"
          >
            {/* Header Month / Year controls */}
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Tháng trước"
                className="p-1 rounded-md border border-[#E2E1DC] text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Chọn tháng"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="px-1.5 py-1 text-xs font-semibold text-[#3E2723] bg-[#FAF9F6] border border-[#DCD8CF] rounded-md"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      Tháng {pad2(m)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Chọn năm"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="px-1.5 py-1 text-xs font-mono font-semibold text-[#3E2723] bg-[#FAF9F6] border border-[#DCD8CF] rounded-md"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Tháng sau"
                className="p-1 rounded-md border border-[#E2E1DC] text-[#3E2723] hover:bg-[#F6F5F2]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#64748B]">
              {WEEKDAYS_VI.map((w) => (
                <div key={w} className="py-0.5">
                  {w}
                </div>
              ))}
            </div>

            {/* Day cells */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                const isSelected = value === cell.dateStr;
                const isToday = cell.dateStr === todayVn;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => handlePickIsoDate(cell.dateStr)}
                    aria-label={formatDisplayDate(cell.dateStr)}
                    className={`h-7 rounded-md font-mono text-[11px] tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[#5C4033] text-white font-bold'
                        : isToday
                        ? 'border border-[#B8860B] bg-[#FBF7EB] text-[#3E2723] font-semibold'
                        : cell.inMonth
                        ? 'text-[#231F1D] hover:bg-[#F1F0EC]'
                        : 'text-[#94A3B8] hover:bg-[#F6F5F2]'
                    }`}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-1.5 border-t border-[#EFECE6]">
              <button
                type="button"
                onClick={() => handlePickIsoDate(todayVn)}
                className="px-2 py-1 text-[11px] font-medium text-[#5C4033] hover:bg-[#F6F5F2] rounded"
              >
                Hôm nay ({formatDisplayDate(todayVn)})
              </button>
              {!required && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-2 py-1 text-[11px] font-medium text-[#64748B] hover:text-[#DC2626] rounded"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
