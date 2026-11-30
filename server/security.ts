import dns from 'node:dns/promises';
import net from 'node:net';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  error?: string;
}

export interface RobotsCheckResult {
  allowed: boolean;
  crawlDelayMs: number | null;
  robotsUrl: string;
  ruleMatched: string | null;
  fetchedOk: boolean;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.replace('::ffff:', '');
    if (net.isIPv4(mappedV4)) return isPrivateOrReservedIPv4(mappedV4);
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 ULA
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // fe80::/10 link-local
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateOrReservedIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateOrReservedIPv6(ip);
  return true;
}

export async function validatePublicUrl(rawUrl: string): Promise<UrlValidationResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'URL cannot be empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format. Include http:// or https://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Unsafe URL scheme "${parsed.protocol}". Only http:// and https:// are permitted.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'URLs containing embedded credentials are not permitted.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return {
      valid: false,
      error: `Access to local or internal host "${hostname}" is blocked by SSRF policy.`,
    };
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      return {
        valid: false,
        error: `Access to private or reserved IP "${hostname}" is blocked by SSRF policy.`,
      };
    }
    return { valid: true, normalizedUrl: parsed.toString(), hostname };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { valid: false, error: `Could not resolve DNS for "${hostname}".` };
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        return {
          valid: false,
          error: `Host "${hostname}" resolved to restricted IP (${rec.address}). Blocked by SSRF protection.`,
        };
      }
    }
  } catch {
    return {
      valid: false,
      error: `DNS lookup failed for "${hostname}". Verify the domain exists and is publicly reachable.`,
    };
  }

  return { valid: true, normalizedUrl: parsed.toString(), hostname };
}

interface ParsedRobots {
  fetchedAt: number;
  fetchedOk: boolean;
  rules: {
    userAgent: string;
    allows: string[];
    disallows: string[];
    crawlDelayMs: number | null;
  }[];
}

const robotsCache = new Map<string, ParsedRobots>();

function parseRobotsTxt(content: string): ParsedRobots['rules'] {
  const lines = content.split(/\r?\n/);
  const groups: ParsedRobots['rules'] = [];
  let currentAgents: string[] = [];
  let currentAllows: string[] = [];
  let currentDisallows: string[] = [];
  let currentCrawlDelay: number | null = null;
  let sawRuleInGroup = false;

  const flushGroup = () => {
    for (const ua of currentAgents) {
      groups.push({
        userAgent: ua.toLowerCase(),
        allows: [...currentAllows],
        disallows: [...currentDisallows],
        crawlDelayMs: currentCrawlDelay,
      });
    }
  };

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const cleanLine = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!cleanLine) continue;

    const colonIdx = cleanLine.indexOf(':');
    if (colonIdx === -1) continue;

    const directive = cleanLine.slice(0, colonIdx).trim().toLowerCase();
    const value = cleanLine.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      if (sawRuleInGroup && currentAgents.length > 0) {
        flushGroup();
        currentAgents = [];
        currentAllows = [];
        currentDisallows = [];
        currentCrawlDelay = null;
        sawRuleInGroup = false;
      }
      currentAgents.push(value);
    } else if (directive === 'disallow') {
      sawRuleInGroup = true;
      if (value) currentDisallows.push(value);
    } else if (directive === 'allow') {
      sawRuleInGroup = true;
      if (value) currentAllows.push(value);
    } else if (directive === 'crawl-delay') {
      sawRuleInGroup = true;
      const secs = Number.parseFloat(value);
      if (!Number.isNaN(secs) && secs > 0) {
        currentCrawlDelay = Math.min(secs * 1000, 10000);
      }
    }
  }

  if (currentAgents.length > 0) {
    flushGroup();
  }

  return groups;
}

function matchesRobotsPattern(pathWithQuery: string, pattern: string): boolean {
  if (!pattern) return false;
  if (pattern === '/') return true;
  const escaped = pattern
    .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const endAnchor = pattern.endsWith('$') ? '' : '';
  const regexStr = '^' + escaped.replace(/\\\$$/, '$') + endAnchor;
  try {
    return new RegExp(regexStr).test(pathWithQuery);
  } catch {
    return pathWithQuery.startsWith(pattern);
  }
}

export async function checkRobotsTxt(
  targetUrl: string,
  userAgent: string
): Promise<RobotsCheckResult> {
  const parsed = new URL(targetUrl);
  const robotsUrl = `${parsed.origin}/robots.txt`;
  const pathWithQuery = `${parsed.pathname}${parsed.search}`;

  let cached = robotsCache.get(parsed.origin);
  if (!cached || Date.now() - cached.fetchedAt > 10 * 60 * 1000) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(robotsUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': userAgent },
      });
      clearTimeout(timer);

      if (res.ok) {
        const text = await res.text();
        cached = {
          fetchedAt: Date.now(),
          fetchedOk: true,
          rules: parseRobotsTxt(text),
        };
      } else {
        cached = { fetchedAt: Date.now(), fetchedOk: false, rules: [] };
      }
    } catch {
      cached = { fetchedAt: Date.now(), fetchedOk: false, rules: [] };
    }
    robotsCache.set(parsed.origin, cached);
  }

  const uaLower = userAgent.toLowerCase();
  const specificRules = cached.rules.filter(
    (g) => g.userAgent !== '*' && uaLower.includes(g.userAgent)
  );
  const wildcardRules = cached.rules.filter((g) => g.userAgent === '*');
  const activeGroup = specificRules[0] || wildcardRules[0];

  if (!activeGroup) {
    return {
      allowed: true,
      crawlDelayMs: null,
      robotsUrl,
      ruleMatched: null,
      fetchedOk: cached.fetchedOk,
    };
  }

  let bestAllowLen = -1;
  let bestDisallowLen = -1;
  let matchedRule: string | null = null;

  for (const allowPattern of activeGroup.allows) {
    if (matchesRobotsPattern(pathWithQuery, allowPattern) && allowPattern.length > bestAllowLen) {
      bestAllowLen = allowPattern.length;
    }
  }

  for (const disallowPattern of activeGroup.disallows) {
    if (
      matchesRobotsPattern(pathWithQuery, disallowPattern) &&
      disallowPattern.length > bestDisallowLen
    ) {
      bestDisallowLen = disallowPattern.length;
      matchedRule = `Disallow: ${disallowPattern}`;
    }
  }

  const allowed = bestDisallowLen === -1 || bestAllowLen >= bestDisallowLen;

  return {
    allowed,
    crawlDelayMs: activeGroup.crawlDelayMs,
    robotsUrl,
    ruleMatched: allowed ? null : matchedRule,
    fetchedOk: cached.fetchedOk,
  };
}
