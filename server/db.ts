import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  CustomDataset,
  ExportHistoryItem,
  ExtractField,
  ExtractedRecord,
  Project,
  ScrapeEngine,
  ScrapeJob,
  TargetUrl,
} from '../src/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'webscrape.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    base_url TEXT NOT NULL,
    engine TEXT NOT NULL DEFAULT 'beautifulsoup',
    max_depth INTEGER NOT NULL DEFAULT 1,
    max_pages INTEGER NOT NULL DEFAULT 5,
    rate_limit_ms INTEGER NOT NULL DEFAULT 750,
    respect_robots INTEGER NOT NULL DEFAULT 1,
    selected_fields TEXT NOT NULL DEFAULT '["headings","paragraphs","links","tables","images","metadata"]',
    status TEXT NOT NULL DEFAULT 'idle',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS target_urls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    label TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    http_status INTEGER,
    robots_allowed INTEGER NOT NULL DEFAULT 1,
    last_scraped_at TEXT,
    error_message TEXT,
    records_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS scrape_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    engine TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    urls_processed INTEGER NOT NULL DEFAULT 0,
    urls_failed INTEGER NOT NULL DEFAULT 0,
    records_collected INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT,
    duration_ms INTEGER,
    error_summary TEXT,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS extracted_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    job_id INTEGER NOT NULL,
    source_url TEXT NOT NULL,
    record_type TEXT NOT NULL,
    data_json TEXT NOT NULL,
    is_cleaned INTEGER NOT NULL DEFAULT 0,
    is_duplicate INTEGER NOT NULL DEFAULT 0,
    missing_fields_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (job_id) REFERENCES scrape_jobs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS custom_datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    source_project_ids TEXT NOT NULL,
    columns_config TEXT NOT NULL,
    filters_json TEXT NOT NULL DEFAULT '[]',
    sort_json TEXT,
    rows_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS export_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_name TEXT NOT NULL,
    project_id INTEGER,
    custom_dataset_id INTEGER,
    format TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_records_project ON extracted_records(project_id);
  CREATE INDEX IF NOT EXISTS idx_records_job ON extracted_records(job_id);
  CREATE INDEX IF NOT EXISTS idx_urls_project ON target_urls(project_id);
`);

const DEFAULT_SETTINGS: AppSettings = {
  user_name: 'Elena Vance',
  user_email: 'elena.vance@webscrape.io',
  organization: 'Data Systems Lab',
  role: 'Senior Data Engineer',
  avatar_url: '/src/assets/images/avatar_data_engineer_1794756261519.jpg',
  default_user_agent: 'WebScrapeBot/1.0 (+https://webscrape.local/ethical-crawler)',
  default_timeout_ms: 12000,
  default_rate_limit_ms: 750,
  respect_robots_default: true,
  db_backend: 'sqlite',
  postgres_dsn_template: 'postgresql+psycopg2://user:password@localhost:5432/webscrape_db',
  theme: 'light',
};

const insertSettingStmt = db.prepare(
  'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  insertSettingStmt.run(k, JSON.stringify(v));
}

export function getSettings(): AppSettings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as {
    key: string;
    value: string;
  }[];
  const merged = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const row of rows) {
    try {
      merged[row.key] = JSON.parse(row.value);
    } catch {
      merged[row.key] = row.value;
    }
  }
  return merged as unknown as AppSettings;
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const tx = db.transaction((entries: [string, unknown][]) => {
    for (const [k, v] of entries) {
      if (v !== undefined) {
        upsert.run(k, JSON.stringify(v));
      }
    }
  });
  tx(Object.entries(patch));
  return getSettings();
}

export function mapProjectRow(row: Record<string, unknown>): Project {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    base_url: String(row.base_url),
    engine: (row.engine as ScrapeEngine) || 'beautifulsoup',
    max_depth: Number(row.max_depth),
    max_pages: Number(row.max_pages),
    rate_limit_ms: Number(row.rate_limit_ms),
    respect_robots: Boolean(row.respect_robots),
    selected_fields: JSON.parse(String(row.selected_fields || '[]')) as ExtractField[],
    status: (row.status as Project['status']) || 'idle',
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    url_count: row.url_count !== undefined ? Number(row.url_count) : undefined,
    record_count: row.record_count !== undefined ? Number(row.record_count) : undefined,
    last_job_status: row.last_job_status !== undefined ? (row.last_job_status as string | null) : undefined,
  };
}

export function listProjects(): Project[] {
  const rows = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM target_urls tu WHERE tu.project_id = p.id) AS url_count,
        (SELECT COUNT(*) FROM extracted_records er WHERE er.project_id = p.id) AS record_count,
        (SELECT sj.status FROM scrape_jobs sj WHERE sj.project_id = p.id ORDER BY sj.id DESC LIMIT 1) AS last_job_status
       FROM projects p
       ORDER BY p.updated_at DESC, p.id DESC`
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapProjectRow);
}

export function getProjectById(id: number): Project | null {
  const row = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM target_urls tu WHERE tu.project_id = p.id) AS url_count,
        (SELECT COUNT(*) FROM extracted_records er WHERE er.project_id = p.id) AS record_count,
        (SELECT sj.status FROM scrape_jobs sj WHERE sj.project_id = p.id ORDER BY sj.id DESC LIMIT 1) AS last_job_status
       FROM projects p
       WHERE p.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapProjectRow(row) : null;
}

export function listTargetUrls(projectId?: number): TargetUrl[] {
  const query = projectId
    ? 'SELECT * FROM target_urls WHERE project_id = ? ORDER BY id DESC'
    : 'SELECT * FROM target_urls ORDER BY id DESC';
  const rows = (projectId ? db.prepare(query).all(projectId) : db.prepare(query).all()) as Record<
    string,
    unknown
  >[];
  return rows.map((r) => ({
    id: Number(r.id),
    project_id: Number(r.project_id),
    url: String(r.url),
    label: String(r.label ?? ''),
    status: r.status as TargetUrl['status'],
    http_status: r.http_status !== null ? Number(r.http_status) : null,
    robots_allowed: Boolean(r.robots_allowed),
    last_scraped_at: r.last_scraped_at ? String(r.last_scraped_at) : null,
    error_message: r.error_message ? String(r.error_message) : null,
    records_count: Number(r.records_count ?? 0),
    created_at: String(r.created_at),
  }));
}

export function listScrapeJobs(projectId?: number): ScrapeJob[] {
  const sql = projectId
    ? `SELECT sj.*, p.name AS project_name, p.base_url
       FROM scrape_jobs sj
       JOIN projects p ON p.id = sj.project_id
       WHERE sj.project_id = ?
       ORDER BY sj.id DESC`
    : `SELECT sj.*, p.name AS project_name, p.base_url
       FROM scrape_jobs sj
       JOIN projects p ON p.id = sj.project_id
       ORDER BY sj.id DESC`;
  const rows = (projectId ? db.prepare(sql).all(projectId) : db.prepare(sql).all()) as Record<
    string,
    unknown
  >[];
  return rows.map((r) => ({
    id: Number(r.id),
    project_id: Number(r.project_id),
    project_name: String(r.project_name),
    base_url: String(r.base_url),
    engine: r.engine as ScrapeEngine,
    status: r.status as ScrapeJob['status'],
    urls_processed: Number(r.urls_processed),
    urls_failed: Number(r.urls_failed),
    records_collected: Number(r.records_collected),
    started_at: String(r.started_at),
    completed_at: r.completed_at ? String(r.completed_at) : null,
    duration_ms: r.duration_ms !== null ? Number(r.duration_ms) : null,
    error_summary: r.error_summary ? String(r.error_summary) : null,
  }));
}

export function listExtractedRecords(options: {
  projectId?: number;
  recordType?: string;
  limit?: number;
  offset?: number;
}): { records: ExtractedRecord[]; total: number } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (options.projectId) {
    conditions.push('project_id = ?');
    params.push(options.projectId);
  }
  if (options.recordType && options.recordType !== 'all') {
    conditions.push('record_type = ?');
    params.push(options.recordType);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM extracted_records ${where}`)
    .get(...params) as { cnt: number };

  const limit = options.limit ?? 500;
  const offset = options.offset ?? 0;

  const rows = db
    .prepare(
      `SELECT * FROM extracted_records ${where} ORDER BY id DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Record<string, unknown>[];

  return {
    total: Number(totalRow.cnt),
    records: rows.map((r) => ({
      id: Number(r.id),
      project_id: Number(r.project_id),
      job_id: Number(r.job_id),
      source_url: String(r.source_url),
      record_type: r.record_type as ExtractedRecord['record_type'],
      data: JSON.parse(String(r.data_json)),
      is_cleaned: Boolean(r.is_cleaned),
      is_duplicate: Boolean(r.is_duplicate),
      missing_fields_count: Number(r.missing_fields_count ?? 0),
      created_at: String(r.created_at),
    })),
  };
}

export function listCustomDatasets(): CustomDataset[] {
  const rows = db
    .prepare('SELECT * FROM custom_datasets ORDER BY updated_at DESC, id DESC')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    description: String(r.description ?? ''),
    source_project_ids: JSON.parse(String(r.source_project_ids || '[]')),
    columns_config: JSON.parse(String(r.columns_config || '[]')),
    filters: JSON.parse(String(r.filters_json || '[]')),
    sort: r.sort_json ? JSON.parse(String(r.sort_json)) : null,
    rows_count: Number(r.rows_count ?? 0),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  }));
}

export function listExportHistory(): ExportHistoryItem[] {
  const rows = db
    .prepare('SELECT * FROM export_history ORDER BY id DESC LIMIT 100')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    dataset_name: String(r.dataset_name),
    project_id: r.project_id !== null ? Number(r.project_id) : null,
    custom_dataset_id: r.custom_dataset_id !== null ? Number(r.custom_dataset_id) : null,
    format: r.format as ExportHistoryItem['format'],
    row_count: Number(r.row_count),
    file_size_bytes: Number(r.file_size_bytes),
    created_at: String(r.created_at),
  }));
}
