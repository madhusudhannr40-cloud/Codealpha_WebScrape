import type {
  AppSettings,
  ColumnConfig,
  CustomDataset,
  DashboardSummary,
  DatasetFilter,
  DatasetSort,
  ExportHistoryItem,
  ExtractField,
  ExtractedRecord,
  Project,
  QualityReport,
  ScrapeEngine,
  ScrapeJob,
  TargetUrl,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<DashboardSummary>('/api/dashboard'),

  getProjects: () => request<Project[]>('/api/projects'),
  createProject: (payload: {
    name: string;
    description?: string;
    baseUrl: string;
    additionalUrls?: string[];
    engine: ScrapeEngine;
    maxDepth: number;
    maxPages: number;
    rateLimitMs: number;
    respectRobots: boolean;
    selectedFields: ExtractField[];
  }) =>
    request<Project>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: number) =>
    request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  validateUrl: (url: string, respectRobots = true) =>
    request<{
      valid: boolean;
      normalizedUrl?: string;
      hostname?: string;
      error?: string;
      robots?: {
        allowed: boolean;
        crawlDelayMs: number | null;
        robotsUrl: string;
        ruleMatched: string | null;
        fetchedOk: boolean;
      };
    }>('/api/validate-url', {
      method: 'POST',
      body: JSON.stringify({ url, respectRobots }),
    }),

  getUrls: (projectId?: number) =>
    request<TargetUrl[]>(projectId ? `/api/urls?projectId=${projectId}` : '/api/urls'),
  addUrl: (payload: { projectId: number; url: string; label?: string }) =>
    request<TargetUrl>('/api/urls', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteUrl: (id: number) =>
    request<{ deleted: boolean }>(`/api/urls/${id}`, { method: 'DELETE' }),

  runScrape: (payload: {
    projectId: number;
    overrideUrls?: string[];
    engine?: ScrapeEngine;
    selectedFields?: ExtractField[];
    maxPages?: number;
    maxDepth?: number;
  }) =>
    request<{
      jobId: number;
      status: string;
      urlsProcessed: number;
      urlsFailed: number;
      recordsCollected: number;
      durationMs: number;
      errors: string[];
    }>('/api/scrape/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewSingleUrl: (payload: {
    url: string;
    selectedFields: ExtractField[];
    respectRobots: boolean;
  }) =>
    request<{
      url: string;
      httpStatus: number;
      robotsAllowed: boolean;
      records: {
        recordType: ExtractedRecord['record_type'];
        data: Record<string, string | number | boolean | null>;
      }[];
      discoveredLinks: string[];
    }>('/api/scrape/preview-url', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRecords: (params: { projectId?: number; recordType?: string; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams();
    if (params.projectId) sp.set('projectId', String(params.projectId));
    if (params.recordType) sp.set('recordType', params.recordType);
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    return request<{ records: ExtractedRecord[]; total: number }>(`/api/records?${sp.toString()}`);
  },
  deleteRecord: (id: number) =>
    request<{ deleted: boolean }>(`/api/records/${id}`, { method: 'DELETE' }),

  getQuality: (projectId?: number, recordType?: string) => {
    const sp = new URLSearchParams();
    if (projectId) sp.set('projectId', String(projectId));
    if (recordType) sp.set('recordType', recordType);
    return request<QualityReport>(`/api/quality?${sp.toString()}`);
  },

  cleanRecords: (payload: {
    projectId: number;
    recordType?: string;
    trimWhitespace: boolean;
    stripHtmlTags: boolean;
    removeDuplicates: boolean;
    dedupeKeys?: string[];
    missingValueStrategy: 'keep' | 'drop_rows' | 'fill_default' | 'fill_mode';
    fillValue?: string;
    validateUrlsAndEmails: boolean;
    dropInvalidRecords: boolean;
    normalizeCase: 'none' | 'lower' | 'title';
  }) =>
    request<{
      beforeCount: number;
      afterCount: number;
      duplicatesRemoved: number;
      rowsDroppedForMissing: number;
      rowsDroppedInvalid: number;
      fieldsImputed: number;
      fieldsNormalized: number;
      qualityReport: QualityReport;
    }>('/api/clean', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDatasets: () => request<CustomDataset[]>('/api/datasets'),
  previewDataset: (payload: {
    sourceProjectIds: number[];
    recordType?: string;
    columnsConfig?: ColumnConfig[];
    filters?: DatasetFilter[];
    sort?: DatasetSort | null;
    search?: string;
    limit?: number;
  }) =>
    request<{
      availableColumns: string[];
      columns: ColumnConfig[];
      rows: Record<string, string | number | boolean | null>[];
      totalMatched: number;
    }>('/api/datasets/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveDataset: (payload: {
    id?: number;
    name: string;
    description?: string;
    sourceProjectIds: number[];
    columnsConfig: ColumnConfig[];
    filters: DatasetFilter[];
    sort: DatasetSort | null;
  }) =>
    request<CustomDataset>('/api/datasets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteDataset: (id: number) =>
    request<{ deleted: boolean }>(`/api/datasets/${id}`, { method: 'DELETE' }),

  getHistory: () =>
    request<{ jobs: ScrapeJob[]; exports: ExportHistoryItem[] }>('/api/history'),

  getAnalytics: () =>
    request<{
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
      jobs: ScrapeJob[];
    }>('/api/analytics'),

  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  downloadExport: async (payload: {
    sourceType: 'project' | 'custom_dataset';
    projectId?: number;
    customDatasetId?: number;
    recordType?: string;
    format: 'csv' | 'xlsx' | 'json';
    datasetName: string;
  }) => {
    const res = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({ error: 'Export failed' }));
      throw new Error(errJson.error || 'Export failed');
    }
    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `${payload.datasetName}.${payload.format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return filename;
  },
};
