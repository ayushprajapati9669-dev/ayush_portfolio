const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Analytics } = require('../models');

function resolveAnalyticsFilePath(customDataDir) {
  const dir = customDataDir || process.env.DATA_DIR || path.resolve(__dirname, '../../data');
  return path.join(dir, 'analytics.json');
}

const MAX_RECENT_EVENTS = 50;
const MAX_VISITOR_HASHES = 10000;

const PAGE_VIEW_TYPES = new Set(['page_view', 'pageview', 'project_view']);
const ACTION_EVENT_TYPES = new Set(['resume_download', 'cli_launch', 'api_sandbox', 'chat_query']);

function createEmptyAnalytics() {
  return {
    totalPageViews: 0,
    uniqueVisitors: 0,
    resumeDownloads: 0,
    cliLaunches: 0,
    apiSandboxExecutions: 0,
    chatQueries: 0,
    referrers: {},
    topProjects: {},
    devices: { desktop: 0, mobile: 0, tablet: 0 },
    browsers: {},
    dailyViews: {},
    recentEvents: [],
    visitorHashes: []
  };
}

function toSafeCount(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
}

function normalizeCountMap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result = {};
  for (const [key, val] of Object.entries(input)) {
    if (!key) continue;
    result[key] = toSafeCount(val);
  }
  return result;
}

function normalizeAnalyticsData(raw) {
  const base = createEmptyAnalytics();
  if (!raw || typeof raw !== 'object') return base;

  const topProjects = {};
  if (raw.topProjects && typeof raw.topProjects === 'object' && !Array.isArray(raw.topProjects)) {
    for (const [slug, entry] of Object.entries(raw.topProjects)) {
      if (!slug || !entry || typeof entry !== 'object') continue;
      const views = toSafeCount(entry.views);
      if (views > 0) {
        topProjects[slug] = {
          views,
          title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : slug
        };
      }
    }
  }

  return {
    totalPageViews: toSafeCount(raw.totalPageViews),
    uniqueVisitors: toSafeCount(raw.uniqueVisitors),
    resumeDownloads: toSafeCount(raw.resumeDownloads),
    cliLaunches: toSafeCount(raw.cliLaunches),
    apiSandboxExecutions: toSafeCount(raw.apiSandboxExecutions),
    chatQueries: toSafeCount(raw.chatQueries),
    referrers: normalizeCountMap(raw.referrers),
    topProjects,
    devices: {
      desktop: toSafeCount(raw.devices?.desktop),
      mobile: toSafeCount(raw.devices?.mobile),
      tablet: toSafeCount(raw.devices?.tablet)
    },
    browsers: normalizeCountMap(raw.browsers),
    dailyViews: normalizeCountMap(raw.dailyViews),
    recentEvents: Array.isArray(raw.recentEvents) ? raw.recentEvents.filter(Boolean).slice(0, MAX_RECENT_EVENTS) : [],
    visitorHashes: Array.isArray(raw.visitorHashes)
      ? raw.visitorHashes.filter((h) => typeof h === 'string' && h.length > 0).slice(-MAX_VISITOR_HASHES)
      : []
  };
}

function isIgnoredRoute(targetPath = '/') {
  const normalized = String(targetPath || '/').trim().toLowerCase();
  return (
    normalized === '/admin' ||
    normalized.startsWith('/admin/') ||
    normalized === '/login' ||
    normalized.startsWith('/login/')
  );
}

function parseDeviceAndBrowser(userAgent = '') {
  const ua = String(userAgent || '').trim();
  if (!ua) return { device: '', browser: '' };

  let device = 'desktop';
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = 'tablet';
  } else if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua)) {
    device = 'mobile';
  }

  let browser = 'Other';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios|crmo/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return { device, browser };
}

function classifyReferrer(rawReferrer = '', requestHost = '') {
  const raw = String(rawReferrer || '').trim();
  if (!raw) return { bucket: '', label: 'Direct' };

  if (/^(direct|direct\s*\/\s*(url|bookmark|external))$/i.test(raw)) {
    return { bucket: 'Direct / URL', label: 'Direct / URL' };
  }

  const normalizedReqHost = String(requestHost || '')
    .toLowerCase()
    .split(':')[0]
    .replace(/^www\./, '');

  let hostPart = '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      hostPart = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    } catch (_err) {
      hostPart = '';
    }
  } else {
    hostPart = raw.toLowerCase().replace(/^www\./, '');
  }

  if (normalizedReqHost && hostPart === normalizedReqHost) {
    return { bucket: '', label: 'Direct' };
  }

  const target = hostPart || raw.toLowerCase();
  if (target.includes('linkedin.')) return { bucket: 'LinkedIn', label: 'LinkedIn' };
  if (target.includes('github.')) return { bucket: 'GitHub', label: 'GitHub' };
  if (target === 't.co' || target.includes('twitter.') || target === 'x.com' || target.endsWith('.x.com')) {
    return { bucket: 'Twitter / X', label: 'Twitter / X' };
  }
  if (
    target.includes('google.') ||
    target.includes('bing.') ||
    target.includes('duckduckgo.') ||
    target.includes('search.yahoo.')
  ) {
    return { bucket: 'Google / Search', label: 'Google / Search' };
  }
  if (target.includes('leetcode.')) return { bucket: 'LeetCode', label: 'LeetCode' };

  if (hostPart) {
    return { bucket: hostPart, label: hostPart };
  }

  return { bucket: 'Direct / External', label: 'Direct / External' };
}

function computeVisitorHash(visitorId = '', ip = '', userAgent = '') {
  const cleanId = typeof visitorId === 'string' ? visitorId.trim() : '';
  const cleanIp = typeof ip === 'string' ? ip.trim() : '';
  const cleanUa = typeof userAgent === 'string' ? userAgent.trim() : '';

  let source = '';
  if (cleanId.length >= 8) {
    source = `vid:${cleanId.slice(0, 128)}`;
  } else if (cleanIp || cleanUa) {
    source = `net:${cleanIp}|${cleanUa}`;
  }

  if (!source) return '';
  return crypto.createHash('sha256').update(source).digest('hex').slice(0, 24);
}

class AnalyticsService {
  constructor(customDataDir) {
    this.analyticsFile = resolveAnalyticsFilePath(customDataDir);
    this.data = this.loadData();
    this.saveTimeout = null;
  }

  configureDataDir(dataDir) {
    if (!dataDir || typeof dataDir !== 'string') return;
    const nextFile = resolveAnalyticsFilePath(dataDir);
    if (nextFile !== this.analyticsFile) {
      this.cancelPendingSave();
      this.analyticsFile = nextFile;
      this.data = this.loadData();
    }
  }

  async initMongoSync() {
    try {
      if (Analytics && (Analytics.db?.readyState === 1 || mongoose.connection.readyState === 1)) {
        const doc = await Analytics.findOne({ key: 'main_analytics' }).lean();
        if (doc && doc.data && typeof doc.data === 'object') {
          this.data = normalizeAnalyticsData(doc.data);
        } else {
          await Analytics.findOneAndUpdate(
            { key: 'main_analytics' },
            { $set: { key: 'main_analytics', data: this.data } },
            { upsert: true, new: true }
          );
        }
      }
    } catch (_err) {
      // Graceful fallback to local cache when Mongo is unavailable
    }
  }

  loadData() {
    const filePath = this.analyticsFile || resolveAnalyticsFilePath();
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        return normalizeAnalyticsData(JSON.parse(raw));
      }
    } catch (e) {
      console.error('[AnalyticsService] Error reading analytics file, starting cleanly at zero:', e.message);
    }

    return createEmptyAnalytics();
  }

  async persistNow() {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }

    const filePath = this.analyticsFile || resolveAnalyticsFilePath();
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('[AnalyticsService] Failed to persist analytics.json:', err.message);
    }

    try {
      if (Analytics && (Analytics.db?.readyState === 1 || mongoose.connection.readyState === 1)) {
        await Analytics.findOneAndUpdate(
          { key: 'main_analytics' },
          { $set: { key: 'main_analytics', data: this.data } },
          { upsert: true, new: true }
        );
      }
    } catch (_mongoErr) {
      // Non-fatal in local/test runs without active DB connection
    }
  }

  scheduleSave() {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      this.persistNow();
    }, 1500);
    if (typeof this.saveTimeout.unref === 'function') {
      this.saveTimeout.unref();
    }
  }

  cancelPendingSave() {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }
  }

  recordEvent({
    type,
    path: rawPath = '/',
    title = '',
    referrer = '',
    country = 'Unknown',
    city = '',
    userAgent = '',
    ip = '',
    visitorId = '',
    host = '',
    projectSlug = '',
    projectTitle = '',
    invalidProject = false
  } = {}) {
    const requestedType = typeof type === 'string' && type.trim() ? type.trim() : 'page_view';
    if (!PAGE_VIEW_TYPES.has(requestedType) && !ACTION_EVENT_TYPES.has(requestedType)) {
      return { ignored: true, reason: 'unknown_event_type' };
    }

    const cleanPath = (typeof rawPath === 'string' && rawPath.trim() ? rawPath.trim() : '/')
      .split('?')[0]
      .split('#')[0] || '/';

    if (isIgnoredRoute(cleanPath)) {
      return { ignored: true, reason: 'admin_route' };
    }

    if (invalidProject) {
      return { ignored: true, reason: 'invalid_project' };
    }

    const normalizedType = requestedType === 'pageview' ? 'page_view' : requestedType;
    const isPageView = PAGE_VIEW_TYPES.has(normalizedType);
    const today = new Date().toISOString().slice(0, 10);

    if (isPageView) {
      this.data.totalPageViews = (this.data.totalPageViews || 0) + 1;
      if (!this.data.dailyViews) this.data.dailyViews = {};
      this.data.dailyViews[today] = (this.data.dailyViews[today] || 0) + 1;

      const visitorHash = computeVisitorHash(visitorId, ip, userAgent);
      if (visitorHash) {
        if (!Array.isArray(this.data.visitorHashes)) this.data.visitorHashes = [];
        if (!this.data.visitorHashes.includes(visitorHash)) {
          this.data.visitorHashes.push(visitorHash);
          if (this.data.visitorHashes.length > MAX_VISITOR_HASHES) {
            this.data.visitorHashes = this.data.visitorHashes.slice(-MAX_VISITOR_HASHES);
          }
          this.data.uniqueVisitors = (this.data.uniqueVisitors || 0) + 1;
        }
      }

      const { device, browser } = parseDeviceAndBrowser(userAgent);
      if (device) {
        if (!this.data.devices) this.data.devices = { desktop: 0, mobile: 0, tablet: 0 };
        this.data.devices[device] = (this.data.devices[device] || 0) + 1;
      }
      if (browser) {
        if (!this.data.browsers) this.data.browsers = {};
        this.data.browsers[browser] = (this.data.browsers[browser] || 0) + 1;
      }
    } else if (normalizedType === 'resume_download') {
      this.data.resumeDownloads = (this.data.resumeDownloads || 0) + 1;
    } else if (normalizedType === 'cli_launch') {
      this.data.cliLaunches = (this.data.cliLaunches || 0) + 1;
    } else if (normalizedType === 'api_sandbox') {
      this.data.apiSandboxExecutions = (this.data.apiSandboxExecutions || 0) + 1;
    } else if (normalizedType === 'chat_query') {
      this.data.chatQueries = (this.data.chatQueries || 0) + 1;
    }

    const { bucket: refBucket, label: refLabel } = isPageView
      ? classifyReferrer(referrer, host)
      : { bucket: '', label: 'Direct' };

    if (isPageView && refBucket) {
      if (!this.data.referrers) this.data.referrers = {};
      this.data.referrers[refBucket] = (this.data.referrers[refBucket] || 0) + 1;
    }

    let resolvedTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : cleanPath;

    if (normalizedType === 'project_view') {
      const slug =
        (typeof projectSlug === 'string' && projectSlug.trim()) ||
        (cleanPath.startsWith('/projects/') ? cleanPath.replace('/projects/', '').split('/')[0] : '');

      if (slug) {
        const displayTitle =
          typeof projectTitle === 'string' && projectTitle.trim() ? projectTitle.trim() : resolvedTitle || slug;
        resolvedTitle = displayTitle;
        if (!this.data.topProjects) this.data.topProjects = {};
        if (!this.data.topProjects[slug]) {
          this.data.topProjects[slug] = { views: 0, title: displayTitle };
        }
        this.data.topProjects[slug].title = displayTitle;
        this.data.topProjects[slug].views = (this.data.topProjects[slug].views || 0) + 1;
      }
    }

    const event = {
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: normalizedType,
      path: cleanPath,
      title: resolvedTitle,
      referrer: refLabel,
      timestamp: new Date().toISOString(),
      country: typeof country === 'string' && country.trim() ? country.trim() : 'Unknown',
      city: typeof city === 'string' ? city.trim() : ''
    };

    if (!Array.isArray(this.data.recentEvents)) {
      this.data.recentEvents = [];
    }
    this.data.recentEvents.unshift(event);
    if (this.data.recentEvents.length > MAX_RECENT_EVENTS) {
      this.data.recentEvents = this.data.recentEvents.slice(0, MAX_RECENT_EVENTS);
    }

    this.scheduleSave();
    return event;
  }

  async reset() {
    this.cancelPendingSave();
    this.data = createEmptyAnalytics();
    await this.persistNow();
    return this.getSummary();
  }

  getSnapshot() {
    return JSON.parse(JSON.stringify(this.data));
  }

  restoreSnapshot(snapshot) {
    this.cancelPendingSave();
    this.data = normalizeAnalyticsData(snapshot);
  }

  getSummary() {
    const { visitorHashes: _hiddenVisitorHashes, ...publicSummary } = this.data;
    return {
      ...publicSummary,
      serverTime: new Date().toISOString()
    };
  }
}

module.exports = new AnalyticsService();
