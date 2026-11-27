import React, { useMemo } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { useWork } from '../context/WorkContext';
import { NavSection } from '../types/work';
import {
  computeDashboardMetrics,
  getVietnamTodayIso,
  isYearLocked,
} from '../utils/workRules';
import { getDomainStyle, ProgressBar } from './StatusBadge';
import { DashboardCharts } from './Charts';
import { SystemYearFilter } from './SystemYearFilter';

export const DashboardView: React.FC = () => {
  const {
    state,
    selectedYear,
    setActiveNav,
    setTaskStatusQuickFilter,
  } = useWork();

  const todayStr = getVietnamTodayIso(new Date());

  const metrics = useMemo(
    () =>
      computeDashboardMetrics(
        state.tasks,
        state.domains,
        selectedYear,
        todayStr,
        state.settings.defaultReminderDays,
        state.managedYears
      ),
    [state.tasks, state.domains, selectedYear, todayStr, state.settings.defaultReminderDays, state.managedYears]
  );

  const selectedYearLocked =
    typeof selectedYear === 'number' && isYearLocked(selectedYear, state.managedYears);

  const navigateWithFilter = (filter: string) => {
    setTaskStatusQuickFilter(filter);
    setActiveNav('all-tasks');
  };

  const kpiCards: Array<{
    label: string;
    value: string | number;
    filterKey: string;
    accentClass: string;
    subtext: string;
  }> = [
    {
      label: 'Tổng số công việc',
      value: metrics.total,
      filterKey: 'ALL',
      accentClass: 'text-[#3E2723]',
      subtext:
        selectedYear === 'ALL'
          ? 'Tất cả các năm'
          : selectedYear === null
          ? 'Chưa chọn năm mặc định'
          : `Năm ${selectedYear}`,
    },
    {
      label: 'Chưa thực hiện',
      value: metrics.notStarted,
      filterKey: 'Chưa thực hiện',
      accentClass: 'text-[#64748B]',
      subtext: 'Chờ khởi động',
    },
    {
      label: 'Đang thực hiện',
      value: metrics.inProgress,
      filterKey: 'Đang thực hiện',
      accentClass: 'text-[#1D4ED8]',
      subtext: 'Đang triển khai',
    },
    {
      label: 'Chờ xử lý',
      value: metrics.pending,
      filterKey: 'Chờ xử lý',
      accentClass: 'text-[#B45309]',
      subtext: 'Chờ phản hồi / duyệt',
    },
    {
      label: 'Đã hoàn thành',
      value: metrics.completed,
      filterKey: 'Hoàn thành',
      accentClass: 'text-[#15803D]',
      subtext: `${metrics.onTimeCompleted} đúng hạn`,
    },
    {
      label: 'Sắp đến hạn',
      value: metrics.dueSoon,
      filterKey: 'DUE_SOON',
      accentClass: 'text-[#D97706]',
      subtext: `Trong ${Math.max(7, state.settings.defaultReminderDays)} ngày tới`,
    },
    {
      label: 'Quá hạn',
      value: metrics.overdue,
      filterKey: 'OVERDUE',
      accentClass: 'text-[#DC2626]',
      subtext: 'Cần xử lý ngay',
    },
    {
      label: 'Tỷ lệ hoàn thành chung',
      value: `${metrics.completionRate}%`,
      filterKey: 'Hoàn thành',
      accentClass: 'text-[#5C4033]',
      subtext: `${metrics.paused} đang tạm hoãn`,
    },
  ];

  const getDomainNavId = (domainId: string): NavSection => {
    if (domainId === 'domain-qa') return 'domain-qa';
    if (domainId === 'domain-exam') return 'domain-exam';
    if (domainId === 'domain-inspect') return 'domain-inspect';
    if (domainId === 'domain-other') return 'domain-other';
    return domainId as NavSection;
  };

  return (
    <div className="space-y-6">
      {/* Bộ lọc năm trên Dashboard */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-bold text-[#3E2723]">
            TỔNG QUAN CÔNG VIỆC{' '}
            {selectedYear === 'ALL'
              ? '– TẤT CẢ CÁC NĂM'
              : selectedYear === null
              ? '– CHƯA THIẾT LẬP NĂM MẶC ĐỊNH'
              : `– NĂM ${selectedYear}`}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {selectedYear === 'ALL'
              ? 'Đang tổng hợp số liệu từ toàn bộ các năm quản lý trong hệ thống.'
              : selectedYear === null
              ? 'Vui lòng thiết lập Năm mặc định trong Cài đặt > Quản lý năm hoặc chọn năm tại bộ lọc để xem số liệu.'
              : `Số liệu thống kê tự động theo các công việc thuộc năm quản lý ${selectedYear}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {selectedYearLocked && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155]">
              <Lock className="w-3.5 h-3.5" />
              <span>Năm đã khóa (Chỉ xem)</span>
            </span>
          )}
          <SystemYearFilter id="dashboard-year-select" label="Lọc năm:" />
        </div>
      </section>

      {/* 1. 8 Thẻ thống kê tổng quan */}
      <section aria-label="Thống kê tổng quan công việc">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {kpiCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => navigateWithFilter(card.filterKey)}
              className="text-left bg-white border border-[#E2E1DC] hover:border-[#B8860B] rounded-xl p-4 transition-colors group"
            >
              <p className="text-xs font-medium text-[#64748B] leading-snug">{card.label}</p>
              <p
                className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${card.accentClass}`}
              >
                {card.value}
              </p>
              <p className="text-[11px] text-[#78716C] mt-1 leading-snug group-hover:text-[#5C4033]">
                {card.subtext}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Thống kê theo 04 mảng công việc (và mảng mở rộng nếu có) */}
      <section aria-label="Thống kê theo mảng công việc">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-semibold text-[#3E2723]">
            Thống kê theo mảng công việc
          </h2>
          <span className="text-xs text-[#64748B]">Bấm vào từng mảng để xem chi tiết</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {metrics.domainStats.map((dStat) => {
            const style = getDomainStyle(dStat.domain.colorKey);
            return (
              <button
                key={dStat.domain.id}
                type="button"
                onClick={() => {
                  setTaskStatusQuickFilter('ALL');
                  setActiveNav(getDomainNavId(dStat.domain.id));
                }}
                className="text-left bg-white border border-[#E2E1DC] hover:border-[#5C4033] rounded-xl p-5 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-xs font-semibold ${style.text}`}>
                      {dStat.domain.code}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#78716C]" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-[#231F1D]">
                    {dStat.domain.name}
                  </h3>
                  <p className="text-xs text-[#64748B] line-clamp-2 leading-relaxed">
                    {dStat.domain.description}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <ProgressBar value={dStat.completionRate} status="Đang thực hiện" />
                  <div className="grid grid-cols-4 gap-1 pt-2 border-t border-[#F1F0EC] text-center">
                    <div>
                      <span className="block font-mono text-xs font-semibold tabular-nums text-[#231F1D]">
                        {dStat.total}
                      </span>
                      <span className="block text-[10px] text-[#64748B]">Tổng</span>
                    </div>
                    <div>
                      <span className="block font-mono text-xs font-semibold tabular-nums text-[#15803D]">
                        {dStat.completed}
                      </span>
                      <span className="block text-[10px] text-[#64748B]">Xong</span>
                    </div>
                    <div>
                      <span className="block font-mono text-xs font-semibold tabular-nums text-[#1D4ED8]">
                        {dStat.inProgress}
                      </span>
                      <span className="block text-[10px] text-[#64748B]">Đang làm</span>
                    </div>
                    <div>
                      <span className="block font-mono text-xs font-semibold tabular-nums text-[#DC2626]">
                        {dStat.overdue}
                      </span>
                      <span className="block text-[10px] text-[#64748B]">Quá hạn</span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Biểu đồ tiến độ tổng thể */}
      <DashboardCharts metrics={metrics} selectedYear={selectedYear} />
    </div>
  );
};
