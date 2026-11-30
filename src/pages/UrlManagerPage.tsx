import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { Project, TargetUrl } from '../types';

export function UrlManagerPage({
  selectedProjectId,
  onSelectProject,
  onNavigate,
  notify,
}: {
  selectedProjectId: number | null;
  onSelectProject: (id: number | null) => void;
  onNavigate: (page: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [urls, setUrls] = useState<TargetUrl[]>([]);
  const [loading, setLoading] = useState(true);
  const [newUrl, setNewUrl] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [targetProjectId, setTargetProjectId] = useState<number>(selectedProjectId || 0);
  const [adding, setAdding] = useState(false);

  const loadAll = async (projFilter?: number | null) => {
    try {
      setLoading(true);
      const [projs, urlList] = await Promise.all([
        api.getProjects(),
        api.getUrls(projFilter || undefined),
      ]);
      setProjects(projs);
      setUrls(urlList);
      if (!targetProjectId && projs.length > 0) {
        setTargetProjectId(projFilter || projs[0].id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load URLs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(selectedProjectId);
  }, [selectedProjectId]);

  const handleAddUrl = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetProjectId) {
      notify('error', 'Create or select a project first.');
      return;
    }
    if (!newUrl.trim()) {
      notify('error', 'Enter a valid public URL.');
      return;
    }
    try {
      setAdding(true);
      await api.addUrl({
        projectId: targetProjectId,
        url: newUrl.trim(),
        label: newLabel.trim(),
      });
      setNewUrl('');
      setNewLabel('');
      notify('success', 'Target URL validated and added.');
      await loadAll(selectedProjectId);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add URL');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteUrl = async (id: number) => {
    try {
      await api.deleteUrl(id);
      setUrls((prev) => prev.filter((u) => u.id !== id));
      notify('success', 'URL removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Website URL Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage target page queues, verify <code className="text-xs font-mono">robots.txt</code> permissions, and monitor HTTP status codes.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedProjectId ?? ''}
            onChange={(e) => onSelectProject(e.target.value ? Number(e.target.value) : null)}
            aria-label="Filter by project"
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Add URL Form */}
      <form
        onSubmit={handleAddUrl}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Add Target URL to Queue
        </h2>
        {projects.length === 0 ? (
          <div className="text-sm text-slate-500 dark:text-slate-400 flex items-center justify-between gap-4">
            <span>You need at least one scraping project before registering target URLs.</span>
            <button
              type="button"
              onClick={() => onNavigate('new-project')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
            >
              Create Project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Project
              </label>
              <select
                value={targetProjectId}
                onChange={(e) => setTargetProjectId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Public Page URL *
              </label>
              <input
                type="url"
                required
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://quotes.toscrape.com/page/2/"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Label
              </label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Page 2"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={adding}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {adding ? 'Validating...' : 'Add URL'}
              </button>
            </div>
          </div>
        )}
      </form>

      {/* URLs Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {urls.length} registered URL{urls.length === 1 ? '' : 's'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading target URLs...</div>
        ) : urls.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No target URLs found for the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Target URL</th>
                  <th className="py-2.5 px-4 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium">Robots</th>
                  <th className="py-2.5 px-4 font-medium text-right">HTTP</th>
                  <th className="py-2.5 px-4 font-medium text-right">Records</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {urls.map((u) => (
                  <tr
                    key={u.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 max-w-[320px]">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                          {u.url}
                        </span>
                        <a
                          href={u.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-slate-400 hover:text-blue-600 shrink-0"
                          title="Open URL"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      {u.label && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {u.label}
                        </div>
                      )}
                      {u.error_message && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 truncate">
                          {u.error_message}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {projectNameById.get(u.project_id) || `Project #${u.project_id}`}
                    </td>
                    <td className="py-2.5 px-4">
                      {u.robots_allowed ? (
                        <span className="text-emerald-700 dark:text-emerald-400">Allowed</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Blocked
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {u.http_status ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {u.records_count.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4">
                      {u.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : u.status === 'failed' || u.status === 'blocked' ? (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {u.status}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteUrl(u.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        title="Remove URL"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
  );
}
