const MAX_TRACKED_KEYS = 10000;

function isLoopbackAddress(addr) {
  if (!addr) return false;
  const clean = String(addr).trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

function getClientIp(req) {
  const remoteAddr = (req && req.socket && req.socket.remoteAddress) || '';
  const trustForwarded = process.env.TRUST_PROXY === 'true' || isLoopbackAddress(remoteAddr);

  if (trustForwarded && req && req.headers) {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return cfIp.trim().slice(0, 64);
    }
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const first = xff.split(',')[0].trim();
      if (first) return first.slice(0, 64);
    }
  }

  return String(remoteAddr || 'unknown').replace(/^::ffff:/i, '').slice(0, 64);
}

class RateLimiter {
  constructor() {
    this.store = new Map();
    this.gcTimer = setInterval(() => this._gc(), 2 * 60 * 1000);
    if (typeof this.gcTimer.unref === 'function') {
      this.gcTimer.unref();
    }
  }

  _gc() {
    const now = Date.now();
    for (const [k, entry] of this.store.entries()) {
      const latestHit = entry.hits.length > 0 ? entry.hits[entry.hits.length - 1] : 0;
      const maxWindow = entry.windowMs || 60 * 60 * 1000;
      if (entry.blockedUntil <= now && now - latestHit > maxWindow) {
        this.store.delete(k);
      }
    }
  }

  _getEntry(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.blockedUntil && entry.blockedUntil <= Date.now()) {
      entry.blockedUntil = 0;
      entry.reason = '';
    }
    return entry;
  }

  _ensureEntry(key, windowMs) {
    let entry = this._getEntry(key);
    if (entry) {
      entry.windowMs = Math.max(entry.windowMs || 0, windowMs || 0);
      return entry;
    }
    if (this.store.size >= MAX_TRACKED_KEYS) {
      this._gc();
      if (this.store.size >= MAX_TRACKED_KEYS) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
    }
    entry = { hits: [], blockedUntil: 0, reason: '', windowMs: windowMs || 60000 };
    this.store.set(key, entry);
    return entry;
  }

  check(key, { max, windowMs }) {
    const now = Date.now();
    const entry = this._getEntry(key);
    if (!entry) {
      return { allowed: true, remaining: max, retryAfterSec: 0, reason: '' };
    }
    if (entry.blockedUntil > now) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
        reason: entry.reason || 'Quá nhiều yêu cầu',
      };
    }
    entry.hits = entry.hits.filter((ts) => now - ts < windowMs);
    if (entry.hits.length >= max) {
      const retryMs = entry.hits.length > 0 ? Math.max(1000, entry.hits[0] + windowMs - now) : windowMs;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryMs / 1000),
        reason: entry.reason || 'Quá nhiều yêu cầu',
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, max - entry.hits.length),
      retryAfterSec: 0,
      reason: '',
    };
  }

  consume(key, { max, windowMs, blockMs = 0, reason = '' }) {
    const now = Date.now();
    const entry = this._ensureEntry(key, windowMs);
    if (entry.blockedUntil > now) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
        reason: entry.reason || reason,
      };
    }
    entry.hits = entry.hits.filter((ts) => now - ts < windowMs);
    if (entry.hits.length >= max) {
      if (blockMs > 0) {
        entry.blockedUntil = now + blockMs;
        entry.reason = reason || 'Vượt ngưỡng yêu cầu';
      }
      const waitMs = blockMs > 0
        ? blockMs
        : (entry.hits.length > 0 ? Math.max(1000, entry.hits[0] + windowMs - now) : windowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)),
        reason: entry.reason || reason,
      };
    }
    entry.hits.push(now);
    return {
      allowed: true,
      remaining: Math.max(0, max - entry.hits.length),
      retryAfterSec: 0,
      reason: '',
    };
  }

  recordFailure(key, { max, windowMs, blockMs, reason = '' }) {
    const now = Date.now();
    const entry = this._ensureEntry(key, Math.max(windowMs, blockMs || 0));
    entry.hits = entry.hits.filter((ts) => now - ts < windowMs);
    entry.hits.push(now);
    if (entry.hits.length >= max) {
      const duration = blockMs || windowMs;
      entry.blockedUntil = Math.max(entry.blockedUntil, now + duration);
      entry.reason = reason || 'Thử sai quá nhiều lần';
      return {
        blocked: true,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
        count: entry.hits.length,
      };
    }
    return {
      blocked: false,
      remaining: Math.max(0, max - entry.hits.length),
      retryAfterSec: 0,
      count: entry.hits.length,
    };
  }

  reset(key) {
    this.store.delete(key);
  }

  listBlocked() {
    const now = Date.now();
    const out = [];
    for (const [key, entry] of this.store.entries()) {
      if (entry.blockedUntil > now) {
        out.push({
          key,
          retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
          reason: entry.reason || 'Tạm khóa bảo mật',
        });
      }
    }
    return out;
  }

  unblock(key) {
    if (!key) return false;
    return this.store.delete(String(key));
  }

  unblockAll() {
    let count = 0;
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (entry.blockedUntil > now) {
        count += 1;
      }
      this.store.delete(key);
    }
    return count;
  }
}

function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'"
  );
  next();
}

function normalizeHost(raw) {
  return String(raw || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:(80|443)$/, '');
}

function csrfOriginGuard(req, res, next) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const origin = req.headers.origin;
  if (!origin) {
    return next();
  }
  try {
    const parsed = new URL(origin);
    const originHost = normalizeHost(parsed.host);
    const allowedHosts = new Set();
    const reqHost = normalizeHost(req.headers.host);
    if (reqHost) allowedHosts.add(reqHost);

    const remoteAddr = (req.socket && req.socket.remoteAddress) || '';
    const trustProxy = process.env.TRUST_PROXY === 'true' || isLoopbackAddress(remoteAddr);
    if (trustProxy && req.headers['x-forwarded-host']) {
      const fwdHost = normalizeHost(req.headers['x-forwarded-host']);
      if (fwdHost) allowedHosts.add(fwdHost);
    }

    if (!originHost || !allowedHosts.has(originHost)) {
      return res.status(403).json({ error: 'Yêu cầu bị từ chối (Origin không hợp lệ)' });
    }
  } catch (_) {
    return res.status(403).json({ error: 'Yêu cầu bị từ chối (Origin không hợp lệ)' });
  }
  return next();
}

function sanitizeExternalUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/[\u0000-\u001f]/.test(trimmed)) {
    throw new Error('Link liên hệ chứa ký tự không hợp lệ');
  }
  if (/^(javascript|data|vbscript|file|about):/i.test(trimmed)) {
    throw new Error('Link liên hệ không an toàn (chỉ hỗ trợ http:// hoặc https://)');
  }
  const normalized = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (normalized.length > 300) {
    throw new Error('Link liên hệ quá dài (tối đa 300 ký tự)');
  }
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch (_) {
    throw new Error('Link liên hệ không đúng định dạng URL');
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
    throw new Error('Link liên hệ không hợp lệ (chỉ hỗ trợ http:// hoặc https://)');
  }
  return parsed.toString();
}

const POLICIES = {
  globalApi: { max: 180, windowMs: 60 * 1000, blockMs: 60 * 1000, reason: 'Gửi quá nhiều request lên máy chủ' },
  loginIp: { max: 5, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000, reason: 'Đăng nhập sai quá 5 lần' },
  loginAdminIp: { max: 5, windowMs: 15 * 60 * 1000, blockMs: 30 * 60 * 1000, reason: 'Thử đăng nhập tài khoản quản trị sai quá nhiều lần' },
  loginTarget: { max: 5, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000, reason: 'Thử sai tài khoản quá 5 lần' },
  registerIp: { max: 3, windowMs: 60 * 60 * 1000, blockMs: 60 * 60 * 1000, reason: 'Đăng ký quá nhiều tài khoản từ cùng một IP' },
  changePassIp: { max: 5, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000, reason: 'Thử đổi mật khẩu quá nhiều lần' },
  heavyIp: { max: 12, windowMs: 5 * 60 * 1000, blockMs: 5 * 60 * 1000, reason: 'Thao tác upload/kiểm tra proxy quá nhanh' },
  maxWsPerIp: 15,
  maxWsMsgPerSec: 60,
};

module.exports = {
  isLoopbackAddress,
  getClientIp,
  RateLimiter,
  securityHeadersMiddleware,
  csrfOriginGuard,
  sanitizeExternalUrl,
  POLICIES,
};
