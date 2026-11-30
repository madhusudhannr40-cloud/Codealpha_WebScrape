import { useEffect, useState } from 'react';
import { api } from '../api';
import { HorizontalBarChart } from '../components/Charts';
import type { QualityReport } from '../types';

interface AnalyticsData {
  projectsCount: number;
  jobsCount: number;
  quality: QualityReport;
  siteStats: {
    projectId: number;
    projectName: string;
    baseUrl: string;
    engine: string;
    totalUrls: number;
    totalRecords: number;
    cleanedRecords: number;
    recordsWithMissing: number;
  }[];
}

export function AnalyticsPage({
  notify,
}: {
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getAnalytics()
      .then((res) => setData(res))
      .catch((err) =>
        notify('error', err instanceof Error ? err.message : 'Failed to load analytics')
      )
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Computing extraction statistics and quality metrics...
      </div>
    );
  }

  const quality = data?.quality;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Analytics &amp; Reports
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Website-wise extraction statistics, completeness audits, missing-value analysis, and duplicate diagnostics.
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Extracted Records</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {(quality?.totalRecords ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Global Completeness</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {quality?.completenessScore ?? 100}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Detected Duplicates</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {(quality?.duplicateRecords ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cleaned Records</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {(quality?.cleanedRecords ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Visual Breakdown Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Website-Wise Extraction Volume
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Total structured rows extracted per website project
          </p>
          <HorizontalBarChart
            items={(data?.siteStats || []).map((s) => ({
              label: s.projectName,
              value: s.totalRecords,
              sublabel: `${s.totalUrls} URLs`,
            }))}
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Missing-Value Hotspots by Column
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Columns with the highest count of empty or null values
          </p>
          <HorizontalBarChart
            items={(quality?.columnStats || [])
              .filter((c) => c.missing > 0)
              .slice(0, 8)
              .map((c) => ({
                label: c.column,
                value: c.missing,
                sublabel: `${c.missingPct}%`,
              }))}
            valueUnit="missing"
            accentColor="#D97706"
            emptyText="Zero missing values detected across all extracted columns."
          />
        </div>
      </div>

      {/* Website-Wise Quality Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Website Data Quality Report
          </h2>
        </div>
        {!data?.siteStats || data.siteStats.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No websites scraped yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium">Base URL</th>
                  <th className="py-2.5 px-4 font-medium">Engine</th>
                  <th className="py-2.5 px-4 font-medium text-right">URLs</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Records</th>
                  <th className="py-2.5 px-4 font-medium text-right">Cleaned</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rows w/ Missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.siteStats.map((s) => (
                  <tr key={s.projectId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {s.projectName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 max-w-[220px] truncate">
                      {s.baseUrl}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {s.engine}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {s.totalUrls}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {s.totalRecords.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {Number(s.cleanedRecords || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {Number(s.recordsWithMissing || 0).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
