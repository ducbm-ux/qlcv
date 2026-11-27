import React from 'react';
import { CalendarRange } from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { sortManagedYearsNewestFirst } from '../utils/workRules';

interface SystemYearFilterProps {
  id: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const SystemYearFilter: React.FC<SystemYearFilterProps> = ({
  id,
  label = 'Năm quản lý:',
  compact = false,
  className = '',
}) => {
  const { state, selectedYear, setSelectedYear } = useWork();
  const sortedYears = sortManagedYearsNewestFirst(state.managedYears);

  const selectValue =
    selectedYear === 'ALL' ? 'ALL' : selectedYear === null ? '' : String(selectedYear);

  return (
    <label
      htmlFor={id}
      className={`inline-flex items-center gap-1.5 text-xs text-[#5C4033] ${className}`}
    >
      {!compact && <CalendarRange className="w-3.5 h-3.5 text-[#B8860B] shrink-0" />}
      {label && <span className="font-medium whitespace-nowrap">{label}</span>}
      <select
        id={id}
        value={selectValue}
        onChange={(e) => {
          const val = e.target.value;
          if (!val) return;
          setSelectedYear(val === 'ALL' ? 'ALL' : Number(val));
        }}
        aria-label="Bộ lọc năm quản lý"
        className={`font-mono tabular-nums font-medium rounded-lg focus:outline-none focus:ring-1 focus:ring-[#B8860B] border ${
          selectedYear === null
            ? 'border-[#D97706] bg-[#FFFBEB] text-[#92400E]'
            : compact
            ? 'border-[#D6D3CD] bg-[#F6F5F2] text-[#3E2723]'
            : 'border-[#D6D3CD] bg-white text-[#3E2723]'
        } ${compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1.5 text-xs'}`}
      >
        {selectedYear === null && (
          <option value="" disabled>
            -- Chưa chọn năm mặc định --
          </option>
        )}
        <option value="ALL">Tất cả các năm</option>
        {sortedYears.map((y) => {
          const hints: string[] = [];
          if (y.year === state.settings.defaultYear) hints.push('Mặc định');
          if (y.status === 'Đã khóa') hints.push('Đã khóa');
          else if (y.status === 'Lập kế hoạch') hints.push('Kế hoạch');
          else if (y.status === 'Lưu trữ') hints.push('Lưu trữ');
          const suffix = hints.length > 0 ? ` (${hints.join(', ')})` : '';
          return (
            <option key={y.id} value={String(y.year)}>
              {y.name}
              {suffix}
            </option>
          );
        })}
      </select>
    </label>
  );
};
