import * as cheerio from 'cheerio';
import { db, getProjectById, getSettings, listTargetUrls } from './db.js';
import { checkRobotsTxt, validatePublicUrl } from './security.js';
import type { ExtractField, ScrapeEngine } from '../src/types.js';

export interface ScrapedPageResult {
  url: string;
  httpStatus: number;
  robotsAllowed: boolean;
  records: {
    recordType: 'heading' | 'paragraph' | 'link' | 'table_row' | 'image' | 'metadata';
    data: Record<string, string | number | boolean | null>;
  }[];
  discoveredLinks: string[];
  error?: string;
}

function countMissingFields(data: Record<string, unknown>): number {
  let missing = 0;
  for (const val of Object.values(data)) {
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
      missing++;
    }
  }
  return missing;
}

function resolveUrl(base: string, relative: string | undefined): string {
  if (!relative) return '';
  try {
    return new URL(relative, base).toString();
  } catch {
    return '';
  }
}

export async function scrapeSingleUrl(
  rawUrl: string,
  options: {
    selectedFields: ExtractField[];
    respectRobots: boolean;
    userAgent: string;
    timeoutMs: number;
  }
): Promise<ScrapedPageResult> {
  const validation = await validatePublicUrl(rawUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      url: rawUrl,
      httpStatus: 0,
      robotsAllowed: false,
      records: [],
      discoveredLinks: [],
      error: validation.error || 'Invalid URL',
    };
  }

  const targetUrl = validation.normalizedUrl;

  if (options.respectRobots) {
    const robots = await checkRobotsTxt(targetUrl, options.userAgent);
    if (!robots.allowed) {
      return {
        url: targetUrl,
        httpStatus: 403,
        robotsAllowed: false,
        records: [],
        discoveredLinks: [],
        error: `Blocked by robots.txt (${robots.ruleMatched || 'Disallow rule'}) at ${robots.robotsUrl}`,
      };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': options.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : 'Network fetch failed';
    return {
      url: targetUrl,
      httpStatus: 0,
      robotsAllowed: true,
      records: [],
      discoveredLinks: [],
      error: msg.includes('abort') ? `Request timed out after ${options.timeoutMs}ms` : msg,
    };
  }
  clearTimeout(timer);

  // Re-validate final redirected URL against SSRF
  if (response.url && response.url !== targetUrl) {
    const redirectCheck = await validatePublicUrl(response.url);
    if (!redirectCheck.valid) {
      return {
        url: targetUrl,
        httpStatus: response.status,
        robotsAllowed: true,
        records: [],
        discoveredLinks: [],
        error: redirectCheck.error || 'Redirect target blocked by SSRF protection',
      };
    }
  }

  if (!response.ok) {
    return {
      url: targetUrl,
      httpStatus: response.status,
      robotsAllowed: true,
      records: [],
      discoveredLinks: [],
      error: `HTTP ${response.status} ${response.statusText}`,
    };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
    return {
      url: targetUrl,
      httpStatus: response.status,
      robotsAllowed: true,
      records: [],
      discoveredLinks: [],
      error: `Unsupported Content-Type "${contentType}". Expected HTML document.`,
    };
  }

  const html = await response.text();
  const $ = cheerio.load(html);
  const finalUrl = response.url || targetUrl;
  const finalOrigin = new URL(finalUrl).origin;
  const finalHost = new URL(finalUrl).hostname;

  const records: ScrapedPageResult['records'] = [];
  const discoveredSet = new Set<string>();
  const fields = new Set(options.selectedFields);

  // Always collect internal same-domain links for potential crawler traversal
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    const resolved = resolveUrl(finalUrl, href);
    if (resolved && (resolved.startsWith('http://') || resolved.startsWith('https://'))) {
      try {
        const u = new URL(resolved);
        u.hash = '';
        if (u.hostname === finalHost) {
          discoveredSet.add(u.toString());
        }
      } catch {
        // ignore invalid links
      }
    }
  });

  if (fields.has('metadata')) {
    const title = $('title').first().text().trim() || null;
    const description =
      $('meta[name="description"]').attr('content')?.trim() ||
      $('meta[property="og:description"]').attr('content')?.trim() ||
      null;
    const keywords = $('meta[name="keywords"]').attr('content')?.trim() || null;
    const canonical = $('link[rel="canonical"]').attr('href')?.trim() || null;
    const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || null;
    const ogImage = resolveUrl(finalUrl, $('meta[property="og:image"]').attr('content')) || null;
    const author = $('meta[name="author"]').attr('content')?.trim() || null;
    const lang = $('html').attr('lang')?.trim() || null;

    records.push({
      recordType: 'metadata',
      data: {
        source_url: finalUrl,
        title,
        description,
        keywords,
        canonical,
        og_title: ogTitle,
        og_image: ogImage,
        author,
        language: lang,
      },
    });
  }

  if (fields.has('headings')) {
    $('h1, h2, h3, h4, h5, h6').each((idx, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (!text) return;
      const tagName = (el as { tagName?: string }).tagName?.toUpperCase() || 'H1';
      records.push({
        recordType: 'heading',
        data: {
          source_url: finalUrl,
          heading_level: tagName,
          heading_text: text,
          element_id: $(el).attr('id')?.trim() || null,
          position: idx + 1,
        },
      });
    });
  }

  if (fields.has('paragraphs')) {
    $('p').each((idx, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (!text || text.length < 15) return;
      const words = text.split(/\s+/).filter(Boolean).length;
      records.push({
        recordType: 'paragraph',
        data: {
          source_url: finalUrl,
          paragraph_index: idx + 1,
          text_content: text.slice(0, 1500),
          word_count: words,
          char_count: text.length,
        },
      });
    });
  }

  if (fields.has('links')) {
    const seenLinks = new Set<string>();
    $('a[href]').each((_, el) => {
      const rawHref = $(el).attr('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
      const resolved = resolveUrl(finalUrl, rawHref);
      if (!resolved) return;
      const anchorText = $(el).text().replace(/\s+/g, ' ').trim() || null;
      const key = `${resolved}|${anchorText ?? ''}`;
      if (seenLinks.has(key)) return;
      seenLinks.add(key);

      let isExternal = false;
      try {
        isExternal = new URL(resolved).origin !== finalOrigin;
      } catch {
        isExternal = false;
      }

      records.push({
        recordType: 'link',
        data: {
          source_url: finalUrl,
          anchor_text: anchorText,
          target_url: resolved,
          link_scope: isExternal ? 'external' : 'internal',
          rel_attr: $(el).attr('rel')?.trim() || null,
        },
      });
    });
  }

  if (fields.has('tables')) {
    $('table').each((tableIdx, tableEl) => {
      const headers: string[] = [];
      $(tableEl)
        .find('thead tr')
        .first()
        .find('th, td')
        .each((colIdx, cell) => {
          const headerText = $(cell).text().replace(/\s+/g, ' ').trim();
          headers.push(headerText || `column_${colIdx + 1}`);
        });

      const bodyRows =
        $(tableEl).find('tbody tr').length > 0
          ? $(tableEl).find('tbody tr')
          : $(tableEl).find('tr');

      bodyRows.each((rowIdx, rowEl) => {
        if (headers.length === 0 && rowIdx === 0) {
          const thCells = $(rowEl).find('th');
          if (thCells.length > 0) {
            thCells.each((colIdx, cell) => {
              headers.push($(cell).text().replace(/\s+/g, ' ').trim() || `column_${colIdx + 1}`);
            });
            return;
          }
        }

        const cells = $(rowEl).find('td, th');
        if (cells.length === 0) return;

        const rowObj: Record<string, string | number | boolean | null> = {
          source_url: finalUrl,
          table_index: tableIdx + 1,
          row_index: rowIdx + 1,
        };

        let nonEmptyCells = 0;
        cells.each((colIdx, cell) => {
          const rawKey = headers[colIdx] || `column_${colIdx + 1}`;
          const safeKey = rawKey
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '') || `column_${colIdx + 1}`;
          const val = $(cell).text().replace(/\s+/g, ' ').trim();
          if (val) nonEmptyCells++;
          rowObj[safeKey] = val || null;
        });

        if (nonEmptyCells > 0) {
          records.push({
            recordType: 'table_row',
            data: rowObj,
          });
        }
      });
    });
  }

  if (fields.has('images')) {
    const seenImgs = new Set<string>();
    $('img').each((_, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src');
      const resolved = resolveUrl(finalUrl, src);
      if (!resolved || resolved.startsWith('data:')) return;
      if (seenImgs.has(resolved)) return;
      seenImgs.add(resolved);

      records.push({
        recordType: 'image',
        data: {
          source_url: finalUrl,
          image_url: resolved,
          alt_text: $(el).attr('alt')?.trim() || null,
          width: $(el).attr('width')?.trim() || null,
          height: $(el).attr('height')?.trim() || null,
        },
      });
    });
  }

  return {
    url: finalUrl,
    httpStatus: response.status,
    robotsAllowed: true,
    records,
    discoveredLinks: Array.from(discoveredSet),
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runProjectScrape(options: {
  projectId: number;
  overrideUrls?: string[];
  engineOverride?: ScrapeEngine;
  fieldsOverride?: ExtractField[];
  maxPagesOverride?: number;
  maxDepthOverride?: number;
}) {
  const project = getProjectById(options.projectId);
  if (!project) {
    throw new Error(`Project #${options.projectId} not found.`);
  }

  const settings = getSettings();
  const engine = options.engineOverride || project.engine;
  const selectedFields =
    options.fieldsOverride && options.fieldsOverride.length > 0
      ? options.fieldsOverride
      : project.selected_fields;
  const maxPages = options.maxPagesOverride ?? project.max_pages;
  const maxDepth = options.maxDepthOverride ?? project.max_depth;
  const rateLimitMs = project.rate_limit_ms || settings.default_rate_limit_ms;

  const startTime = Date.now();

  const jobInfo = db
    .prepare('INSERT INTO scrape_jobs (project_id, engine, status) VALUES (?, ?, ?)')
    .run(project.id, engine, 'running');
  const jobId = Number(jobInfo.lastInsertRowid);

  db.prepare("UPDATE projects SET status = 'running', updated_at = datetime('now') WHERE id = ?").run(
    project.id
  );

  let urlsProcessed = 0;
  let urlsFailed = 0;
  let recordsCollected = 0;
  const errors: string[] = [];

  const insertRecordStmt = db.prepare(
    `INSERT INTO extracted_records
      (project_id, job_id, source_url, record_type, data_json, is_cleaned, is_duplicate, missing_fields_count)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?)`
  );

  const upsertUrlStatus = db.prepare(
    `UPDATE target_urls
     SET status = ?, http_status = ?, robots_allowed = ?, last_scraped_at = datetime('now'), error_message = ?, records_count = ?
     WHERE project_id = ? AND url = ?`
  );

  const insertDiscoveredUrl = db.prepare(
    `INSERT INTO target_urls (project_id, url, label, status, http_status, robots_allowed, last_scraped_at, error_message, records_count)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)`
  );

  const existingTargets = listTargetUrls(project.id);
  const existingUrlSet = new Set(existingTargets.map((t) => t.url));

  const seedUrls: string[] =
    options.overrideUrls && options.overrideUrls.length > 0
      ? options.overrideUrls
      : existingTargets.length > 0
      ? existingTargets.map((t) => t.url)
      : [project.base_url];

  try {
    if (engine === 'beautifulsoup') {
      const toProcess = seedUrls.slice(0, Math.max(maxPages, seedUrls.length));
      for (let i = 0; i < toProcess.length; i++) {
        const targetUrl = toProcess[i];
        if (i > 0 && rateLimitMs > 0) {
          await sleep(rateLimitMs);
        }

        const pageRes = await scrapeSingleUrl(targetUrl, {
          selectedFields,
          respectRobots: project.respect_robots,
          userAgent: settings.default_user_agent,
          timeoutMs: settings.default_timeout_ms,
        });

        urlsProcessed++;

        if (pageRes.error) {
          urlsFailed++;
          errors.push(`${targetUrl}: ${pageRes.error}`);
          const status = pageRes.robotsAllowed ? 'failed' : 'blocked';
          if (existingUrlSet.has(targetUrl)) {
            upsertUrlStatus.run(
              status,
              pageRes.httpStatus || null,
              pageRes.robotsAllowed ? 1 : 0,
              pageRes.error,
              0,
              project.id,
              targetUrl
            );
          } else {
            insertDiscoveredUrl.run(
              project.id,
              targetUrl,
              'Ad-hoc target',
              status,
              pageRes.httpStatus || null,
              pageRes.robotsAllowed ? 1 : 0,
              pageRes.error,
              0
            );
            existingUrlSet.add(targetUrl);
          }
          continue;
        }

        const tx = db.transaction(() => {
          for (const rec of pageRes.records) {
            const missingCount = countMissingFields(rec.data);
            insertRecordStmt.run(
              project.id,
              jobId,
              pageRes.url,
              rec.recordType,
              JSON.stringify(rec.data),
              missingCount
            );
          }
        });
        tx();

        recordsCollected += pageRes.records.length;

        if (existingUrlSet.has(targetUrl)) {
          upsertUrlStatus.run(
            'completed',
            pageRes.httpStatus,
            1,
            null,
            pageRes.records.length,
            project.id,
            targetUrl
          );
        } else {
          insertDiscoveredUrl.run(
            project.id,
            targetUrl,
            'Scraped URL',
            'completed',
            pageRes.httpStatus,
            1,
            null,
            pageRes.records.length
          );
          existingUrlSet.add(targetUrl);
        }
      }
    } else {
      // Scrapy-style BFS Crawler
      const queue: { url: string; depth: number }[] = seedUrls.map((u) => ({ url: u, depth: 0 }));
      const visited = new Set<string>();

      while (queue.length > 0 && urlsProcessed < maxPages) {
        const current = queue.shift()!;
        if (visited.has(current.url)) continue;
        visited.add(current.url);

        if (urlsProcessed > 0 && rateLimitMs > 0) {
          await sleep(rateLimitMs);
        }

        const pageRes = await scrapeSingleUrl(current.url, {
          selectedFields,
          respectRobots: project.respect_robots,
          userAgent: settings.default_user_agent,
          timeoutMs: settings.default_timeout_ms,
        });

        urlsProcessed++;

        if (pageRes.error) {
          urlsFailed++;
          errors.push(`${current.url}: ${pageRes.error}`);
          const status = pageRes.robotsAllowed ? 'failed' : 'blocked';
          if (existingUrlSet.has(current.url)) {
            upsertUrlStatus.run(
              status,
              pageRes.httpStatus || null,
              pageRes.robotsAllowed ? 1 : 0,
              pageRes.error,
              0,
              project.id,
              current.url
            );
          } else {
            insertDiscoveredUrl.run(
              project.id,
              current.url,
              `Crawl depth ${current.depth}`,
              status,
              pageRes.httpStatus || null,
              pageRes.robotsAllowed ? 1 : 0,
              pageRes.error,
              0
            );
            existingUrlSet.add(current.url);
          }
          continue;
        }

        const tx = db.transaction(() => {
          for (const rec of pageRes.records) {
            const missingCount = countMissingFields(rec.data);
            insertRecordStmt.run(
              project.id,
              jobId,
              pageRes.url,
              rec.recordType,
              JSON.stringify(rec.data),
              missingCount
            );
          }
        });
        tx();

        recordsCollected += pageRes.records.length;

        if (existingUrlSet.has(current.url)) {
          upsertUrlStatus.run(
            'completed',
            pageRes.httpStatus,
            1,
            null,
            pageRes.records.length,
            project.id,
            current.url
          );
        } else {
          insertDiscoveredUrl.run(
            project.id,
            current.url,
            `Crawl depth ${current.depth}`,
            'completed',
            pageRes.httpStatus,
            1,
            null,
            pageRes.records.length
          );
          existingUrlSet.add(current.url);
        }

        if (current.depth < maxDepth) {
          for (const nextLink of pageRes.discoveredLinks) {
            if (!visited.has(nextLink) && queue.length + visited.size < maxPages * 2) {
              queue.push({ url: nextLink, depth: current.depth + 1 });
            }
          }
        }
      }
    }

    const durationMs = Date.now() - startTime;
    const jobStatus = urlsProcessed > 0 && urlsFailed === urlsProcessed ? 'failed' : 'completed';

    db.prepare(
      `UPDATE scrape_jobs
       SET status = ?, urls_processed = ?, urls_failed = ?, records_collected = ?, completed_at = datetime('now'), duration_ms = ?, error_summary = ?
       WHERE id = ?`
    ).run(
      jobStatus,
      urlsProcessed,
      urlsFailed,
      recordsCollected,
      durationMs,
      errors.length > 0 ? errors.slice(0, 5).join(' | ') : null,
      jobId
    );

    db.prepare(
      "UPDATE projects SET status = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(jobStatus, project.id);

    return {
      jobId,
      status: jobStatus,
      urlsProcessed,
      urlsFailed,
      recordsCollected,
      durationMs,
      errors,
    };
  } catch (err) {
    const durationMs = Date.now() - startTime;
    const message = err instanceof Error ? err.message : 'Unexpected scraping failure';
    db.prepare(
      `UPDATE scrape_jobs
       SET status = 'failed', urls_processed = ?, urls_failed = ?, records_collected = ?, completed_at = datetime('now'), duration_ms = ?, error_summary = ?
       WHERE id = ?`
    ).run(urlsProcessed, urlsFailed + 1, recordsCollected, durationMs, message, jobId);

    db.prepare(
      "UPDATE projects SET status = 'failed', updated_at = datetime('now') WHERE id = ?"
    ).run(project.id);

    throw err;
  }
}
