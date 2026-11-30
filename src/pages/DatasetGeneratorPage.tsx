import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  ColumnConfig,
  CustomDataset,
  DatasetFilter,
  DatasetSort,
  Project,
} from '../types';

export function DatasetGeneratorPage({
  selectedProjectId,
  onNavigate,
  notify,
}: {
  selectedProjectId: number | null;
  onNavigate: (page: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [savedDatasets, setSavedDatasets] = useState<CustomDataset[]>([]);
  const [sourceProjectIds, setSourceProjectIds] = useState<number[]>([]);
  const [recordType, setRecordType] = useState<string>('all');
  const [columns, setColumns] = useState<ColumnConfig[]>([]);
  const [filters, setFilters] = useState<DatasetFilter[]>([]);
  const [sort, setSort] = useState<DatasetSort | null>(null);
  const [search, setSearch] = useState('');

  const [datasetName, setDatasetName] = useState('');
  const [datasetDesc, setDatasetDesc] = useState('');
  const [editingId, setEditingId] = useState<number | undefined>(undefined);

  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadInit = async () => {
    try {
      const [projs, datasets] = await Promise.all([api.getProjects(), api.getDatasets()]);
      setProjects(projs);
      setSavedDatasets(datasets);
      if (sourceProjectIds.length === 0 && projs.length > 0) {
        const initialId = selectedProjectId && projs.some((p) => p.id === selectedProjectId)
          ? selectedProjectId
          : projs[0].id;
        setSourceProjectIds([initialId]);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to initialize generator');
    }
  };

  useEffect(() => {
    loadInit();
  }, []);

  const refreshPreview = async (
    projIds = sourceProjectIds,
    cols = columns,
    activeFilters = filters,
    activeSort = sort,
    activeSearch = search,
    typeFilter = recordType
  ) => {
    if (projIds.length === 0) {
      setPreviewRows([]);
      setTotalMatched(0);
      return;
    }
    try {
      setLoadingPreview(true);
      const res = await api.previewDataset({
        sourceProjectIds: projIds,
        recordType: typeFilter,
        columnsConfig: cols.length > 0 ? cols : undefined,
        filters: activeFilters,
        sort: activeSort,
        search: activeSearch,
        limit: 100,
      });

      // Merge any newly discovered columns while preserving user selections/renames
      const existingMap = new Map(cols.map((c) => [c.sourceKey, c]));
      const mergedCols: ColumnConfig[] = res.availableColumns.map((key) => {
        const prev = existingMap.get(key);
        return (
          prev || {
            sourceKey: key,
            targetName: key,
            included: !key.startsWith('_project'),
          }
        );
      });

      if (cols.length === 0 || res.availableColumns.some((k) => !existingMap.has(k))) {
        setColumns(mergedCols);
      }

      setPreviewRows(res.rows);
      setTotalMatched(res.totalMatched);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Preview generation failed');
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    if (sourceProjectIds.length > 0) {
      refreshPreview(sourceProjectIds, [], filters, sort, search, recordType);
    }
  }, [sourceProjectIds, recordType]);

  const toggleSourceProject = (id: number) => {
    setSourceProjectIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const toggleColumn = (sourceKey: string) => {
    const next = columns.map((c) =>
      c.sourceKey === sourceKey ? { ...c, included: !c.included } : c
    );
    setColumns(next);
    refreshPreview(sourceProjectIds, next, filters, sort, search, recordType);
  };

  const renameColumn = (sourceKey: string, targetName: string) => {
    const next = columns.map((c) =>
      c.sourceKey === sourceKey ? { ...c, targetName } : c
    );
    setColumns(next);
  };

  const addFilter = () => {
    const defaultField = columns[0]?.sourceKey || '_source_url';
    setFilters((prev) => [...prev, { field: defaultField, operator: 'contains', value: '' }]);
  };

  const updateFilter = (idx: number, patch: Partial<DatasetFilter>) => {
    setFilters((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const removeFilter = (idx: number) => {
    const next = filters.filter((_, i) => i !== idx);
    setFilters(next);
    refreshPreview(sourceProjectIds, columns, next, sort, search, recordType);
  };

  const handleSaveDataset = async () => {
    if (!datasetName.trim()) {
      notify('error', 'Enter a name for your custom dataset.');
      return;
    }
    if (sourceProjectIds.length === 0) {
      notify('error', 'Select at least one source project.');
      return;
    }
    try {
      setSaving(true);
      await api.saveDataset({
        id: editingId,
        name: datasetName.trim(),
        description: datasetDesc.trim(),
        sourceProjectIds,
        columnsConfig: columns,
        filters,
        sort,
      });
      notify('success', `Custom dataset "${datasetName.trim()}" saved.`);
      setEditingId(undefined);
      const list = await api.getDatasets();
      setSavedDatasets(list);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save dataset');
    } finally {
      setSaving(false);
    }
  };

  const loadSavedDataset = (ds: CustomDataset) => {
    setEditingId(ds.id);
    setDatasetName(ds.name);
    setDatasetDesc(ds.description);
    setSourceProjectIds(ds.source_project_ids);
    setColumns(ds.columns_config);
    setFilters(ds.filters);
    setSort(ds.sort);
    refreshPreview(ds.source_project_ids, ds.columns_config, ds.filters, ds.sort, search, 'all');
  };

  const handleDeleteSaved = async (id: number) => {
    try {
      await api.deleteDataset(id);
      setSavedDatasets((prev) => prev.filter((d) => d.id !== id));
      notify('success', 'Saved dataset deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const activeOutputCols = columns.filter((c) => c.included);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Custom Dataset Generator
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Merge multiple projects, select and rename output columns, filter rows, sort, and save reusable datasets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('export')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          Export Datasets
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Saved Custom Datasets */}
      {savedDatasets.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Saved Custom Datasets
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedDatasets.map((ds) => (
              <div
                key={ds.id}
                className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <button
                  type="button"
                  onClick={() => loadSavedDataset(ds)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {ds.name}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {ds.rows_count.toLocaleString()} rows · {ds.columns_config.filter((c) => c.included).length} cols
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSaved(ds.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600"
                  title="Delete dataset"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Config Column */}
        <div className="space-y-6">
          {/* Source Projects (Merge Support) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Source Projects (Merge)
            </h2>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500">No projects found.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {projects.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-xs cursor-pointer text-slate-700 dark:text-slate-300"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        checked={sourceProjectIds.includes(p.id)}
                        onChange={() => toggleSourceProject(p.id)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {p.record_count ?? 0}
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Record Type Filter
              </label>
              <select
                value={recordType}
                onChange={(e) => setRecordType(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Extracted Types</option>
                <option value="heading">Headings</option>
                <option value="paragraph">Paragraphs</option>
                <option value="link">Links</option>
                <option value="table_row">Table Rows</option>
                <option value="image">Images</option>
                <option value="metadata">Metadata</option>
              </select>
            </div>
          </div>

          {/* Column Selection & Renaming */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Select &amp; Rename Columns
            </h2>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {columns.map((col) => (
                <div key={col.sourceKey} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={col.included}
                    onChange={() => toggleColumn(col.sourceKey)}
                    className="rounded border-slate-300 text-blue-600 shrink-0"
                  />
                  <span
                    className="font-mono text-[11px] text-slate-500 dark:text-slate-400 w-28 truncate shrink-0"
                    title={col.sourceKey}
                  >
                    {col.sourceKey}
                  </span>
                  <input
                    type="text"
                    value={col.targetName}
                    onChange={(e) => renameColumn(col.sourceKey, e.target.value)}
                    disabled={!col.included}
                    className="flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-40"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Save Configuration */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              3. Save Reusable Dataset
            </h2>
            <input
              type="text"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              placeholder="Dataset name (e.g. Clean Product Links)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={datasetDesc}
              onChange={(e) => setDatasetDesc(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDataset}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : editingId ? 'Update Custom Dataset' : 'Save Custom Dataset'}
            </button>
          </div>
        </div>

        {/* Right Filter, Sort & Live Table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Filters, Sorting &amp; Live Search
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addFilter}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Filter
                </button>
                <button
                  type="button"
                  onClick={() =>
                    refreshPreview(sourceProjectIds, columns, filters, sort, search, recordType)
                  }
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
                >
                  Apply Rules
                </button>
              </div>
            </div>

            {/* Filter Rules */}
            {filters.length > 0 && (
              <div className="space-y-2">
                {filters.map((f, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <select
                      value={f.field}
                      onChange={(e) => updateFilter(idx, { field: e.target.value })}
                      className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {columns.map((c) => (
                        <option key={c.sourceKey} value={c.sourceKey}>
                          {c.sourceKey}
                        </option>
                      ))}
                    </select>
                    <select
                      value={f.operator}
                      onChange={(e) =>
                        updateFilter(idx, { operator: e.target.value as DatasetFilter['operator'] })
                      }
                      className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="contains">contains</option>
                      <option value="equals">equals</option>
                      <option value="starts_with">starts with</option>
                      <option value="not_empty">is not empty</option>
                      <option value="gt">greater than</option>
                      <option value="lt">less than</option>
                    </select>
                    {f.operator !== 'not_empty' && (
                      <input
                        type="text"
                        value={f.value}
                        onChange={(e) => updateFilter(idx, { value: e.target.value })}
                        placeholder="Value..."
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeFilter(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Sort & Search */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative sm:col-span-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search records..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={sort?.field || ''}
                onChange={(e) =>
                  setSort(
                    e.target.value
                      ? { field: e.target.value, direction: sort?.direction || 'asc' }
                      : null
                  )
                }
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">No sorting</option>
                {columns.map((c) => (
                  <option key={c.sourceKey} value={c.sourceKey}>
                    Sort by: {c.sourceKey}
                  </option>
                ))}
              </select>
              <select
                value={sort?.direction || 'asc'}
                disabled={!sort}
                onChange={(e) =>
                  sort && setSort({ ...sort, direction: e.target.value as 'asc' | 'desc' })
                }
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                <option value="asc">Ascending (A–Z / 0–9)</option>
                <option value="desc">Descending (Z–A / 9–0)</option>
              </select>
            </div>
          </div>

          {/* Generated Table Preview */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                Matched {totalMatched.toLocaleString()} row{totalMatched === 1 ? '' : 's'} ·{' '}
                {activeOutputCols.length} output column{activeOutputCols.length === 1 ? '' : 's'}
              </span>
              <span>Preview limited to 100 rows</span>
            </div>

            {loadingPreview ? (
              <div className="p-10 text-center text-sm text-slate-500">Building dataset...</div>
            ) : previewRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No rows matched your dataset criteria.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {activeOutputCols.map((c) => (
                        <th key={c.sourceKey} className="py-2.5 px-4 font-mono font-medium whitespace-nowrap">
                          {c.targetName || c.sourceKey}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {previewRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {activeOutputCols.map((c) => {
                          const key = c.targetName || c.sourceKey;
                          const val = row[key];
                          return (
                            <td
                              key={c.sourceKey}
                              className="py-2.5 px-4 text-slate-800 dark:text-slate-200 max-w-[220px] truncate"
                            >
                              {val === null || val === undefined || val === '' ? (
                                <span className="text-slate-400 italic">null</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
