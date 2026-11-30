import { useEffect, useMemo, useState } from 'react';
import { Search, Trash2, ArrowRight, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { ExtractedRecord, Project } from '../types';

export function DataPreviewPage({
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
  const [records, setRecords] = useState<ExtractedRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [recordType, setRecordType] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeRecord, setActiveRecord] = useState<ExtractedRecord | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [projs, recRes] = await Promise.all([
        api.getProjects(),
        api.getRecords({
          projectId: selectedProjectId || undefined,
          recordType,
          limit: 500,
        }),
      ]);
      setProjects(projs);
      setRecords(recRes.records);
      setTotal(recRes.total);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load extracted records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedProjectId, recordType]);

  const filteredRecords = useMemo(() => {
    if (!search.trim()) return records;
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        r.source_url.toLowerCase().includes(q) ||
        r.record_type.toLowerCase().includes(q) ||
        JSON.stringify(r.data).toLowerCase().includes(q)
    );
  }, [records, search]);

  const dynamicColumns = useMemo(() => {
    const keys = new Set<string>();
    for (const r of filteredRecords.slice(0, 100)) {
      for (const k of Object.keys(r.data)) {
        if (k !== 'source_url') keys.add(k);
      }
    }
    return Array.from(keys).slice(0, 6);
  }, [filteredRecords]);

  const handleDelete = async (id: number) => {
    try {
      await api.deleteRecord(id);
      setRecords((prev) => prev.filter((r) => r.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
      if (activeRecord?.id === id) setActiveRecord(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Data Preview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect raw and cleaned records extracted into structured fields.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('cleaning')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Clean Data
          </button>
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            Build Custom Dataset
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProjectId ?? ''}
            onChange={(e) => onSelectProject(e.target.value ? Number(e.target.value) : null)}
            aria-label="Filter by project"
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
            {['all', 'heading', 'paragraph', 'link', 'table_row', 'image', 'metadata'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setRecordType(t)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  recordType === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t === 'all' ? 'All Types' : t.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search extracted content..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Showing {filteredRecords.length} of {total.toLocaleString()} records
          </span>
          <span>Click any row to inspect full JSON payload</span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading extracted records...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No extracted records match your filter.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('extraction')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Run Data Extraction
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">ID</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Source URL</th>
                  {dynamicColumns.map((col) => (
                    <th key={col} className="py-2.5 px-4 font-medium">
                      {col}
                    </th>
                  ))}
                  <th className="py-2.5 px-4 font-medium">State</th>
                  <th className="py-2.5 px-4 font-medium text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRecords.slice(0, 200).map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => setActiveRecord(rec)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      #{rec.id}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {rec.record_type}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                      {rec.source_url}
                    </td>
                    {dynamicColumns.map((col) => {
                      const val = rec.data[col];
                      return (
                        <td
                          key={col}
                          className="py-2.5 px-4 text-slate-800 dark:text-slate-200 max-w-[200px] truncate"
                        >
                          {val === null || val === undefined || val === '' ? (
                            <span className="text-slate-400 italic">null</span>
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {rec.is_cleaned ? 'Cleaned' : 'Raw'}
                      {rec.missing_fields_count > 0 ? ` · ${rec.missing_fields_count} missing` : ''}
                    </td>
                    <td
                      className="py-2.5 px-4 text-right"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(rec.id);
                      }}
                    >
                      <button
                        type="button"
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        title="Delete record"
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

      {/* Record Detail Modal */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setActiveRecord(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Record #{activeRecord.id} · {activeRecord.record_type}
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-md">
                  {activeRecord.source_url}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
            <pre className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-96">
              {JSON.stringify(activeRecord.data, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
