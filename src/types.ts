export type ExtractField =
  | 'headings'
  | 'paragraphs'
  | 'links'
  | 'tables'
  | 'images'
  | 'metadata';

export type ScrapeEngine = 'beautifulsoup' | 'scrapy';

export type ProjectStatus = 'idle' | 'running' | 'completed' | 'failed';

export interface Project {
  id: number;
  name: string;
  description: string;
  base_url: string;
  engine: ScrapeEngine;
  max_depth: number;
  max_pages: number;
  rate_limit_ms: number;
  respect_robots: boolean;
  selected_fields: ExtractField[];
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
  url_count?: number;
  record_count?: number;
  last_job_status?: string | null;
}

export interface TargetUrl {
  id: number;
  project_id: number;
  url: string;
  label: string;
  status: 'pending' | 'completed' | 'failed' | 'blocked';
  http_status: number | null;
  robots_allowed: boolean;
  last_scraped_at: string | null;
  error_message: string | null;
  records_count: number;
  created_at: string;
}

export interface ScrapeJob {
  id: number;
  project_id: number;
  project_name?: string;
  base_url?: string;
  engine: ScrapeEngine;
  status: 'running' | 'completed' | 'failed';
  urls_processed: number;
  urls_failed: number;
  records_collected: number;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  error_summary: string | null;
}

export interface ExtractedRecord {
  id: number;
  project_id: number;
  job_id: number;
  source_url: string;
  record_type: 'heading' | 'paragraph' | 'link' | 'table_row' | 'image' | 'metadata';
  data: Record<string, string | number | boolean | null>;
  is_cleaned: boolean;
  is_duplicate: boolean;
  missing_fields_count: number;
  created_at: string;
}

export interface ColumnConfig {
  sourceKey: string;
  targetName: string;
  included: boolean;
}

export interface DatasetFilter {
  field: string;
  operator: 'contains' | 'equals' | 'not_empty' | 'starts_with' | 'gt' | 'lt';
  value: string;
}

export interface DatasetSort {
  field: string;
  direction: 'asc' | 'desc';
}

export interface CustomDataset {
  id: number;
  name: string;
  description: string;
  source_project_ids: number[];
  columns_config: ColumnConfig[];
  filters: DatasetFilter[];
  sort: DatasetSort | null;
  rows_count: number;
  created_at: string;
  updated_at: string;
}

export interface ExportHistoryItem {
  id: number;
  dataset_name: string;
  project_id: number | null;
  custom_dataset_id: number | null;
  format: 'csv' | 'xlsx' | 'json';
  row_count: number;
  file_size_bytes: number;
  created_at: string;
}

export interface AppSettings {
  user_name: string;
  user_email: string;
  organization: string;
  role: string;
  avatar_url: string;
  default_user_agent: string;
  default_timeout_ms: number;
  default_rate_limit_ms: number;
  respect_robots_default: boolean;
  db_backend: 'sqlite' | 'postgresql_config';
  postgres_dsn_template: string;
  theme: 'light' | 'dark';
}

export interface QualityReport {
  totalRecords: number;
  cleanedRecords: number;
  duplicateRecords: number;
  recordsWithMissingValues: number;
  completenessScore: number;
  columnStats: {
    column: string;
    total: number;
    missing: number;
    missingPct: number;
    uniqueCount: number;
    sampleValues: string[];
  }[];
  recordTypeBreakdown: {
    type: string;
    count: number;
  }[];
}

export interface DashboardSummary {
  totalProjects: number;
  totalUrlsProcessed: number;
  totalRecordsCollected: number;
  successfulJobs: number;
  failedJobs: number;
  recentJobs: ScrapeJob[];
  recordsByProject: { projectName: string; count: number; urls: number }[];
  recordsByType: { type: string; count: number }[];
  dailyActivity: { date: string; records: number; jobs: number }[];
}
