const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ONLINE_TTL_MS = 5 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 2000;
const MAX_SEEN_HASHES = 25000;
const MAX_DAILY_UNIQUE = 10000;
const MAX_DAILY_DAYS = 30;

function getVnDateString(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (_) {
    return new Date(date.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

function hashIp(ip) {
  const clean = String(ip || 'unknown').trim().replace(/^::ffff:/i, '').toLowerCase() || 'unknown';
  return crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12);
}

class VisitTracker {
  constructor(dataDir) {
    this.visitsFile = path.join(dataDir, 'visits.json');
    fs.mkdirSync(dataDir, { recursive: true });
    this.onlineMap = new Map();
    this._saveTimer = null;
    this.data = this._load();
    this.seenSet = new Set(this.data.seenHashes);
  }

  _defaultData() {
    return {
      totalViews: 0,
      totalUnique: 0,
      startedAt: new Date().toISOString(),
      seenHashes: [],
      daily: {},
    };
  }

  _load() {
    try {
      if (fs.existsSync(this.visitsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.visitsFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const seenHashes = Array.isArray(parsed.seenHashes)
            ? parsed.seenHashes.filter((h) => typeof h === 'string').slice(-MAX_SEEN_HASHES)
            : [];
          const cleanDaily = {};
          if (parsed.daily && typeof parsed.daily === 'object') {
            const keys = Object.keys(parsed.daily).sort().slice(-MAX_DAILY_DAYS);
            for (const k of keys) {
              const d = parsed.daily[k];
              if (!d || typeof d !== 'object') continue;
              const uHashes = Array.isArray(d.uniqueHashes)
                ? d.uniqueHashes.filter((h) => typeof h === 'string').slice(-MAX_DAILY_UNIQUE)
                : [];
              cleanDaily[k] = {
                views: Math.max(0, Number(d.views) || 0),
                uniqueCount: Math.max(Number(d.uniqueCount) || 0, uHashes.length),
                uniqueHashes: uHashes,
              };
            }
          }
          return {
            totalViews: Math.max(0, Number(parsed.totalViews) || 0),
            totalUnique: Math.max(Number(parsed.totalUnique) || 0, seenHashes.length),
            startedAt: typeof parsed.startedAt === 'string' && parsed.startedAt ? parsed.startedAt : new Date().toISOString(),
            seenHashes,
            daily: cleanDaily,
          };
        }
      }
    } catch (err) {
      console.error('[VisitTracker] Failed to load visits.json:', err.message);
    }
    const fresh = this._defaultData();
    try {
      fs.writeFileSync(this.visitsFile, JSON.stringify(fresh, null, 2), 'utf8');
    } catch (_) {}
    return fresh;
  }

  _pruneOnline(now = Date.now()) {
    for (const [h, ts] of this.onlineMap.entries()) {
      if (now - ts > ONLINE_TTL_MS) {
        this.onlineMap.delete(h);
      }
    }
  }

  _pruneDaily() {
    const keys = Object.keys(this.data.daily).sort();
    if (keys.length > MAX_DAILY_DAYS) {
      const removeCount = keys.length - MAX_DAILY_DAYS;
      for (let i = 0; i < removeCount; i++) {
        delete this.data.daily[keys[i]];
      }
    }
  }

  _scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, SAVE_DEBOUNCE_MS);
    if (typeof this._saveTimer.unref === 'function') {
      this._saveTimer.unref();
    }
  }

  flush() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      this._pruneDaily();
      fs.writeFileSync(this.visitsFile, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('[VisitTracker] Failed to save visits.json:', err.message);
    }
  }

  touchOnline(ip) {
    const now = Date.now();
    const h = hashIp(ip);
    this.onlineMap.set(h, now);
    this._pruneOnline(now);
  }

  recordPageView(ip, userAgent = '') {
    const h = hashIp(ip);
    const today = getVnDateString();
    this.touchOnline(ip);

    this.data.totalViews += 1;
    if (!this.seenSet.has(h)) {
      this.seenSet.add(h);
      this.data.seenHashes.push(h);
      this.data.totalUnique += 1;
      while (this.data.seenHashes.length > MAX_SEEN_HASHES) {
        const evicted = this.data.seenHashes.shift();
        this.seenSet.delete(evicted);
      }
    }

    if (!this.data.daily[today]) {
      this.data.daily[today] = { views: 0, uniqueCount: 0, uniqueHashes: [] };
      this._pruneDaily();
    }
    const dayRec = this.data.daily[today];
    dayRec.views += 1;
    if (!dayRec.uniqueHashes.includes(h)) {
      dayRec.uniqueCount = (dayRec.uniqueCount || 0) + 1;
      if (dayRec.uniqueHashes.length < MAX_DAILY_UNIQUE) {
        dayRec.uniqueHashes.push(h);
      }
    }

    this._scheduleSave();
  }

  getOnlineCount() {
    this._pruneOnline();
    return this.onlineMap.size;
  }

  getPublicSummary() {
    const today = getVnDateString();
    const dayRec = this.data.daily[today];
    return {
      totalViews: this.data.totalViews,
      todayViews: dayRec ? dayRec.views : 0,
      onlineNow: this.getOnlineCount(),
    };
  }

  getAdminStats() {
    const today = getVnDateString();
    const dayRec = this.data.daily[today];
    const recentKeys = Object.keys(this.data.daily).sort().reverse().slice(0, 7);
    const daily = recentKeys.map((date) => {
      const rec = this.data.daily[date];
      return {
        date,
        views: rec ? rec.views : 0,
        unique: rec ? Math.max(rec.uniqueCount || 0, Array.isArray(rec.uniqueHashes) ? rec.uniqueHashes.length : 0) : 0,
      };
    });

    return {
      totalViews: this.data.totalViews,
      todayViews: dayRec ? dayRec.views : 0,
      todayUnique: dayRec ? Math.max(dayRec.uniqueCount || 0, Array.isArray(dayRec.uniqueHashes) ? dayRec.uniqueHashes.length : 0) : 0,
      totalUnique: this.data.totalUnique,
      onlineNow: this.getOnlineCount(),
      startedAt: this.data.startedAt,
      daily,
    };
  }

  reset() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this.onlineMap.clear();
    this.data = this._defaultData();
    this.seenSet = new Set();
    this.flush();
    return this.getAdminStats();
  }
}

module.exports = VisitTracker;
