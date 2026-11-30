import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Loader2,
  Play,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api';
import type { ExtractField, ExtractedRecord, Project, ScrapeEngine } from '../types';

const WORKFLOW_STEPS = [
  'Validate URL & SSRF check',
  'Verify robots.txt directives',
  'Fetch public HTML response',
  'Parse DOM with BeautifulSoup / Scrapy',
  'Store structured SQLite records',
];

export function ExtractionPage({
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
  const [activeProjectId, setActiveProjectId] = useState<number>(selectedProjectId || 0);
  const [engine, setEngine] = useState<ScrapeEngine>('beautifulsoup');
  const [selectedFields, setSelectedFields] = useState<ExtractField[]>([
    'headings',
    'paragraphs',
    'links',
    'tables',
    'images',
    'metadata',
  ]);
  const [maxPages, setMaxPages] = useState(5);
  const [maxDepth, setMaxDepth] = useState(1);

  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(-1);
  const [lastResult, setLastResult] = useState<{
    jobId: number;
    status: string;
    urlsProcessed: number;
    urlsFailed: number;
    recordsCollected: number;
    durationMs: number;
    errors: string[];
  } | null>(null);

  // Quick Single-URL Inspector
  const [inspectUrl, setInspectUrl] = useState('https://example.com/');
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<{
    url: string;
    httpStatus: number;
    records: {
      recordType: ExtractedRecord['record_type'];
      data: Record<string, string | number | boolean | null>;
    }[];
  } | null>(null);

  useEffect(() => {
    api.getProjects().then((list) => {
      setProjects(list);
      const chosen =
        list.find((p) => p.id === (selectedProjectId || activeProjectId)) || list[0];
      if (chosen) {
        setActiveProjectId(chosen.id);
        setEngine(chosen.engine);
        setSelectedFields(chosen.selected_fields);
        setMaxPages(chosen.max_pages);
        setMaxDepth(chosen.max_depth);
      }
    });
  }, [selectedProjectId]);

  const handleProjectChange = (id: number) => {
    setActiveProjectId(id);
    onSelectProject(id);
    const proj = projects.find((p) => p.id === id);
    if (proj) {
      setEngine(proj.engine);
      setSelectedFields(proj.selected_fields);
      setMaxPages(proj.max_pages);
      setMaxDepth(proj.max_depth);
    }
  };

  const toggleField = (field: ExtractField) => {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const handleRunExtraction = async () => {
    if (!activeProjectId) {
      notify('error', 'Select or create a project first.');
      return;
    }
    if (selectedFields.length === 0) {
      notify('error', 'Select at least one data field.');
      return;
    }

    setRunning(true);
    setLastResult(null);
    setActiveStep(0);

    const stepTimer = setInterval(() => {
      setActiveStep((prev) => (prev < 4 ? prev + 1 : prev));
    }, 450);

    try {
      const res = await api.runScrape({
        projectId: activeProjectId,
        engine,
        selectedFields,
        maxPages,
        maxDepth,
      });
      clearInterval(stepTimer);
      setActiveStep(5);
      setLastResult(res);
      if (res.status === 'completed') {
        notify(
          'success',
          `Extraction complete: ${res.recordsCollected} records collected across ${res.urlsProcessed} URL(s).`
        );
      } else {
        notify('error', res.errors[0] || 'Scrape completed with errors.');
      }
    } catch (err) {
      clearInterval(stepTimer);
      setActiveStep(-1);
      notify('error', err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setRunning(false);
    }
  };

  const handleQuickInspect = async () => {
    if (!inspectUrl.trim()) return;
    try {
      setInspecting(true);
      const res = await api.previewSingleUrl({
        url: inspectUrl.trim(),
        selectedFields,
        respectRobots: true,
      });
      setInspectResult({
        url: res.url,
        httpStatus: res.httpStatus,
        records: res.records,
      });
      notify('success', `Fetched ${res.records.length} live elements from ${res.url}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Inspection failed');
    } finally {
      setInspecting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Data Extraction
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Execute BeautifulSoup HTML parsing or Scrapy crawling against validated public URLs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Project Extraction Runner */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Project Pipeline Runner
            </h2>
            {projects.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('new-project')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Create Project First
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Target Project
              </label>
              <select
                value={activeProjectId}
                onChange={(e) => handleProjectChange(Number(e.target.value))}
                disabled={projects.length === 0 || running}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {projects.length === 0 && <option value={0}>No projects available</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.url_count ?? 0} URLs)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Extraction Engine
              </label>
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value as ScrapeEngine)}
                disabled={running}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="beautifulsoup">BeautifulSoup4 (Target URL List)</option>
                <option value="scrapy">Scrapy (Recursive Same-Domain Crawl)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Max Pages
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                disabled={running}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Crawl Depth (Scrapy)
              </label>
              <input
                type="number"
                min={0}
                max={3}
                value={maxDepth}
                onChange={(e) => setMaxDepth(Number(e.target.value))}
                disabled={running || engine !== 'scrapy'}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Fields to Extract
            </div>
            <div className="flex flex-wrap gap-2">
              {(['headings', 'paragraphs', 'links', 'tables', 'images', 'metadata'] as ExtractField[]).map(
                (field) => {
                  const active = selectedFields.includes(field);
                  return (
                    <button
                      key={field}
                      type="button"
                      onClick={() => toggleField(field)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {field}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={running || projects.length === 0}
              onClick={handleRunExtraction}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
            >
              {running ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {running ? 'Scraping in Progress...' : 'Start Extraction Job'}
            </button>

            {lastResult && (
              <button
                type="button"
                onClick={() => onNavigate('preview')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open Data Preview
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Execution Progress Steps */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pipeline Execution Status
          </h2>
          <ol className="space-y-3">
            {WORKFLOW_STEPS.map((label, idx) => {
              const done = activeStep > idx;
              const current = running && activeStep === idx;
              return (
                <li key={label} className="flex items-center gap-3 text-xs">
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : current ? (
                    <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 text-[10px] font-mono flex items-center justify-center text-slate-500 shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <span
                    className={
                      done || current
                        ? 'font-medium text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          {lastResult && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Job ID</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  #{lastResult.jobId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">URLs Processed</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {lastResult.urlsProcessed} ({lastResult.urlsFailed} failed)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Records Collected</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {lastResult.recordsCollected.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Duration</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {(lastResult.durationMs / 1000).toFixed(2)}s
                </span>
              </div>
              {lastResult.errors.length > 0 && (
                <div className="pt-2 text-rose-600 dark:text-rose-400 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{lastResult.errors[0]}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Single-URL Quick Inspector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Instant URL Live Inspector (Dry Run)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Test HTML extraction on any public URL without persisting records to a project.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={inspectUrl}
            onChange={(e) => setInspectUrl(e.target.value)}
            placeholder="https://example.com/"
            className="flex-1 px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={inspecting}
            onClick={handleQuickInspect}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            {inspecting ? 'Fetching...' : 'Inspect Live Page'}
          </button>
        </div>

        {inspectResult && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-mono truncate text-slate-700 dark:text-slate-300">
                {inspectResult.url}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                HTTP {inspectResult.httpStatus} · {inspectResult.records.length} elements
              </span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {inspectResult.records.slice(0, 40).map((r, i) => (
                <div key={i} className="px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-start gap-2">
                  <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 w-24 shrink-0">
                    {r.recordType}
                  </span>
                  <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                    {JSON.stringify(r.data)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
