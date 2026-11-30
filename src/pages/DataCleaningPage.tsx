import { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles, ArrowRight } from 'lucide-react';
import { api } from '../api';
import type { Project, QualityReport } from '../types';

export function DataCleaningPage({
  selectedProjectId,
  onSelectProject,
  onNavigate,
  notify,
}: {
  selectedProjectId: number | null;
  onSelectProject: (id: number) => void;
  onNavigate: (page: string) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<number>(selectedProjectId || 0);
  const [recordType, setRecordType] = useState<string>('all');
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [loading, setLoading] = useState(true);

  // Cleaning controls
  const [trimWhitespace, setTrimWhitespace] = useState(true);
  const [stripHtmlTags, setStripHtmlTags] = useState(true);
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
  const [missingStrategy, setMissingStrategy] = useState<
    'keep' | 'drop_rows' | 'fill_default' | 'fill_mode'
  >('fill_default');
  const [fillValue, setFillValue] = useState('N/A');
  const [validateUrlsAndEmails, setValidateUrlsAndEmails] = useState(true);
  const [dropInvalidRecords, setDropInvalidRecords] = useState(false);
  const [normalizeCase, setNormalizeCase] = useState<'none' | 'lower' | 'title'>('none');

  const [cleaning, setCleaning] = useState(false);
  const [lastSummary, setLastSummary] = useState<{
    beforeCount: number;
    afterCount: number;
    duplicatesRemoved: number;
    rowsDroppedForMissing: number;
    rowsDroppedInvalid: number;
    fieldsImputed: number;
    fieldsNormalized: number;
  } | null>(null);

  useEffect(() => {
    api.getProjects().then((projs) => {
      setProjects(projs);
      const chosen = projs.find((p) => p.id === (selectedProjectId || projectId)) || projs[0];
      if (chosen) {
        setProjectId(chosen.id);
      } else {
        setLoading(false);
      }
    });
  }, [selectedProjectId]);

  const loadQuality = async (pid: number, typeFilter: string) => {
    if (!pid) return;
    try {
      setLoading(true);
      const report = await api.getQuality(pid, typeFilter);
      setQuality(report);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to inspect data quality');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      loadQuality(projectId, recordType);
    }
  }, [projectId, recordType]);

  const handleRunCleaning = async () => {
    if (!projectId) return;
    try {
      setCleaning(true);
      const res = await api.cleanRecords({
        projectId,
        recordType,
        trimWhitespace,
        stripHtmlTags,
        removeDuplicates,
        missingValueStrategy: missingStrategy,
        fillValue,
        validateUrlsAndEmails,
        dropInvalidRecords,
        normalizeCase,
      });
      setLastSummary({
        beforeCount: res.beforeCount,
        afterCount: res.afterCount,
        duplicatesRemoved: res.duplicatesRemoved,
        rowsDroppedForMissing: res.rowsDroppedForMissing,
        rowsDroppedInvalid: res.rowsDroppedInvalid,
        fieldsImputed: res.fieldsImputed,
        fieldsNormalized: res.fieldsNormalized,
      });
      setQuality(res.qualityReport);
      notify(
        'success',
        `Cleaning applied: ${res.duplicatesRemoved} duplicates removed, ${res.fieldsImputed} missing fields imputed.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cleaning failed');
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Data Cleaning
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Deduplicate records, impute or drop missing values, normalize text, and validate URLs.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={projectId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setProjectId(id);
              onSelectProject(id);
            }}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {projects.length === 0 && <option value={0}>No projects</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={recordType}
            onChange={(e) => setRecordType(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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

      {/* Quality Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Records</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {(quality?.totalRecords ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Completeness Score</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {quality?.completenessScore ?? 100}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate Records</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {(quality?.duplicateRecords ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rows With Missing Fields</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {(quality?.recordsWithMissingValues ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cleaning Pipeline Controls */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Cleaning Operations
          </h2>

          <div className="space-y-3 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={trimWhitespace}
                onChange={(e) => setTrimWhitespace(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <span>Trim whitespace &amp; collapse extra line breaks</span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={stripHtmlTags}
                onChange={(e) => setStripHtmlTags(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <span>Strip stray inline HTML markup tags</span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={removeDuplicates}
                onChange={(e) => setRemoveDuplicates(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <span>Remove duplicate records (exact payload match)</span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={validateUrlsAndEmails}
                onChange={(e) => setValidateUrlsAndEmails(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <span>Validate URLs &amp; email syntax</span>
            </label>

            {validateUrlsAndEmails && (
              <label className="flex items-start gap-2.5 pl-6 cursor-pointer text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={dropInvalidRecords}
                  onChange={(e) => setDropInvalidRecords(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span>Drop entire row if invalid (otherwise nullify field)</span>
              </label>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Missing Value Strategy
            </label>
            <select
              value={missingStrategy}
              onChange={(e) =>
                setMissingStrategy(
                  e.target.value as 'keep' | 'drop_rows' | 'fill_default' | 'fill_mode'
                )
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="keep">Keep missing values as null</option>
              <option value="fill_default">Fill missing fields with default value</option>
              <option value="fill_mode">Impute missing fields using column mode</option>
              <option value="drop_rows">Drop rows containing missing values</option>
            </select>

            {(missingStrategy === 'fill_default' || missingStrategy === 'fill_mode') && (
              <input
                type="text"
                value={fillValue}
                onChange={(e) => setFillValue(e.target.value)}
                placeholder="Fallback value (e.g. N/A)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Text Case Normalization
            </label>
            <select
              value={normalizeCase}
              onChange={(e) => setNormalizeCase(e.target.value as 'none' | 'lower' | 'title')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="none">Preserve original casing</option>
              <option value="title">Title Case (non-URL fields)</option>
              <option value="lower">lowercase (non-URL fields)</option>
            </select>
          </div>

          <button
            type="button"
            disabled={cleaning || !projectId || (quality?.totalRecords ?? 0) === 0}
            onClick={handleRunCleaning}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {cleaning ? 'Cleaning Dataset...' : 'Apply Cleaning Pipeline'}
          </button>

          {lastSummary && (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Cleaning Run Summary
              </div>
              <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                Rows: {lastSummary.beforeCount} → {lastSummary.afterCount}
              </div>
              <div className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                Duplicates removed: {lastSummary.duplicatesRemoved} · Imputed: {lastSummary.fieldsImputed} · Normalized: {lastSummary.fieldsNormalized}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('generator')}
                className="inline-flex items-center gap-1 pt-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                Proceed to Dataset Generator
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Column Completeness Table */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Column Missing-Value &amp; Cardinality Audit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Field-level completeness computed directly from extracted records
            </p>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Analyzing column quality...</div>
          ) : !quality || quality.columnStats.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No extracted records available for this project yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Column</th>
                    <th className="py-2.5 px-4 font-medium text-right">Unique</th>
                    <th className="py-2.5 px-4 font-medium text-right">Missing</th>
                    <th className="py-2.5 px-4 font-medium text-right">Missing %</th>
                    <th className="py-2.5 px-4 font-medium">Sample Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {quality.columnStats.map((col) => (
                    <tr key={col.column} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {col.column}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {col.uniqueCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {col.missing.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        <span
                          className={
                            col.missingPct > 20
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : col.missingPct > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {col.missingPct}%
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-[260px] truncate">
                        {col.sampleValues.length > 0 ? col.sampleValues.join(' · ') : '—'}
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
