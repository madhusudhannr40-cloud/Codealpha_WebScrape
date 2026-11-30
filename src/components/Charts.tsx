import { useState } from 'react';

interface BarItem {
  label: string;
  value: number;
  sublabel?: string;
}

export function HorizontalBarChart({
  items,
  valueUnit = 'records',
  accentColor = '#2563EB',
  emptyText = 'No extraction data recorded yet.',
}: {
  items: BarItem[];
  valueUnit?: string;
  accentColor?: string;
  emptyText?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!items || items.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(...items.map((i) => i.value), 1);

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
        const isHovered = hoveredIdx === idx;
        return (
          <div
            key={`${item.label}-${idx}`}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className="group"
          >
            <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                {item.label}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                {item.value.toLocaleString()} {valueUnit}
                {item.sublabel ? ` · ${item.sublabel}` : ''}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-sm transition-all duration-200"
                style={{
                  width: `${pct}%`,
                  backgroundColor: accentColor,
                  opacity: hoveredIdx === null || isHovered ? 1 : 0.55,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ActivityColumnChart({
  data,
  emptyText = 'Run your first scraping job to populate daily activity.',
}: {
  data: { date: string; records: number; jobs: number }[];
  emptyText?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxRecords = Math.max(...data.map((d) => d.records), 1);
  const chartHeight = 160;

  return (
    <div className="w-full">
      <div className="relative h-44 flex items-end gap-2 pt-6 pb-2 border-b border-slate-200 dark:border-slate-800">
        {data.map((d, idx) => {
          const barHeight = Math.max(6, Math.round((d.records / maxRecords) * (chartHeight - 28)));
          const isActive = activeIdx === idx;
          return (
            <div
              key={d.date}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className="relative flex-1 flex flex-col items-center justify-end h-full min-w-[20px]"
            >
              {isActive && (
                <div className="absolute -top-1 z-10 whitespace-nowrap rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-2 py-1 text-[11px] font-mono tabular-nums shadow-sm">
                  {d.date}: {d.records} recs ({d.jobs} {d.jobs === 1 ? 'job' : 'jobs'})
                </div>
              )}
              <div
                className="w-full max-w-[34px] rounded-t-sm bg-blue-600 dark:bg-blue-500 transition-opacity duration-150 cursor-pointer"
                style={{
                  height: `${barHeight}px`,
                  opacity: activeIdx === null || isActive ? 1 : 0.5,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        {data.map((d) => (
          <span key={d.date} className="flex-1 text-center truncate">
            {d.date.slice(5)}
          </span>
        ))}
      </div>
    </div>
  );
}
