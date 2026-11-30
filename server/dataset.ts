import { db, listExtractedRecords } from './db.js';
import type { ColumnConfig, CustomDataset, DatasetFilter, DatasetSort } from '../src/types.js';

export interface MaterializeDatasetInput {
  sourceProjectIds: number[];
  recordType?: string;
  columnsConfig?: ColumnConfig[];
  filters?: DatasetFilter[];
  sort?: DatasetSort | null;
  search?: string;
  limit?: number;
}

export interface MaterializedDatasetResult {
  availableColumns: string[];
  columns: ColumnConfig[];
  rows: Record<string, string | number | boolean | null>[];
  totalMatched: number;
}

export function materializeDataset(input: MaterializeDatasetInput): MaterializedDatasetResult {
  const allRows: {
    _project_id: number;
    _record_type: string;
    _source_url: string;
    [key: string]: string | number | boolean | null;
  }[] = [];

  const availableColSet = new Set<string>(['_project_id', '_record_type', '_source_url']);

  for (const projectId of input.sourceProjectIds) {
    const { records } = listExtractedRecords({
      projectId,
      recordType: input.recordType,
      limit: 25000,
      offset: 0,
    });
    for (const rec of records) {
      const flat: {
        _project_id: number;
        _record_type: string;
        _source_url: string;
        [key: string]: string | number | boolean | null;
      } = {
        _project_id: rec.project_id,
        _record_type: rec.record_type,
        _source_url: rec.source_url,
      };
      for (const [k, v] of Object.entries(rec.data)) {
        availableColSet.add(k);
        flat[k] = v;
      }
      allRows.push(flat);
    }
  }

  const availableColumns = Array.from(availableColSet);

  const columns: ColumnConfig[] =
    input.columnsConfig && input.columnsConfig.length > 0
      ? input.columnsConfig
      : availableColumns.map((col) => ({
          sourceKey: col,
          targetName: col,
          included: true,
        }));

  // Filtering
  let filtered = allRows;
  if (input.filters && input.filters.length > 0) {
    filtered = filtered.filter((row) => {
      return input.filters!.every((f) => {
        const raw = row[f.field];
        const str = raw === null || raw === undefined ? '' : String(raw);
        const valLower = str.toLowerCase();
        const targetLower = (f.value || '').toLowerCase();

        switch (f.operator) {
          case 'not_empty':
            return str.trim() !== '';
          case 'contains':
            return valLower.includes(targetLower);
          case 'equals':
            return valLower === targetLower;
          case 'starts_with':
            return valLower.startsWith(targetLower);
          case 'gt': {
            const a = Number(raw);
            const b = Number(f.value);
            return !Number.isNaN(a) && !Number.isNaN(b) && a > b;
          }
          case 'lt': {
            const a = Number(raw);
            const b = Number(f.value);
            return !Number.isNaN(a) && !Number.isNaN(b) && a < b;
          }
          default:
            return true;
        }
      });
    });
  }

  // Global search across all fields
  if (input.search && input.search.trim() !== '') {
    const q = input.search.trim().toLowerCase();
    filtered = filtered.filter((row) =>
      Object.values(row).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q))
    );
  }

  // Sorting
  if (input.sort && input.sort.field) {
    const { field, direction } = input.sort;
    const mult = direction === 'desc' ? -1 : 1;
    filtered = [...filtered].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      const an = Number(av);
      const bn = Number(bv);
      if (!Number.isNaN(an) && !Number.isNaN(bn)) {
        return (an - bn) * mult;
      }
      return String(av).localeCompare(String(bv)) * mult;
    });
  }

  const totalMatched = filtered.length;
  const activeCols = columns.filter((c) => c.included);
  const limited = input.limit ? filtered.slice(0, input.limit) : filtered;

  const projectedRows = limited.map((row) => {
    const out: Record<string, string | number | boolean | null> = {};
    for (const col of activeCols) {
      out[col.targetName || col.sourceKey] = row[col.sourceKey] ?? null;
    }
    return out;
  });

  return {
    availableColumns,
    columns,
    rows: projectedRows,
    totalMatched,
  };
}

export function saveCustomDataset(payload: {
  id?: number;
  name: string;
  description?: string;
  sourceProjectIds: number[];
  columnsConfig: ColumnConfig[];
  filters: DatasetFilter[];
  sort: DatasetSort | null;
}): CustomDataset {
  const materialized = materializeDataset({
    sourceProjectIds: payload.sourceProjectIds,
    columnsConfig: payload.columnsConfig,
    filters: payload.filters,
    sort: payload.sort,
  });

  if (payload.id) {
    db.prepare(
      `UPDATE custom_datasets
       SET name = ?, description = ?, source_project_ids = ?, columns_config = ?, filters_json = ?, sort_json = ?, rows_count = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      payload.name,
      payload.description || '',
      JSON.stringify(payload.sourceProjectIds),
      JSON.stringify(payload.columnsConfig),
      JSON.stringify(payload.filters),
      payload.sort ? JSON.stringify(payload.sort) : null,
      materialized.totalMatched,
      payload.id
    );
    const row = db.prepare('SELECT * FROM custom_datasets WHERE id = ?').get(payload.id) as Record<
      string,
      unknown
    >;
    return {
      id: Number(row.id),
      name: String(row.name),
      description: String(row.description ?? ''),
      source_project_ids: JSON.parse(String(row.source_project_ids)),
      columns_config: JSON.parse(String(row.columns_config)),
      filters: JSON.parse(String(row.filters_json)),
      sort: row.sort_json ? JSON.parse(String(row.sort_json)) : null,
      rows_count: Number(row.rows_count),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
  }

  const info = db
    .prepare(
      `INSERT INTO custom_datasets (name, description, source_project_ids, columns_config, filters_json, sort_json, rows_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      payload.name,
      payload.description || '',
      JSON.stringify(payload.sourceProjectIds),
      JSON.stringify(payload.columnsConfig),
      JSON.stringify(payload.filters),
      payload.sort ? JSON.stringify(payload.sort) : null,
      materialized.totalMatched
    );

  const row = db
    .prepare('SELECT * FROM custom_datasets WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    source_project_ids: JSON.parse(String(row.source_project_ids)),
    columns_config: JSON.parse(String(row.columns_config)),
    filters: JSON.parse(String(row.filters_json)),
    sort: row.sort_json ? JSON.parse(String(row.sort_json)) : null,
    rows_count: Number(row.rows_count),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}
