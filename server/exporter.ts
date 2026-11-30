import * as XLSX from 'xlsx';
import { db } from './db.js';

export type ExportFormat = 'csv' | 'xlsx' | 'json';

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateExportBuffer(
  rows: Record<string, unknown>[],
  format: ExportFormat,
  sheetName = 'WebScrape_Dataset'
): { buffer: Buffer; mimeType: string; extension: string } {
  if (format === 'json') {
    const jsonString = JSON.stringify(rows, null, 2);
    return {
      buffer: Buffer.from(jsonString, 'utf-8'),
      mimeType: 'application/json; charset=utf-8',
      extension: 'json',
    };
  }

  // Collect ordered union of keys
  const colSet = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) {
      colSet.add(k);
    }
  }
  const columns = Array.from(colSet);

  if (format === 'csv') {
    const lines: string[] = [];
    if (columns.length > 0) {
      lines.push(columns.map(escapeCsvCell).join(','));
      for (const row of rows) {
        lines.push(columns.map((col) => escapeCsvCell(row[col])).join(','));
      }
    }
    const csvContent = '\uFEFF' + lines.join('\r\n');
    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      mimeType: 'text/csv; charset=utf-8',
      extension: 'csv',
    };
  }

  // Excel XLSX
  const worksheet = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ message: 'No rows' }]);
  if (columns.length > 0) {
    worksheet['!cols'] = columns.map((col) => {
      const maxLen = Math.min(
        60,
        Math.max(
          col.length + 2,
          ...rows.slice(0, 200).map((r) => String(r[col] ?? '').length + 2)
        )
      );
      return { wch: maxLen };
    });
  }
  const workbook = XLSX.utils.book_new();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Dataset';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  return {
    buffer,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
  };
}

export function recordExportHistory(params: {
  datasetName: string;
  projectId: number | null;
  customDatasetId: number | null;
  format: ExportFormat;
  rowCount: number;
  fileSizeBytes: number;
}) {
  db.prepare(
    `INSERT INTO export_history (dataset_name, project_id, custom_dataset_id, format, row_count, file_size_bytes)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    params.datasetName,
    params.projectId,
    params.customDatasetId,
    params.format,
    params.rowCount,
    params.fileSizeBytes
  );
}
