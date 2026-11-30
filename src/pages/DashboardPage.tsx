import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  Play,
  Plus,
} from 'lucide-react';
import { api } from '../api';
import { ActivityColumnChart, HorizontalBarChart } from '../components/Charts';
import type { DashboardSummary } from '../types';

export function DashboardPage({
  onNavigate,
  onSelectProjectForAction,
  notify,
}: {
  onNavigate: (page: string) => void;
  onSelectProjectForAction: (projectId: number, page: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickUrl, setQuickUrl] = useState('https://quotes.toscrape.com/');
  const [quickRunning, setQuickRunning] = useState(false);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const data = await api.getDashboard();
      setSummary(data);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleQuickStartScrape = async () => {
    if (!quickUrl.trim()) return;
    try {
      setQuickRunning(true);
      const host = new URL(quickUrl.trim()).hostname.replace(/^www\./, '');
      const project = await api.createProject({
        name: `Quick Scrape — ${host}`,
        description: `Automated extraction initialized from dashboard for ${quickUrl.trim()}`,
        baseUrl: quickUrl.trim(),
        engine: 'beautifulsoup',
        maxDepth: 1,
        maxPages: 3,
        rateLimitMs: 500,
        respectRobots: true,
        selectedFields: ['headings', 'paragraphs', 'links', 'tables', 'images', 'metadata'],
      });
      const res = await api.runScrape({ projectId: project.id });
      notify(
        'success',
        `Extracted ${res.recordsCollected} structured records from ${res.urlsProcessed} URL(s).`
      );
      await loadDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Quick scrape failed');
    } finally {
      setQuickRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  const stats = [
    {
      label: 'Scraping Projects',
      value: summary?.totalProjects ?? 0,
      icon: FolderKanban,
      hint: 'Configured pipelines',
    },
    {
      label: 'URLs Processed',
      value: summary?.totalUrlsProcessed ?? 0,
      icon: Globe,
      hint: 'Validated & fetched',
    },
    {
      label: 'Records Collected',
      value: summary?.totalRecordsCollected ?? 0,
      icon: Database,
      hint: 'Structured rows',
    },
    {
      label: 'Successful Jobs',
      value: summary?.successfulJobs ?? 0,
      icon: CheckCircle2,
      hint: 'Completed runs',
      tone: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Failed Jobs',
      value: summary?.failedJobs ?? 0,
      icon: AlertCircle,
      hint: 'Errors or blocked',
      tone: 'text-rose-600 dark:text-rose-400',
    },
  ];

  const isEmptyWorkspace = (summary?.totalProjects ?? 0) === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Extraction Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Monitor active scraping pipelines, structured records collected, and dataset readiness.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('extraction')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Run Extraction
          </button>
          <button
            type="button"
            onClick={() => onNavigate('new-project')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Scraping Project
          </button>
        </div>
      </div>

      {/* 5 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{s.label}</span>
                <Icon className={`w-4 h-4 ${s.tone || 'text-slate-400 dark:text-slate-500'}`} />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {s.value.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{s.hint}</div>
            </div>
          );
        })}
      </div>

      {/* First-run Guided Launch if no projects yet */}
      {isEmptyWorkspace && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Start your first live web extraction
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                No projects exist in your SQLite database yet. Enter any permitted public URL below
                to validate <code className="text-xs font-mono">robots.txt</code>, fetch live HTML,
                and extract structured headings, paragraphs, links, tables, images, and metadata.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Permitted test targets:</span>
                {[
                  'https://quotes.toscrape.com/',
                  'https://books.toscrape.com/',
                  'https://example.com/',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQuickUrl(sample)}
                    className="font-mono underline decoration-slate-300 dark:decoration-slate-700 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
              <input
                type="url"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="https://quotes.toscrape.com/"
                aria-label="Public URL to scrape"
                className="w-full sm:w-80 px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                disabled={quickRunning}
                onClick={handleQuickStartScrape}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                {quickRunning ? 'Extracting...' : 'Extract Live URL'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Extraction Activity by Date
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Records collected across scheduled and manual runs
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Analytics
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <ActivityColumnChart data={summary?.dailyActivity || []} />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Records by Data Type
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Distribution of parsed HTML structures
            </p>
          </div>
          <HorizontalBarChart
            items={(summary?.recordsByType || []).map((r) => ({
              label: r.type.replace('_', ' '),
              value: r.count,
            }))}
            valueUnit="rows"
            accentColor="#0F766E"
          />
        </div>
      </div>

      {/* Bottom Row: Website Breakdown + Recent Activity Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Records by Project
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Volume collected per target website
            </p>
          </div>
          <HorizontalBarChart
            items={(summary?.recordsByProject || []).map((p) => ({
              label: p.projectName,
              value: p.count,
              sublabel: `${p.urls} URLs`,
            }))}
          />
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Extraction Activities
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest scraping jobs persisted in SQLite
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Full History
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!summary?.recentJobs || summary.recentJobs.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No scraping jobs executed yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('new-project')}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Create your first project
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Project</th>
                    <th className="py-2.5 px-4 font-medium">Engine</th>
                    <th className="py-2.5 px-4 font-medium text-right">URLs</th>
                    <th className="py-2.5 px-4 font-medium text-right">Records</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {summary.recentJobs.map((job) => (
                    <tr
                      key={job.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                          {job.project_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {job.base_url}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {job.engine === 'scrapy' ? 'Scrapy' : 'BeautifulSoup'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {job.urls_processed}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        {job.records_collected.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4">
                        {job.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Completed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {job.status}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectProjectForAction(job.project_id, 'preview')}
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
