import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  db,
  getProjectById,
  getSettings,
  listCustomDatasets,
  listExportHistory,
  listExtractedRecords,
  listProjects,
  listScrapeJobs,
  listTargetUrls,
  updateSettings,
} from './server/db.js';
import { checkRobotsTxt, validatePublicUrl } from './server/security.js';
import { runProjectScrape, scrapeSingleUrl } from './server/scraper.js';
import { analyzeDataQuality, cleanProjectRecords } from './server/cleaner.js';
import { materializeDataset, saveCustomDataset } from './server/dataset.js';
import { generateExportBuffer, recordExportHistory, type ExportFormat } from './server/exporter.js';
import type { DashboardSummary, ExtractField, ScrapeEngine } from './src/types.js';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'sqlite', timestamp: new Date().toISOString() });
  });

  // Dashboard Summary & Analytics
  app.get('/api/dashboard', (_req, res) => {
    const totalProjects = (
      db.prepare('SELECT COUNT(*) AS cnt FROM projects').get() as { cnt: number }
    ).cnt;
    const totalUrlsProcessed = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM target_urls WHERE status IN ('completed','failed','blocked')")
        .get() as { cnt: number }
    ).cnt;
    const totalRecordsCollected = (
      db.prepare('SELECT COUNT(*) AS cnt FROM extracted_records').get() as { cnt: number }
    ).cnt;
    const successfulJobs = (
      db.prepare("SELECT COUNT(*) AS cnt FROM scrape_jobs WHERE status = 'completed'").get() as {
        cnt: number;
      }
    ).cnt;
    const failedJobs = (
      db.prepare("SELECT COUNT(*) AS cnt FROM scrape_jobs WHERE status = 'failed'").get() as {
        cnt: number;
      }
    ).cnt;

    const recentJobs = listScrapeJobs().slice(0, 8);

    const recordsByProject = db
      .prepare(
        `SELECT p.name AS projectName,
                COUNT(er.id) AS count,
                (SELECT COUNT(*) FROM target_urls tu WHERE tu.project_id = p.id) AS urls
         FROM projects p
         LEFT JOIN extracted_records er ON er.project_id = p.id
         GROUP BY p.id
         ORDER BY count DESC
         LIMIT 8`
      )
      .all() as { projectName: string; count: number; urls: number }[];

    const recordsByType = db
      .prepare(
        `SELECT record_type AS type, COUNT(*) AS count
         FROM extracted_records
         GROUP BY record_type
         ORDER BY count DESC`
      )
      .all() as { type: string; count: number }[];

    const dailyActivity = db
      .prepare(
        `SELECT substr(started_at, 1, 10) AS date,
                SUM(records_collected) AS records,
                COUNT(*) AS jobs
         FROM scrape_jobs
         GROUP BY substr(started_at, 1, 10)
         ORDER BY date ASC
         LIMIT 14`
      )
      .all() as { date: string; records: number; jobs: number }[];

    const summary: DashboardSummary = {
      totalProjects,
      totalUrlsProcessed,
      totalRecordsCollected,
      successfulJobs,
      failedJobs,
      recentJobs,
      recordsByProject,
      recordsByType,
      dailyActivity,
    };

    res.json(summary);
  });

  // Projects CRUD
  app.get('/api/projects', (_req, res) => {
    res.json(listProjects());
  });

  app.post('/api/projects', async (req, res) => {
    try {
      const {
        name,
        description = '',
        baseUrl,
        additionalUrls = [],
        engine = 'beautifulsoup',
        maxDepth = 1,
        maxPages = 5,
        rateLimitMs = 750,
        respectRobots = true,
        selectedFields = ['headings', 'paragraphs', 'links', 'tables', 'images', 'metadata'],
      } = req.body as {
        name: string;
        description?: string;
        baseUrl: string;
        additionalUrls?: string[];
        engine?: ScrapeEngine;
        maxDepth?: number;
        maxPages?: number;
        rateLimitMs?: number;
        respectRobots?: boolean;
        selectedFields?: ExtractField[];
      };

      if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Project name is required.' });
      }

      const validation = await validatePublicUrl(baseUrl);
      if (!validation.valid || !validation.normalizedUrl) {
        return res.status(400).json({ error: validation.error || 'Invalid base URL.' });
      }

      const validUrls: string[] = [validation.normalizedUrl];
      for (const raw of additionalUrls) {
        if (!raw || !raw.trim()) continue;
        const check = await validatePublicUrl(raw);
        if (!check.valid || !check.normalizedUrl) {
          return res.status(400).json({ error: `Additional URL rejected: ${check.error}` });
        }
        if (!validUrls.includes(check.normalizedUrl)) {
          validUrls.push(check.normalizedUrl);
        }
      }

      const info = db
        .prepare(
          `INSERT INTO projects
           (name, description, base_url, engine, max_depth, max_pages, rate_limit_ms, respect_robots, selected_fields)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          name.trim(),
          description.trim(),
          validation.normalizedUrl,
          engine === 'scrapy' ? 'scrapy' : 'beautifulsoup',
          Math.max(0, Math.min(3, Number(maxDepth) || 1)),
          Math.max(1, Math.min(30, Number(maxPages) || 5)),
          Math.max(200, Math.min(10000, Number(rateLimitMs) || 750)),
          respectRobots ? 1 : 0,
          JSON.stringify(selectedFields)
        );

      const projectId = Number(info.lastInsertRowid);

      const insertUrl = db.prepare(
        'INSERT INTO target_urls (project_id, url, label) VALUES (?, ?, ?)'
      );
      const tx = db.transaction(() => {
        validUrls.forEach((u, idx) => {
          insertUrl.run(projectId, u, idx === 0 ? 'Primary Seed URL' : `Target Page ${idx}`);
        });
      });
      tx();

      const created = getProjectById(projectId);
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create project' });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    res.json({ deleted: true });
  });

  // URL Validation & Robots.txt Check
  app.post('/api/validate-url', async (req, res) => {
    const { url, respectRobots = true } = req.body as { url: string; respectRobots?: boolean };
    const validation = await validatePublicUrl(url || '');
    if (!validation.valid || !validation.normalizedUrl) {
      return res.status(400).json({ valid: false, error: validation.error });
    }

    const settings = getSettings();
    const robots = respectRobots
      ? await checkRobotsTxt(validation.normalizedUrl, settings.default_user_agent)
      : {
          allowed: true,
          crawlDelayMs: null,
          robotsUrl: `${new URL(validation.normalizedUrl).origin}/robots.txt`,
          ruleMatched: null,
          fetchedOk: false,
        };

    res.json({
      valid: true,
      normalizedUrl: validation.normalizedUrl,
      hostname: validation.hostname,
      robots,
    });
  });

  // Target URLs Manager
  app.get('/api/urls', (req, res) => {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    res.json(listTargetUrls(projectId));
  });

  app.post('/api/urls', async (req, res) => {
    try {
      const { projectId, url, label = '' } = req.body as {
        projectId: number;
        url: string;
        label?: string;
      };
      if (!projectId) {
        return res.status(400).json({ error: 'Project ID is required.' });
      }
      const project = getProjectById(Number(projectId));
      if (!project) {
        return res.status(404).json({ error: 'Selected project not found.' });
      }

      const validation = await validatePublicUrl(url || '');
      if (!validation.valid || !validation.normalizedUrl) {
        return res.status(400).json({ error: validation.error || 'Invalid URL' });
      }

      const duplicate = db
        .prepare('SELECT id FROM target_urls WHERE project_id = ? AND url = ?')
        .get(project.id, validation.normalizedUrl);
      if (duplicate) {
        return res.status(409).json({ error: 'This URL is already registered in the project.' });
      }

      const settings = getSettings();
      const robots = project.respect_robots
        ? await checkRobotsTxt(validation.normalizedUrl, settings.default_user_agent)
        : { allowed: true };

      const info = db
        .prepare(
          'INSERT INTO target_urls (project_id, url, label, robots_allowed) VALUES (?, ?, ?, ?)'
        )
        .run(project.id, validation.normalizedUrl, label.trim(), robots.allowed ? 1 : 0);

      const created = db
        .prepare('SELECT * FROM target_urls WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to add URL' });
    }
  });

  app.delete('/api/urls/:id', (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM target_urls WHERE id = ?').run(id);
    res.json({ deleted: true });
  });

  // Scrape Execution (Project or Single Quick Preview)
  app.post('/api/scrape/run', async (req, res) => {
    try {
      const {
        projectId,
        overrideUrls,
        engine,
        selectedFields,
        maxPages,
        maxDepth,
      } = req.body as {
        projectId: number;
        overrideUrls?: string[];
        engine?: ScrapeEngine;
        selectedFields?: ExtractField[];
        maxPages?: number;
        maxDepth?: number;
      };

      if (!projectId) {
        return res.status(400).json({ error: 'projectId is required.' });
      }

      if (overrideUrls && overrideUrls.length > 0) {
        for (const u of overrideUrls) {
          const v = await validatePublicUrl(u);
          if (!v.valid) {
            return res.status(400).json({ error: `Invalid URL "${u}": ${v.error}` });
          }
        }
      }

      const result = await runProjectScrape({
        projectId: Number(projectId),
        overrideUrls,
        engineOverride: engine,
        fieldsOverride: selectedFields,
        maxPagesOverride: maxPages,
        maxDepthOverride: maxDepth,
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Scrape execution failed' });
    }
  });

  app.post('/api/scrape/preview-url', async (req, res) => {
    try {
      const { url, selectedFields = ['headings', 'paragraphs', 'links', 'tables', 'images', 'metadata'], respectRobots = true } =
        req.body as {
          url: string;
          selectedFields?: ExtractField[];
          respectRobots?: boolean;
        };

      const settings = getSettings();
      const result = await scrapeSingleUrl(url || '', {
        selectedFields,
        respectRobots,
        userAgent: settings.default_user_agent,
        timeoutMs: settings.default_timeout_ms,
      });

      if (result.error) {
        return res.status(400).json({ error: result.error, result });
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Preview extraction failed' });
    }
  });

  // Extracted Records & Data Preview
  app.get('/api/records', (req, res) => {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const recordType = req.query.recordType ? String(req.query.recordType) : undefined;
    const limit = req.query.limit ? Math.min(2000, Number(req.query.limit)) : 500;
    const offset = req.query.offset ? Number(req.query.offset) : 0;
    res.json(listExtractedRecords({ projectId, recordType, limit, offset }));
  });

  app.delete('/api/records/:id', (req, res) => {
    db.prepare('DELETE FROM extracted_records WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  });

  // Data Quality & Data Cleaning
  app.get('/api/quality', (req, res) => {
    const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
    const recordType = req.query.recordType ? String(req.query.recordType) : undefined;
    const { records } = listExtractedRecords({ projectId, recordType, limit: 50000, offset: 0 });
    res.json(analyzeDataQuality(records));
  });

  app.post('/api/clean', (req, res) => {
    try {
      const result = cleanProjectRecords(req.body);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Data cleaning failed' });
    }
  });

  // Custom Dataset Generator
  app.get('/api/datasets', (_req, res) => {
    res.json(listCustomDatasets());
  });

  app.post('/api/datasets/preview', (req, res) => {
    try {
      const result = materializeDataset(req.body);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Dataset preview failed' });
    }
  });

  app.post('/api/datasets', (req, res) => {
    try {
      const { name } = req.body as { name?: string };
      if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Dataset name is required.' });
      }
      const saved = saveCustomDataset(req.body);
      res.status(201).json(saved);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save dataset' });
    }
  });

  app.delete('/api/datasets/:id', (req, res) => {
    db.prepare('DELETE FROM custom_datasets WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  });

  // Export Dataset (CSV, XLSX, JSON)
  app.post('/api/export', (req, res) => {
    try {
      const {
        sourceType = 'project',
        projectId,
        customDatasetId,
        recordType = 'all',
        format = 'csv',
        datasetName = 'webscrape_export',
      } = req.body as {
        sourceType?: 'project' | 'custom_dataset';
        projectId?: number;
        customDatasetId?: number;
        recordType?: string;
        format?: ExportFormat;
        datasetName?: string;
      };

      let rows: Record<string, unknown>[] = [];
      let resolvedName = datasetName;

      if (sourceType === 'custom_dataset' && customDatasetId) {
        const ds = listCustomDatasets().find((d) => d.id === Number(customDatasetId));
        if (!ds) {
          return res.status(404).json({ error: 'Custom dataset not found.' });
        }
        resolvedName = ds.name || datasetName;
        const materialized = materializeDataset({
          sourceProjectIds: ds.source_project_ids,
          columnsConfig: ds.columns_config,
          filters: ds.filters,
          sort: ds.sort,
        });
        rows = materialized.rows;
      } else if (projectId) {
        const proj = getProjectById(Number(projectId));
        if (!proj) {
          return res.status(404).json({ error: 'Project not found.' });
        }
        resolvedName = datasetName || proj.name;
        const { records } = listExtractedRecords({
          projectId: proj.id,
          recordType,
          limit: 50000,
          offset: 0,
        });
        rows = records.map((r) => ({
          record_id: r.id,
          record_type: r.record_type,
          source_url: r.source_url,
          is_cleaned: r.is_cleaned,
          extracted_at: r.created_at,
          ...r.data,
        }));
      } else {
        return res.status(400).json({ error: 'Select a project or custom dataset to export.' });
      }

      if (rows.length === 0) {
        return res.status(400).json({ error: 'No records found matching your export selection.' });
      }

      const safeFilename =
        resolvedName
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .replace(/^_|_$/g, '') || 'dataset';

      const { buffer, mimeType, extension } = generateExportBuffer(
        rows,
        format,
        resolvedName
      );

      recordExportHistory({
        datasetName: resolvedName,
        projectId: projectId ? Number(projectId) : null,
        customDatasetId: customDatasetId ? Number(customDatasetId) : null,
        format,
        rowCount: rows.length,
        fileSizeBytes: buffer.byteLength,
      });

      res.setHeader('Content-Type', mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeFilename}.${extension}"`
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  // Sample Public Dataset download for testing
  app.get('/api/sample-dataset/:format', (req, res) => {
    const format = (req.params.format || 'csv') as ExportFormat;
    const sampleRows = [
      {
        title: 'A Light in the Attic',
        category: 'Poetry',
        price_gbp: 51.77,
        availability: 'In stock',
        rating: 3,
        source_url: 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html',
      },
      {
        title: 'Tipping the Velvet',
        category: 'Historical Fiction',
        price_gbp: 53.74,
        availability: 'In stock',
        rating: 1,
        source_url: 'https://books.toscrape.com/catalogue/tipping-the-velvet_999/index.html',
      },
      {
        title: 'Soumission',
        category: 'Fiction',
        price_gbp: 50.1,
        availability: 'In stock',
        rating: 1,
        source_url: 'https://books.toscrape.com/catalogue/soumission_998/index.html',
      },
      {
        title: 'Sharp Objects',
        category: 'Mystery',
        price_gbp: 47.82,
        availability: 'In stock',
        rating: 4,
        source_url: 'https://books.toscrape.com/catalogue/sharp-objects_997/index.html',
      },
      {
        title: 'Sapiens: A Brief History of Humankind',
        category: 'History',
        price_gbp: 54.23,
        availability: 'In stock',
        rating: 5,
        source_url: 'https://books.toscrape.com/catalogue/sapiens-a-brief-history-of-humankind_996/index.html',
      },
    ];
    const { buffer, mimeType, extension } = generateExportBuffer(
      sampleRows,
      ['csv', 'xlsx', 'json'].includes(format) ? format : 'csv',
      'Sample_Public_Dataset'
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="sample_public_dataset.${extension}"`);
    res.send(buffer);
  });

  // Scraping History & Export History
  app.get('/api/history', (_req, res) => {
    res.json({
      jobs: listScrapeJobs(),
      exports: listExportHistory(),
    });
  });

  // Analytics & Reports
  app.get('/api/analytics', (_req, res) => {
    const projects = listProjects();
    const jobs = listScrapeJobs();
    const { records } = listExtractedRecords({ limit: 50000, offset: 0 });
    const quality = analyzeDataQuality(records);

    const siteStats = db
      .prepare(
        `SELECT p.id AS projectId,
                p.name AS projectName,
                p.base_url AS baseUrl,
                p.engine AS engine,
                COUNT(DISTINCT tu.id) AS totalUrls,
                COUNT(er.id) AS totalRecords,
                SUM(CASE WHEN er.is_cleaned = 1 THEN 1 ELSE 0 END) AS cleanedRecords,
                SUM(CASE WHEN er.missing_fields_count > 0 THEN 1 ELSE 0 END) AS recordsWithMissing
         FROM projects p
         LEFT JOIN target_urls tu ON tu.project_id = p.id
         LEFT JOIN extracted_records er ON er.project_id = p.id
         GROUP BY p.id
         ORDER BY totalRecords DESC`
      )
      .all();

    res.json({
      projectsCount: projects.length,
      jobsCount: jobs.length,
      quality,
      siteStats,
      jobs: jobs.slice(0, 20),
    });
  });

  // Settings / Profile
  app.get('/api/settings', (_req, res) => {
    res.json(getSettings());
  });

  app.put('/api/settings', (req, res) => {
    try {
      const updated = updateSettings(req.body);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update settings' });
    }
  });

  // Vite middleware in dev / static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WebScrape server listening on http://localhost:${PORT}`);
  });
}

startServer();
