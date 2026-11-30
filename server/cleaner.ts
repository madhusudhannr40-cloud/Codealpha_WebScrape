import { db, listExtractedRecords } from './db.js';
import type { ExtractedRecord, QualityReport } from '../src/types.js';

export interface CleanOptions {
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
}

export interface CleanResult {
  beforeCount: number;
  afterCount: number;
  duplicatesRemoved: number;
  rowsDroppedForMissing: number;
  rowsDroppedInvalid: number;
  fieldsImputed: number;
  fieldsNormalized: number;
  qualityReport: QualityReport;
}

function isMissing(val: unknown): boolean {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
}

function isValidHttpUrl(val: string): boolean {
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

function toTitleCase(input: string): string {
  return input.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

export function analyzeDataQuality(records: ExtractedRecord[]): QualityReport {
  const totalRecords = records.length;
  if (totalRecords === 0) {
    return {
      totalRecords: 0,
      cleanedRecords: 0,
      duplicateRecords: 0,
      recordsWithMissingValues: 0,
      completenessScore: 100,
      columnStats: [],
      recordTypeBreakdown: [],
    };
  }

  const allColumns = new Set<string>();
  const typeCounts = new Map<string, number>();
  const seenPayloads = new Set<string>();

  let cleanedRecords = 0;
  let duplicateRecords = 0;
  let recordsWithMissingValues = 0;

  for (const rec of records) {
    if (rec.is_cleaned) cleanedRecords++;
    typeCounts.set(rec.record_type, (typeCounts.get(rec.record_type) || 0) + 1);

    const sig = `${rec.record_type}:${JSON.stringify(rec.data)}`;
    if (seenPayloads.has(sig)) {
      duplicateRecords++;
    } else {
      seenPayloads.add(sig);
    }

    let hasMissing = false;
    for (const [k, v] of Object.entries(rec.data)) {
      allColumns.add(k);
      if (isMissing(v)) {
        hasMissing = true;
      }
    }
    if (hasMissing) recordsWithMissingValues++;
  }

  let totalCells = 0;
  let filledCells = 0;

  const columnStats = Array.from(allColumns).map((col) => {
    let missing = 0;
    const uniqueSet = new Set<string>();
    const samples: string[] = [];

    for (const rec of records) {
      totalCells++;
      const val = rec.data[col];
      if (isMissing(val)) {
        missing++;
      } else {
        filledCells++;
        const str = String(val);
        uniqueSet.add(str);
        if (samples.length < 3 && !samples.includes(str)) {
          samples.push(str.length > 60 ? `${str.slice(0, 57)}...` : str);
        }
      }
    }

    return {
      column: col,
      total: totalRecords,
      missing,
      missingPct: Number(((missing / totalRecords) * 100).toFixed(1)),
      uniqueCount: uniqueSet.size,
      sampleValues: samples,
    };
  });

  columnStats.sort((a, b) => b.missing - a.missing);

  const completenessScore =
    totalCells > 0 ? Number(((filledCells / totalCells) * 100).toFixed(1)) : 100;

  return {
    totalRecords,
    cleanedRecords,
    duplicateRecords,
    recordsWithMissingValues,
    completenessScore,
    columnStats,
    recordTypeBreakdown: Array.from(typeCounts.entries()).map(([type, count]) => ({
      type,
      count,
    })),
  };
}

export function cleanProjectRecords(options: CleanOptions): CleanResult {
  const { records } = listExtractedRecords({
    projectId: options.projectId,
    recordType: options.recordType,
    limit: 50000,
    offset: 0,
  });

  const beforeCount = records.length;
  if (beforeCount === 0) {
    return {
      beforeCount: 0,
      afterCount: 0,
      duplicatesRemoved: 0,
      rowsDroppedForMissing: 0,
      rowsDroppedInvalid: 0,
      fieldsImputed: 0,
      fieldsNormalized: 0,
      qualityReport: analyzeDataQuality([]),
    };
  }

  // Compute mode per column if needed
  const modeByCol = new Map<string, string>();
  if (options.missingValueStrategy === 'fill_mode') {
    const freqMap = new Map<string, Map<string, number>>();
    for (const rec of records) {
      for (const [k, v] of Object.entries(rec.data)) {
        if (isMissing(v)) continue;
        const s = String(v);
        if (!freqMap.has(k)) freqMap.set(k, new Map());
        const m = freqMap.get(k)!;
        m.set(s, (m.get(s) || 0) + 1);
      }
    }
    for (const [col, counts] of freqMap.entries()) {
      let bestVal = '';
      let bestCount = 0;
      for (const [val, cnt] of counts.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestVal = val;
        }
      }
      if (bestVal) modeByCol.set(col, bestVal);
    }
  }

  let duplicatesRemoved = 0;
  let rowsDroppedForMissing = 0;
  let rowsDroppedInvalid = 0;
  let fieldsImputed = 0;
  let fieldsNormalized = 0;

  const seenKeys = new Set<string>();
  const toDeleteIds: number[] = [];
  const toUpdate: { id: number; dataJson: string; missingCount: number }[] = [];

  for (const rec of records) {
    const nextData: Record<string, string | number | boolean | null> = { ...rec.data };
    let invalidRow = false;

    for (const [key, rawVal] of Object.entries(nextData)) {
      if (typeof rawVal === 'string') {
        let val = rawVal;
        const original = val;

        if (options.stripHtmlTags) {
          val = val.replace(/<[^>]*>/g, ' ');
        }
        if (options.trimWhitespace) {
          val = val.replace(/\s+/g, ' ').trim();
        }
        if (
          options.normalizeCase !== 'none' &&
          !key.includes('url') &&
          !key.includes('href') &&
          !key.includes('src') &&
          !key.includes('image')
        ) {
          val = options.normalizeCase === 'lower' ? val.toLowerCase() : toTitleCase(val);
        }

        if (val !== original) {
          fieldsNormalized++;
        }
        nextData[key] = val === '' ? null : val;
      }

      if (options.validateUrlsAndEmails && !isMissing(nextData[key])) {
        const strVal = String(nextData[key]);
        if (
          (key.endsWith('_url') || key === 'canonical' || key === 'og_image') &&
          !isValidHttpUrl(strVal)
        ) {
          if (options.dropInvalidRecords) {
            invalidRow = true;
          } else {
            nextData[key] = null;
          }
        }
        if (key.includes('email') && !isValidEmail(strVal)) {
          if (options.dropInvalidRecords) {
            invalidRow = true;
          } else {
            nextData[key] = null;
          }
        }
      }
    }

    if (invalidRow) {
      toDeleteIds.push(rec.id);
      rowsDroppedInvalid++;
      continue;
    }

    // Missing value handling
    const keys = Object.keys(nextData);
    const hasAnyMissing = keys.some((k) => isMissing(nextData[k]));

    if (hasAnyMissing) {
      if (options.missingValueStrategy === 'drop_rows') {
        toDeleteIds.push(rec.id);
        rowsDroppedForMissing++;
        continue;
      } else if (options.missingValueStrategy === 'fill_default') {
        const fallback = options.fillValue?.trim() || 'N/A';
        for (const k of keys) {
          if (isMissing(nextData[k])) {
            nextData[k] = fallback;
            fieldsImputed++;
          }
        }
      } else if (options.missingValueStrategy === 'fill_mode') {
        for (const k of keys) {
          if (isMissing(nextData[k])) {
            nextData[k] = modeByCol.get(k) || options.fillValue?.trim() || 'N/A';
            fieldsImputed++;
          }
        }
      }
    }

    // Deduplication
    if (options.removeDuplicates) {
      const dedupeSignature =
        options.dedupeKeys && options.dedupeKeys.length > 0
          ? options.dedupeKeys.map((k) => `${k}=${String(nextData[k] ?? '')}`).join('|')
          : `${rec.record_type}:${JSON.stringify(nextData)}`;

      if (seenKeys.has(dedupeSignature)) {
        toDeleteIds.push(rec.id);
        duplicatesRemoved++;
        continue;
      }
      seenKeys.add(dedupeSignature);
    }

    const missingCount = Object.values(nextData).filter((v) => isMissing(v)).length;
    toUpdate.push({
      id: rec.id,
      dataJson: JSON.stringify(nextData),
      missingCount,
    });
  }

  const deleteStmt = db.prepare('DELETE FROM extracted_records WHERE id = ?');
  const updateStmt = db.prepare(
    'UPDATE extracted_records SET data_json = ?, is_cleaned = 1, is_duplicate = 0, missing_fields_count = ? WHERE id = ?'
  );

  const tx = db.transaction(() => {
    for (const id of toDeleteIds) {
      deleteStmt.run(id);
    }
    for (const item of toUpdate) {
      updateStmt.run(item.dataJson, item.missingCount, item.id);
    }
  });
  tx();

  const updated = listExtractedRecords({
    projectId: options.projectId,
    recordType: options.recordType,
    limit: 50000,
    offset: 0,
  });

  return {
    beforeCount,
    afterCount: updated.total,
    duplicatesRemoved,
    rowsDroppedForMissing,
    rowsDroppedInvalid,
    fieldsImputed,
    fieldsNormalized,
    qualityReport: analyzeDataQuality(updated.records),
  };
}
