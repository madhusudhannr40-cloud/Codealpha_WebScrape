import { useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, AlertTriangle, Play, FolderPlus } from 'lucide-react';
import { api } from '../api';
import type { ExtractField, ScrapeEngine } from '../types';

const FIELD_OPTIONS: { id: ExtractField; label: string; desc: string }[] = [
  { id: 'headings', label: 'Headings (H1–H6)', desc: 'Page hierarchy and section titles' },
  { id: 'paragraphs', label: 'Paragraphs', desc: 'Main prose blocks with word counts' },
  { id: 'links', label: 'Hyperlinks', desc: 'Anchor text, resolved URL, internal/external' },
  { id: 'tables', label: 'HTML Tables', desc: 'Structured tabular rows and headers' },
  { id: 'images', label: 'Images', desc: 'Resolved image URLs, alt text, dimensions' },
  { id: 'metadata', label: 'Page Metadata', desc: 'Title, meta description, OpenGraph & canonical' },
];

export function NewProjectPage({
  onCreated,
  notify,
}: {
  onCreated: (projectId: number, autoRun: boolean) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [additionalUrlsText, setAdditionalUrlsText] = useState('');
  const [engine, setEngine] = useState<ScrapeEngine>('beautifulsoup');
  const [maxDepth, setMaxDepth] = useState(1);
  const [maxPages, setMaxPages] = useState(5);
  const [rateLimitMs, setRateLimitMs] = useState(750);
  const [respectRobots, setRespectRobots] = useState(true);
  const [selectedFields, setSelectedFields] = useState<ExtractField[]>([
    'headings',
    'paragraphs',
    'links',
    'tables',
    'images',
    'metadata',
  ]);

  const [checkingUrl, setCheckingUrl] = useState(false);
  const [urlCheckResult, setUrlCheckResult] = useState<{
    valid: boolean;
    message: string;
    robotsAllowed?: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleField = (field: ExtractField) => {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const handleValidateUrl = async () => {
    if (!baseUrl.trim()) {
      setUrlCheckResult({ valid: false, message: 'Enter a URL starting with http:// or https://.' });
      return;
    }
    try {
      setCheckingUrl(true);
      const res = await api.validateUrl(baseUrl.trim(), respectRobots);
      if (!res.valid) {
        setUrlCheckResult({ valid: false, message: res.error || 'URL rejected.' });
      } else {
        const robotsOk = res.robots?.allowed ?? true;
        setUrlCheckResult({
          valid: true,
          robotsAllowed: robotsOk,
          message: robotsOk
            ? `Public DNS verified (${res.hostname}). robots.txt permits scraping.`
            : `Public DNS verified, but robots.txt disallows this path (${res.robots?.ruleMatched}).`,
        });
      }
    } catch (err) {
      setUrlCheckResult({
        valid: false,
        message: err instanceof Error ? err.message : 'Validation failed',
      });
    } finally {
      setCheckingUrl(false);
    }
  };

  const submitProject = async (autoRun: boolean) => {
    if (!name.trim()) {
      notify('error', 'Please enter a project name.');
      return;
    }
    if (!baseUrl.trim()) {
      notify('error', 'Please enter a valid public base URL.');
      return;
    }
    if (selectedFields.length === 0) {
      notify('error', 'Select at least one data field to extract.');
      return;
    }

    const additionalUrls = additionalUrlsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      setSubmitting(true);
      const project = await api.createProject({
        name: name.trim(),
        description: description.trim(),
        baseUrl: baseUrl.trim(),
        additionalUrls,
        engine,
        maxDepth,
        maxPages,
        rateLimitMs,
        respectRobots,
        selectedFields,
      });

      if (autoRun) {
        const scrapeRes = await api.runScrape({ projectId: project.id });
        notify(
          'success',
          `Project "${project.name}" created and extracted ${scrapeRes.recordsCollected} records.`
        );
        onCreated(project.id, true);
      } else {
        notify('success', `Project "${project.name}" saved.`);
        onCreated(project.id, false);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitProject(false);
  };

  const applyPreset = (presetName: string, url: string, desc: string) => {
    setName(presetName);
    setBaseUrl(url);
    setDescription(desc);
    setUrlCheckResult(null);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          New Scraping Project
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure target URLs, ethical rate limits, crawler engine, and structured HTML fields.
        </p>
      </div>

      {/* Quick Presets */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
          Permitted Public Sandbox Presets
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              applyPreset(
                'Quotes Sandbox Extraction',
                'https://quotes.toscrape.com/',
                'Public scraping sandbox for literary quotes and pagination links'
              )
            }
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            Quotes to Scrape
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset(
                'Books Catalog Extraction',
                'https://books.toscrape.com/',
                'Public bookstore catalog sandbox for structured product scraping'
              )
            }
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            Books to Scrape
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset(
                'Wikipedia GDP Tables',
                'https://en.wikipedia.org/wiki/List_of_countries_by_GDP_(nominal)',
                'Structured HTML tables and economic metadata extraction'
              )
            }
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            Wikipedia Country Tables
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800"
      >
        {/* Project Details */}
        <div className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            01. Project Identity &amp; Target URL
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Project Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Global Book Pricing Index"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Purpose and dataset scope"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Primary Public Website URL *
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                required
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setUrlCheckResult(null);
                }}
                placeholder="https://example.com/"
                className="flex-1 px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleValidateUrl}
                disabled={checkingUrl}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                {checkingUrl ? 'Checking...' : 'Validate URL & robots.txt'}
              </button>
            </div>
            {urlCheckResult && (
              <div
                className={`mt-2 flex items-start gap-2 text-xs ${
                  urlCheckResult.valid && urlCheckResult.robotsAllowed !== false
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {urlCheckResult.valid && urlCheckResult.robotsAllowed !== false ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{urlCheckResult.message}</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Additional Target Page URLs (one per line, optional)
            </label>
            <textarea
              rows={3}
              value={additionalUrlsText}
              onChange={(e) => setAdditionalUrlsText(e.target.value)}
              placeholder={'https://example.com/page-1\nhttps://example.com/page-2'}
              className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Engine & Compliance */}
        <div className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            02. Extraction Engine &amp; Rate Policy
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setEngine('beautifulsoup')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                engine === 'beautifulsoup'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                BeautifulSoup4 HTML Parser
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Targeted DOM extraction on explicit URL lists with deterministic HTML parsing.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEngine('scrapy')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                engine === 'scrapy'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Scrapy Recursive Crawler
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Follows same-domain links automatically up to configured crawl depth and page cap.
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Max Crawl Depth
              </label>
              <input
                type="number"
                min={0}
                max={3}
                value={maxDepth}
                onChange={(e) => setMaxDepth(Number(e.target.value))}
                disabled={engine !== 'scrapy'}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Max Pages Per Run
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Polite Delay (ms)
              </label>
              <input
                type="number"
                min={200}
                max={10000}
                step={50}
                value={rateLimitMs}
                onChange={(e) => setRateLimitMs(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={respectRobots}
              onChange={(e) => setRespectRobots(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
            />
            Enforce <code className="font-mono">robots.txt</code> rules and SSRF IP filtering before every request
          </label>
        </div>

        {/* Fields Selection */}
        <div className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            03. Target Data Fields
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FIELD_OPTIONS.map((f) => {
              const active = selectedFields.includes(f.id);
              return (
                <label
                  key={f.id}
                  className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleField(f.id)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {f.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{f.desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 py-4 flex flex-wrap items-center justify-end gap-3 bg-slate-50/70 dark:bg-slate-800/30 rounded-b-xl">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Save Project
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitProject(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {submitting ? 'Running...' : 'Save & Run Extraction'}
          </button>
        </div>
      </form>
    </div>
  );
}
