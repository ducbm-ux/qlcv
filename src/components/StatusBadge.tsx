import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  PauseCircle,
  Circle,
  Hourglass,
  Flag,
} from 'lucide-react';
import { DeadlineStatus, DomainColorKey, PriorityLevel, StageStatus, TaskStatus } from '../types/work';

export function getDomainStyle(colorKey: DomainColorKey): {
  bar: string;
  text: string;
  surface: string;
  border: string;
} {
  switch (colorKey) {
    case 'brown':
      return {
        bar: 'bg-[#5C4033]',
        text: 'text-[#5C4033]',
        surface: 'bg-[#F5EFEA]',
        border: 'border-[#D9CEC5]',
      };
    case 'gold':
      return {
        bar: 'bg-[#B8860B]',
        text: 'text-[#9A6F04]',
        surface: 'bg-[#FBF7EB]',
        border: 'border-[#EAD8A6]',
      };
    case 'silver':
      return {
        bar: 'bg-[#64748B]',
        text: 'text-[#475569]',
        surface: 'bg-[#F1F5F9]',
        border: 'border-[#CBD5E1]',
      };
    case 'emerald':
      return {
        bar: 'bg-[#15803D]',
        text: 'text-[#15803D]',
        surface: 'bg-[#F0FDF4]',
        border: 'border-[#BBF7D0]',
      };
    case 'amber':
      return {
        bar: 'bg-[#B45309]',
        text: 'text-[#B45309]',
        surface: 'bg-[#FFFBEB]',
        border: 'border-[#FDE68A]',
      };
    default:
      return {
        bar: 'bg-[#57534E]',
        text: 'text-[#44403C]',
        surface: 'bg-[#F5F5F4]',
        border: 'border-[#D6D3D1]',
      };
  }
}

export const TaskStatusDisplay: React.FC<{ status: TaskStatus | StageStatus }> = ({ status }) => {
  switch (status) {
    case 'Hoàn thành':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Hoàn thành</span>
        </span>
      );
    case 'Đang thực hiện':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Đang thực hiện</span>
        </span>
      );
    case 'Chờ xử lý':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] whitespace-nowrap">
          <Hourglass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Chờ xử lý</span>
        </span>
      );
    case 'Tạm hoãn':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] whitespace-nowrap">
          <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Tạm hoãn</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] whitespace-nowrap">
          <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Chưa thực hiện</span>
        </span>
      );
  }
};

export const DeadlineStatusDisplay: React.FC<{ status: DeadlineStatus }> = ({ status }) => {
  switch (status) {
    case 'Đã hoàn thành':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Đã hoàn thành</span>
        </span>
      );
    case 'Quá hạn':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Quá hạn</span>
        </span>
      );
    case 'Đến hạn hôm nay':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EA580C] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Đến hạn hôm nay</span>
        </span>
      );
    case 'Sắp đến hạn gấp':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#D97706] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Sắp đến hạn gấp</span>
        </span>
      );
    case 'Sắp đến hạn':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Sắp đến hạn</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs text-[#64748B] whitespace-nowrap">
          <span>Còn trên 7 ngày</span>
        </span>
      );
  }
};

export const PriorityDisplay: React.FC<{ priority: PriorityLevel }> = ({ priority }) => {
  const color =
    priority === 'Cao'
      ? 'text-[#B91C1C] font-semibold'
      : priority === 'Trung bình'
      ? 'text-[#9A6F04] font-medium'
      : 'text-[#64748B]';
  return (
    <span className={`inline-flex items-center gap-1 text-xs whitespace-nowrap ${color}`}>
      <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{priority}</span>
    </span>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  status?: TaskStatus | StageStatus;
  showLabel?: boolean;
  heightClass?: string;
}> = ({ value, status, showLabel = true, heightClass = 'h-2' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  let fill = 'bg-[#5C4033]';
  if (status === 'Hoàn thành' || clamped >= 100) fill = 'bg-[#15803D]';
  else if (status === 'Đang thực hiện') fill = 'bg-[#1D4ED8]';
  else if (status === 'Tạm hoãn') fill = 'bg-[#94A3B8]';
  else if (status === 'Chờ xử lý') fill = 'bg-[#D97706]';

  return (
    <div className="flex items-center gap-2.5 w-full">
      <div className={`flex-1 bg-[#E7E5E0] rounded-sm overflow-hidden ${heightClass}`}>
        <div
          className={`h-full transition-all duration-200 ${fill}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel && (
        <span className="font-mono text-xs tabular-nums text-[#3E2723] w-11 text-right shrink-0">
          {clamped}%
        </span>
      )}
    </div>
  );
};
