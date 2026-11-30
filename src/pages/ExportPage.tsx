import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileJson, FileText } from 'lucide-react';
import { api } from '../api';
import type { CustomDataset, ExportHistoryItem, Project } from '../types';

export function ExportPage({
  selectedProjectId,
  notify,
}: {
  selectedProjectId: number | null;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [datasets, setDatasets] = useState<CustomDataset[]>([]);
  const [exportsLog, setExportsLog] = useState<ExportHistoryItem[]>([]);

  const [sourceType, setSourceType] = useState<'project' | 'custom_dataset'>('project');
  const [projectId, setProjectId] = useState<number>(selectedProjectId || 0);
  const [customDatasetId, setCustomDatasetId] = useState<number>(0);
  const [recordType, setRecordType] = useState<string>('all');
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'json'>('csv');
  const [datasetName, setDatasetName] = useState('webscrape_dataset');
  const [exporting, setExporting] = useState(false);

  const loadAll = async () => {
    try {
      const [projs, dsList, hist] = await Promise.all([
        api.getProjects(),
        api.getDatasets(),
        api.getHistory(),
      ]);
      setProjects(projs);
      setDatasets(dsList);
      setExportsLog(hist.exports);

      if (projs.length > 0 && !projectId) {
        const chosen = projs.find((p) => p.id === selectedProjectId) || projs[0];
        setProjectId(chosen.id);
        setDatasetName(chosen.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
      }
      if (dsList.length > 0 && !customDatasetId) {
        setCustomDatasetId(dsList[0].id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load export sources');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleExport = async () => {
    try {
      setExporting(true);
      const filename = await api.downloadExport({
        sourceType,
        projectId: sourceType === 'project' ? projectId : undefined,
        customDatasetId: sourceType === 'custom_dataset' ? customDatasetId : undefined,
        recordType: sourceType === 'project' ? recordType : undefined,
        format,
        datasetName: datasetName.trim() || 'webscrape_dataset',
      });
      notify('success', `Downloaded ${filename}`);
      const hist = await api.getHistory();
      setExportsLog(hist.exports);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Export Dataset
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Download extracted project data or custom datasets in CSV, Excel (XLSX), or JSON format.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Export Builder */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setSourceType('project')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                sourceType === 'project'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              From Scraping Project
            </button>
            <button
              type="button"
              onClick={() => setSourceType('custom_dataset')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                sourceType === 'custom_dataset'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              From Saved Custom Dataset
            </button>
          </div>

          {sourceType === 'project' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Source Project
                </label>
                <select
                  value={projectId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setProjectId(id);
                    const p = projects.find((x) => x.id === id);
                    if (p) setDatasetName(p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {projects.length === 0 && <option value={0}>No projects available</option>}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.record_count ?? 0} records)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Record Type Filter
                </label>
                <select
                  value={recordType}
                  onChange={(e) => setRecordType(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Record Types</option>
                  <option value="heading">Headings</option>
                  <option value="paragraph">Paragraphs</option>
                  <option value="link">Links</option>
                  <option value="table_row">Table Rows</option>
                  <option value="image">Images</option>
                  <option value="metadata">Metadata</option>
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Saved Custom Dataset
              </label>
              <select
                value={customDatasetId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setCustomDatasetId(id);
                  const ds = datasets.find((x) => x.id === id);
                  if (ds) setDatasetName(ds.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {datasets.length === 0 && <option value={0}>No saved custom datasets yet</option>}
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.rows_count} rows)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Output Filename (without extension)
            </label>
            <input
              type="text"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Export Format
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'csv' as const, label: 'CSV (.csv)', sub: 'UTF-8 comma-separated', icon: FileText },
                {
                  id: 'xlsx' as const,
                  label: 'Excel (.xlsx)',
                  sub: 'Auto-fitted workbook',
                  icon: FileSpreadsheet,
                },
                { id: 'json' as const, label: 'JSON (.json)', sub: 'Structured array', icon: FileJson },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mb-2 ${
                        active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                      }`}
                    />
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={
              exporting ||
              (sourceType === 'project' && !projectId) ||
              (sourceType === 'custom_dataset' && !customDatasetId)
            }
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Generating File...' : `Download ${format.toUpperCase()} Dataset`}
          </button>
        </div>

        {/* Sample Public Dataset */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Sample Public Dataset
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Download a reference public book catalog dataset in CSV, Excel, or JSON to test
            downstream analytics tools.
          </p>
          <div className="space-y-2">
            {(['csv', 'xlsx', 'json'] as const).map((fmt) => (
              <a
                key={fmt}
                href={`/api/sample-dataset/${fmt}`}
                download={`sample_public_dataset.${fmt}`}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
              >
                <span>sample_public_dataset.{fmt}</span>
                <Download className="w-3.5 h-3.5 text-slate-400" />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Export History Log */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Dataset Downloads
          </h2>
        </div>
        {exportsLog.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No exports generated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Dataset Name</th>
                  <th className="py-2.5 px-4 font-medium">Format</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rows</th>
                  <th className="py-2.5 px-4 font-medium text-right">Size</th>
                  <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {exportsLog.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {item.dataset_name}
                    </td>
                    <td className="py-2.5 px-4 font-mono uppercase text-blue-600 dark:text-blue-400">
                      {item.format}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {item.row_count.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {(item.file_size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.created_at}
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
