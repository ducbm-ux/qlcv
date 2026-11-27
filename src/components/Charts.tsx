import React from 'react';
import { YearFilterValue } from '../types/work';
import { DashboardMetrics } from '../utils/workRules';

interface ChartsProps {
  metrics: DashboardMetrics;
  selectedYear: YearFilterValue;
}

export const DashboardCharts: React.FC<ChartsProps> = ({ metrics, selectedYear }) => {
  const yearLabel =
    selectedYear === 'ALL'
      ? 'tất cả các năm'
      : selectedYear === null
      ? 'năm chưa thiết lập'
      : `năm ${selectedYear}`;
  const yearBadge =
    selectedYear === 'ALL'
      ? 'Tất cả các năm'
      : selectedYear === null
      ? 'Chưa chọn năm'
      : `Năm ${selectedYear}`;
  const statusItems = [
    { label: 'Hoàn thành', count: metrics.completed, color: '#15803D' },
    { label: 'Đang thực hiện', count: metrics.inProgress, color: '#1D4ED8' },
    { label: 'Chờ xử lý', count: metrics.pending, color: '#D97706' },
    { label: 'Chưa thực hiện', count: metrics.notStarted, color: '#94A3B8' },
    { label: 'Tạm hoãn', count: metrics.paused, color: '#5C4033' },
  ];

  const totalStatus = statusItems.reduce((acc, s) => acc + s.count, 0);
  const maxMonthly = Math.max(1, ...metrics.monthlyCompleted);
  const maxYearlyTotal = Math.max(1, ...metrics.yearlyTrends.map((y) => y.total));

  const totalCompletedTimed = metrics.onTimeCompleted + metrics.overdueCompleted;
  const onTimePct =
    totalCompletedTimed > 0 ? Math.round((metrics.onTimeCompleted / totalCompletedTimed) * 100) : 0;
  const overdueCompPct = totalCompletedTimed > 0 ? 100 - onTimePct : 0;

  // Donut arc calculations
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* 1. Tỷ lệ hoàn thành theo từng mảng */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#3E2723]">
            Tỷ lệ hoàn thành theo mảng công việc
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tính tự động theo công việc thuộc {yearLabel}
          </p>
        </div>
        <div className="space-y-3.5">
          {metrics.domainStats.map((d) => (
            <div key={d.domain.id} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#231F1D] truncate pr-2">{d.domain.name}</span>
                <span className="font-mono tabular-nums text-[#5C4033] shrink-0">
                  {d.completed}/{d.total} ({d.completionRate}%)
                </span>
              </div>
              <div className="h-2.5 w-full bg-[#EFECE6] rounded-sm overflow-hidden">
                <div
                  className="h-full bg-[#B8860B] transition-all duration-300"
                  style={{ width: `${d.completionRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Số lượng công việc theo trạng thái & Tỷ lệ đúng hạn/quá hạn */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#3E2723]">
            Phân bổ trạng thái &amp; Đúng hạn / Quá hạn
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tổng {totalStatus} công việc trong {yearLabel}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-32 h-32 shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-label="Biểu đồ trạng thái công việc">
              <circle cx="60" cy="60" r={radius} fill="none" stroke="#EFECE6" strokeWidth="14" />
              {totalStatus > 0 &&
                statusItems.map((item) => {
                  const pct = item.count / totalStatus;
                  const dash = pct * circumference;
                  const offset = -runningOffset;
                  runningOffset += dash;
                  if (item.count === 0) return null;
                  return (
                    <circle
                      key={item.label}
                      cx="60"
                      cy="60"
                      r={radius}
                      fill="none"
                      stroke={item.color}
                      strokeWidth="14"
                      strokeDasharray={`${dash} ${circumference}`}
                      strokeDashoffset={offset}
                    />
                  );
                })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-lg font-bold tabular-nums text-[#3E2723]">
                {metrics.completionRate}%
              </span>
              <span className="text-[10px] text-[#64748B]">Hoàn thành</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {statusItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#231F1D]">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.label}</span>
                </span>
                <span className="font-mono tabular-nums font-medium text-[#3E2723]">
                  {item.count}
                </span>
              </div>
            ))}

            <div className="pt-2.5 mt-2.5 border-t border-[#E2E1DC] space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#5C4033] font-medium">Hoàn thành đúng hạn / trễ hạn</span>
                <span className="font-mono tabular-nums text-[#3E2723]">
                  {metrics.onTimeCompleted} / {metrics.overdueCompleted}
                </span>
              </div>
              <div className="h-2 w-full bg-[#EFECE6] rounded-sm overflow-hidden flex">
                <div
                  className="bg-[#15803D] h-full"
                  style={{ width: `${onTimePct}%` }}
                  title={`Đúng hạn: ${metrics.onTimeCompleted}`}
                />
                <div
                  className="bg-[#DC2626] h-full"
                  style={{ width: `${overdueCompPct}%` }}
                  title={`Quá hạn: ${metrics.overdueCompleted}`}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Số lượng công việc hoàn thành theo tháng */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#3E2723]">
            Công việc hoàn thành theo tháng ({yearBadge})
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Dựa trên ngày hoàn thành thực tế từ T1 đến T12
          </p>
        </div>
        <div className="h-44 flex items-end gap-2 pt-4">
          {metrics.monthlyCompleted.map((count, idx) => {
            const pct = Math.round((count / maxMonthly) * 100);
            return (
              <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="font-mono text-[11px] tabular-nums text-[#5C4033]">
                  {count > 0 ? count : ''}
                </span>
                <div className="w-full max-w-[26px] bg-[#F1F0EC] rounded-t-sm h-28 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-[#5C4033] transition-all duration-300 rounded-t-sm"
                    style={{ height: `${count > 0 ? Math.max(10, pct) : 0}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                  T{idx + 1}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Xu hướng công việc qua các năm */}
      <section className="bg-white border border-[#E2E1DC] rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#3E2723]">
            Xu hướng công việc qua các năm
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            So sánh tổng số công việc khởi tạo và số hoàn thành theo từng năm
          </p>
        </div>
        <div className="space-y-3">
          {metrics.yearlyTrends.map((item) => {
            const totalW = Math.round((item.total / maxYearlyTotal) * 100);
            const compW = Math.round((item.completed / maxYearlyTotal) * 100);
            return (
              <div key={item.year} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#3E2723] tabular-nums">
                    Năm {item.year}
                  </span>
                  <span className="font-mono tabular-nums text-[#64748B]">
                    Hoàn thành {item.completed} / Tổng {item.total}
                  </span>
                </div>
                <div className="relative h-4 bg-[#F1F0EC] rounded-sm overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#CBD5E1]"
                    style={{ width: `${totalW}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-[#B8860B]"
                    style={{ width: `${compW}%` }}
                  />
                </div>
              </div>
            );
          })}
          <div className="flex items-center gap-4 pt-2 text-[11px] text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#B8860B] inline-block rounded-xs" />
              Đã hoàn thành
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#CBD5E1] inline-block rounded-xs" />
              Tổng phát sinh
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
