import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { Project, ScrapeJob } from '../types';

export function HistoryPage({
  onSelectProjectForAction,
  notify,
}: {
  onSelectProjectForAction: (projectId: number, page: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [jobs, setJobs] = useState<ScrapeJob[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const [hist, projList] = await Promise.all([api.getHistory(), api.getProjects()]);
      setJobs(hist.jobs);
      setProjects(projList);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleQuickDownload = async (job: ScrapeJob, format: 'csv' | 'xlsx' | 'json') => {
    try {
      const filename = await api.downloadExport({
        sourceType: 'project',
        projectId: job.project_id,
        format,
        datasetName: job.project_name || `project_${job.project_id}`,
      });
      notify('success', `Downloaded ${filename}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleDeleteProject = async (id: number, name: string) => {
    try {
      await api.deleteProject(id);
      notify('success', `Deleted project "${name}".`);
      await loadHistory();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Scraping History
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Audit past scraping jobs, inspect extraction counts, and re-download historical datasets.
        </p>
      </div>

      {/* Job Execution History Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Execution Log ({jobs.length})
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading scraping history...</div>
        ) : jobs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No scraping jobs have been executed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Project Name</th>
                  <th className="py-2.5 px-4 font-medium">Website URL</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Records</th>
                  <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Download Dataset</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {job.project_name}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 max-w-[220px] truncate">
                      {job.base_url}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {job.started_at}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {job.records_collected.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {job.duration_ms !== null ? `${(job.duration_ms / 1000).toFixed(2)}s` : '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      {job.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {job.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProjectForAction(job.project_id, 'preview')}
                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                          title="Preview Records"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {(['csv', 'xlsx', 'json'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            disabled={job.records_collected === 0}
                            onClick={() => handleQuickDownload(job, fmt)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono uppercase rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                          >
                            <Download className="w-3 h-3" />
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Saved Projects Management */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Configured Projects ({projects.length})
          </h2>
        </div>
        {projects.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No projects saved.</div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {projects.map((p) => (
              <div
                key={p.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {p.name}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {p.base_url} · {p.engine} · {p.url_count ?? 0} URLs ·{' '}
                    {(p.record_count ?? 0).toLocaleString()} records
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectProjectForAction(p.id, 'extraction')}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    Re-Run
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(p.id, p.name)}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                    title="Delete project"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
