const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sanitizeExternalUrl } = require('./security');

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,30}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'moderator',
  'mod',
  'owner',
  'staff',
  'superadmin',
  'webmaster',
  'host',
  'server',
  'security',
]);

class UserManager {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.usersFile = path.join(dataDir, 'users.json');
    this.settingsFile = path.join(dataDir, 'settings.json');
    this.secretFile = path.join(dataDir, 'auth-secret.key');
    fs.mkdirSync(dataDir, { recursive: true });

    this._dummyHash = this._hashPassword('__dummy_timing_pad__');
    this.secret = this._loadOrCreateSecret();
    this.settings = this._loadSettings();
    this.users = this._loadUsers();
    this._bootstrapAdmin();
  }

  _loadOrCreateSecret() {
    try {
      if (fs.existsSync(this.secretFile)) {
        const hex = fs.readFileSync(this.secretFile, 'utf8').trim();
        if (/^[0-9a-f]{64}$/i.test(hex)) {
          return Buffer.from(hex, 'hex');
        }
      }
    } catch (err) {
      console.error('[UserManager] Failed to load auth-secret.key:', err.message);
    }
    const buf = crypto.randomBytes(32);
    fs.writeFileSync(this.secretFile, buf.toString('hex'), 'utf8');
    return buf;
  }

  _loadSettings() {
    const defaults = {
      allowPublicRegister: true,
      defaultMaxSessions: 4,
      maxTotalSessionRamMb: 2048,
      maxAccountsPerIp: 2,
      ipAccountLimits: {},
      bannedIps: [],
      contact: {
        facebook: '',
        zalo: '',
        telegram: '',
        note: '',
      },
      announcement: {
        enabled: false,
        title: '',
        message: '',
        level: 'info',
        updatedAt: null,
      },
    };
    try {
      if (fs.existsSync(this.settingsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const rawContact = parsed.contact && typeof parsed.contact === 'object' ? parsed.contact : {};
          const safeUrl = (v) => {
            try { return sanitizeExternalUrl(v); } catch (_) { return ''; }
          };
          const cleanLimits = {};
          if (parsed.ipAccountLimits && typeof parsed.ipAccountLimits === 'object' && !Array.isArray(parsed.ipAccountLimits)) {
            for (const [rawIp, rawVal] of Object.entries(parsed.ipAccountLimits)) {
              const nip = normalizeIp(rawIp);
              if (!nip || rawVal === null || rawVal === undefined || rawVal === '') continue;
              cleanLimits[nip] = clampInt(rawVal, 0, 50, defaults.maxAccountsPerIp);
            }
          }
          const bannedSet = new Set();
          if (Array.isArray(parsed.bannedIps)) {
            for (const rawIp of parsed.bannedIps) {
              const nip = normalizeIp(rawIp);
              if (nip) bannedSet.add(nip);
            }
          }
          const normalized = {
            allowPublicRegister: parsed.allowPublicRegister !== false,
            defaultMaxSessions: clampInt(parsed.defaultMaxSessions, 1, 100, defaults.defaultMaxSessions),
            maxTotalSessionRamMb: clampInt(parsed.maxTotalSessionRamMb, 0, 65536, defaults.maxTotalSessionRamMb),
            maxAccountsPerIp: clampInt(parsed.maxAccountsPerIp, 0, 50, defaults.maxAccountsPerIp),
            ipAccountLimits: cleanLimits,
            bannedIps: Array.from(bannedSet),
            contact: {
              facebook: safeUrl(rawContact.facebook),
              zalo: safeUrl(rawContact.zalo),
              telegram: safeUrl(rawContact.telegram),
              note: String(rawContact.note || '').trim().slice(0, 240),
            },
            announcement: normalizeAnnouncement(parsed.announcement, defaults.announcement),
          };
          if (
            parsed.maxTotalSessionRamMb === undefined ||
            parsed.maxAccountsPerIp === undefined ||
            !parsed.ipAccountLimits ||
            !Array.isArray(parsed.bannedIps) ||
            !parsed.contact ||
            !parsed.announcement ||
            'minFreeRamMb' in parsed ||
            'maxRamUsagePercent' in parsed
          ) {
            fs.writeFileSync(this.settingsFile, JSON.stringify(normalized, null, 2), 'utf8');
          }
          return normalized;
        }
      }
    } catch (err) {
      console.error('[UserManager] Failed to load settings.json:', err.message);
    }
    fs.writeFileSync(this.settingsFile, JSON.stringify(defaults, null, 2), 'utf8');
    return defaults;
  }

  _saveSettings() {
    fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2), 'utf8');
  }

  _loadUsers() {
    try {
      if (fs.existsSync(this.usersFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.usersFile, 'utf8'));
        if (Array.isArray(parsed)) {
          return parsed.filter((u) => u && u.id && u.username && u.passwordHash);
        }
      }
    } catch (err) {
      console.error('[UserManager] Failed to load users.json:', err.message);
    }
    return [];
  }

  _saveUsers() {
    fs.writeFileSync(this.usersFile, JSON.stringify(this.users, null, 2), 'utf8');
  }

  _hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  _verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const actualBuf = crypto.scryptSync(String(password), salt, 64);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (actualBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(actualBuf, expectedBuf);
    } catch (_) {
      return false;
    }
  }

  _bootstrapAdmin() {
    const hasAdmin = this.users.some((u) => u.role === 'admin');
    if (hasAdmin) return;

    const envPass = (process.env.ADMIN_PASSWORD || process.env.WEB_PASSWORD || '').trim();
    const initialPass = envPass || 'admin123';
    const adminRec = {
      id: 'usr_admin',
      username: 'admin',
      role: 'admin',
      maxSessions: 50,
      allowCustomPerf: true,
      disabled: false,
      tokenVersion: 1,
      mustChangePassword: !envPass,
      passwordHash: this._hashPassword(initialPass),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    this.users.unshift(adminRec);
    this._saveUsers();
    if (!envPass) {
      console.log('[UserManager] Tạo tài khoản quản trị mặc định: admin / admin123 (hãy đổi mật khẩu ngay!)');
    } else {
      console.log('[UserManager] Tạo tài khoản quản trị mặc định: admin (dùng mật khẩu từ ENV)');
    }
  }

  getSettings() {
    return {
      ...this.settings,
      ipAccountLimits: { ...(this.settings.ipAccountLimits || {}) },
      bannedIps: [...(this.settings.bannedIps || [])],
      contact: { ...(this.settings.contact || { facebook: '', zalo: '', telegram: '', note: '' }) },
      announcement: { ...(this.settings.announcement || { enabled: false, title: '', message: '', level: 'info', updatedAt: null }) },
    };
  }

  updateSettings(patch = {}) {
    if (patch.contact !== undefined && patch.contact && typeof patch.contact === 'object') {
      const prev = this.settings.contact || { facebook: '', zalo: '', telegram: '', note: '' };
      const nextContact = {
        facebook: patch.contact.facebook !== undefined ? sanitizeExternalUrl(patch.contact.facebook) : prev.facebook,
        zalo: patch.contact.zalo !== undefined ? sanitizeExternalUrl(patch.contact.zalo) : prev.zalo,
        telegram: patch.contact.telegram !== undefined ? sanitizeExternalUrl(patch.contact.telegram) : prev.telegram,
        note: patch.contact.note !== undefined ? String(patch.contact.note || '').trim().slice(0, 240) : prev.note,
      };
      this.settings.contact = nextContact;
    }
    if (patch.announcement !== undefined && patch.announcement && typeof patch.announcement === 'object') {
      const prev = this.settings.announcement || { enabled: false, title: '', message: '', level: 'info', updatedAt: null };
      const nextAnn = normalizeAnnouncement(
        {
          enabled: patch.announcement.enabled !== undefined ? patch.announcement.enabled : prev.enabled,
          title: patch.announcement.title !== undefined ? patch.announcement.title : prev.title,
          message: patch.announcement.message !== undefined ? patch.announcement.message : prev.message,
          level: patch.announcement.level !== undefined ? patch.announcement.level : prev.level,
          updatedAt: new Date().toISOString(),
        },
        prev
      );
      this.settings.announcement = nextAnn;
    }
    if (patch.allowPublicRegister !== undefined) {
      this.settings.allowPublicRegister = Boolean(patch.allowPublicRegister);
    }
    if (patch.defaultMaxSessions !== undefined) {
      this.settings.defaultMaxSessions = clampInt(patch.defaultMaxSessions, 1, 100, this.settings.defaultMaxSessions);
    }
    if (patch.maxTotalSessionRamMb !== undefined) {
      this.settings.maxTotalSessionRamMb = clampInt(patch.maxTotalSessionRamMb, 0, 65536, this.settings.maxTotalSessionRamMb);
    }
    if (patch.maxAccountsPerIp !== undefined) {
      this.settings.maxAccountsPerIp = clampInt(patch.maxAccountsPerIp, 0, 50, this.settings.maxAccountsPerIp);
    }
    this._saveSettings();
    return this.getSettings();
  }

  sanitizeUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      username: u.username,
      role: u.role,
      maxSessions: u.maxSessions,
      allowCustomPerf: u.role === 'admin' ? true : Boolean(u.allowCustomPerf),
      disabled: Boolean(u.disabled),
      mustChangePassword: Boolean(u.mustChangePassword),
      registeredIp: u.registeredIp || null,
      lastLoginIp: u.lastLoginIp || null,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt || null,
    };
  }

  isIpBanned(ip) {
    const cleanIp = normalizeIp(ip);
    if (!cleanIp) return false;
    return Array.isArray(this.settings.bannedIps) && this.settings.bannedIps.includes(cleanIp);
  }

  getIpRegistrationStatus(ip) {
    const cleanIp = normalizeIp(ip);
    const defaultLimit = clampInt(this.settings.maxAccountsPerIp, 0, 50, 2);
    const limitsMap = this.settings.ipAccountLimits || {};
    const customLimit = cleanIp && Object.prototype.hasOwnProperty.call(limitsMap, cleanIp)
      ? clampInt(limitsMap[cleanIp], 0, 50, defaultLimit)
      : null;
    const limit = customLimit !== null ? customLimit : defaultLimit;
    const banned = cleanIp ? this.isIpBanned(cleanIp) : false;
    const matched = cleanIp
      ? this.users.filter((u) => u.role !== 'admin' && normalizeIp(u.registeredIp) === cleanIp)
      : [];
    const usernames = matched.map((u) => u.username);
    const count = usernames.length;
    const canRegister = !banned && (limit === 0 || count < limit);
    return {
      ip: cleanIp || 'unknown',
      count,
      usernames,
      defaultLimit,
      customLimit,
      limit,
      banned,
      canRegister,
    };
  }

  listTrackedIps() {
    const ipSet = new Set();
    for (const u of this.users) {
      const regIp = normalizeIp(u.registeredIp);
      const loginIp = normalizeIp(u.lastLoginIp);
      if (regIp) ipSet.add(regIp);
      if (loginIp) ipSet.add(loginIp);
    }
    const limitsMap = this.settings.ipAccountLimits || {};
    for (const ip of Object.keys(limitsMap)) {
      const cleanIp = normalizeIp(ip);
      if (cleanIp) ipSet.add(cleanIp);
    }
    const bannedSet = new Set(Array.isArray(this.settings.bannedIps) ? this.settings.bannedIps : []);
    for (const ip of bannedSet) {
      const cleanIp = normalizeIp(ip);
      if (cleanIp) ipSet.add(cleanIp);
    }

    const defaultLimit = clampInt(this.settings.maxAccountsPerIp, 0, 50, 2);
    const list = [];
    for (const ip of ipSet) {
      const registeredUsers = this.users
        .filter((u) => u.role !== 'admin' && normalizeIp(u.registeredIp) === ip)
        .map((u) => u.username);
      const lastLoginUsers = this.users
        .filter((u) => normalizeIp(u.lastLoginIp) === ip)
        .map((u) => u.username);
      const customLimit = Object.prototype.hasOwnProperty.call(limitsMap, ip)
        ? clampInt(limitsMap[ip], 0, 50, defaultLimit)
        : null;
      const effectiveLimit = customLimit !== null ? customLimit : defaultLimit;
      list.push({
        ip,
        registeredCount: registeredUsers.length,
        registeredUsers,
        lastLoginUsers,
        defaultLimit,
        customLimit,
        effectiveLimit,
        banned: bannedSet.has(ip),
      });
    }

    list.sort((a, b) => {
      if (b.banned !== a.banned) return Number(b.banned) - Number(a.banned);
      if (b.registeredCount !== a.registeredCount) return b.registeredCount - a.registeredCount;
      return a.ip.localeCompare(b.ip);
    });
    return list;
  }

  setIpPolicy(ip, { maxAccounts, banned, resetCustom } = {}) {
    const cleanIp = normalizeIp(ip);
    if (!cleanIp) {
      throw new Error('Địa chỉ IP không hợp lệ');
    }
    if (!this.settings.ipAccountLimits || typeof this.settings.ipAccountLimits !== 'object') {
      this.settings.ipAccountLimits = {};
    }
    if (!Array.isArray(this.settings.bannedIps)) {
      this.settings.bannedIps = [];
    }

    if (resetCustom === true || maxAccounts === null || maxAccounts === '') {
      delete this.settings.ipAccountLimits[cleanIp];
    } else if (maxAccounts !== undefined) {
      this.settings.ipAccountLimits[cleanIp] = clampInt(maxAccounts, 0, 50, this.settings.maxAccountsPerIp);
    }

    if (banned !== undefined) {
      const nextBanned = Boolean(banned);
      const idx = this.settings.bannedIps.indexOf(cleanIp);
      if (nextBanned && idx === -1) {
        this.settings.bannedIps.push(cleanIp);
      } else if (!nextBanned && idx !== -1) {
        this.settings.bannedIps.splice(idx, 1);
      }
    }

    this._saveSettings();
    return this.listTrackedIps();
  }

  listUsers() {
    return this.users.map((u) => this.sanitizeUser(u));
  }

  getUserById(id) {
    const found = this.users.find((u) => u.id === id);
    return found ? this.sanitizeUser(found) : null;
  }

  getUserByUsername(username) {
    const target = String(username || '').trim().toLowerCase();
    if (!target) return null;
    const found = this.users.find((u) => u.username.toLowerCase() === target);
    return found ? this.sanitizeUser(found) : null;
  }

  isAdminUsername(username) {
    const clean = String(username || '').trim().toLowerCase();
    if (!clean) return false;
    if (RESERVED_USERNAMES.has(canonicalUsername(clean))) return true;
    return this.users.some((u) => u.role === 'admin' && u.username.toLowerCase() === clean);
  }

  createUser({ username, password, role = 'user', maxSessions, allowCustomPerf = false, registeredIp = null } = {}) {
    const cleanName = String(username || '').trim();
    const canon = canonicalUsername(cleanName);
    if (!USERNAME_RE.test(cleanName) || canon.length < 3) {
      throw new Error('Tên đăng nhập phải dài 3–30 ký tự (chữ, số, ., _, -)');
    }
    const passStr = validatePasswordStrength(password, 'Mật khẩu');
    const cleanRole = role === 'admin' ? 'admin' : 'user';
    if (cleanRole !== 'admin' && RESERVED_USERNAMES.has(canon)) {
      throw new Error('Tên đăng nhập này thuộc hệ thống, không được phép sử dụng');
    }
    if (
      this.users.some(
        (u) => u.username.toLowerCase() === cleanName.toLowerCase() || canonicalUsername(u.username) === canon
      )
    ) {
      throw new Error('Tên đăng nhập đã tồn tại hoặc quá giống tài khoản khác');
    }
    const limit = clampInt(
      maxSessions,
      1,
      200,
      cleanRole === 'admin' ? 50 : this.settings.defaultMaxSessions
    );
    const cleanIp = normalizeIp(registeredIp) || null;
    const rec = {
      id: `usr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      username: cleanName,
      role: cleanRole,
      maxSessions: limit,
      allowCustomPerf: cleanRole === 'admin' ? true : Boolean(allowCustomPerf),
      disabled: false,
      tokenVersion: 1,
      mustChangePassword: false,
      passwordHash: this._hashPassword(passStr),
      registeredIp: cleanIp,
      lastLoginIp: cleanIp,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    this.users.push(rec);
    this._saveUsers();
    return this.sanitizeUser(rec);
  }

  authenticate(username, password, clientIp = null) {
    const cleanName = String(username || '').trim().toLowerCase();
    const passStr = String(password || '');
    const user = this.users.find((u) => u.username.toLowerCase() === cleanName);
    if (!user) {
      this._verifyPassword(passStr, this._dummyHash);
      throw new Error('Sai tên đăng nhập hoặc mật khẩu');
    }
    if (!this._verifyPassword(passStr, user.passwordHash)) {
      throw new Error('Sai tên đăng nhập hoặc mật khẩu');
    }
    if (user.disabled) {
      throw new Error('Tài khoản này đang bị khóa');
    }
    if (user.role !== 'admin' && this.isIpBanned(clientIp)) {
      const err = new Error('IP của bạn đang bị quản trị viên chặn truy cập');
      err.statusCode = 403;
      throw err;
    }
    user.lastLoginAt = new Date().toISOString();
    const cleanIp = normalizeIp(clientIp);
    if (cleanIp) {
      user.lastLoginIp = cleanIp;
    }
    this._saveUsers();
    return this.sanitizeUser(user);
  }

  changeUsername(userId, newUsername, currentPassword) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error('Không tìm thấy tài khoản');
    }
    if (!this._verifyPassword(String(currentPassword || ''), user.passwordHash)) {
      throw new Error('Mật khẩu hiện tại không đúng');
    }
    const cleanName = String(newUsername || '').trim();
    const canon = canonicalUsername(cleanName);
    if (!USERNAME_RE.test(cleanName) || canon.length < 3) {
      throw new Error('Tên đăng nhập mới phải dài 3–30 ký tự (chữ, số, ., _, -)');
    }
    if (user.role !== 'admin' && RESERVED_USERNAMES.has(canon)) {
      throw new Error('Tên đăng nhập này thuộc hệ thống, không được phép sử dụng');
    }
    if (
      this.users.some(
        (u) =>
          u.id !== user.id &&
          (u.username.toLowerCase() === cleanName.toLowerCase() || canonicalUsername(u.username) === canon)
      )
    ) {
      throw new Error('Tên đăng nhập đã tồn tại hoặc quá giống tài khoản khác');
    }
    user.username = cleanName;
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    this._saveUsers();
    return this.sanitizeUser(user);
  }

  changePassword(userId, oldPassword, newPassword, { force = false } = {}) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error('Không tìm thấy tài khoản');
    }
    const nextPass = validatePasswordStrength(newPassword, 'Mật khẩu mới');
    if (!force && !this._verifyPassword(String(oldPassword || ''), user.passwordHash)) {
      throw new Error('Mật khẩu cũ không đúng');
    }
    user.passwordHash = this._hashPassword(nextPass);
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    user.mustChangePassword = false;
    this._saveUsers();
    return this.sanitizeUser(user);
  }

  updateUser(userId, { maxSessions, disabled, allowCustomPerf } = {}) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error('Không tìm thấy tài khoản');
    }
    if (maxSessions !== undefined) {
      user.maxSessions = clampInt(maxSessions, 1, 200, user.maxSessions);
    }
    if (allowCustomPerf !== undefined && user.role !== 'admin') {
      user.allowCustomPerf = Boolean(allowCustomPerf);
    }
    if (disabled !== undefined) {
      const nextDisabled = Boolean(disabled);
      if (nextDisabled) {
        if (user.id === 'usr_admin') {
          throw new Error('Không thể khóa tài khoản quản trị chính (admin)');
        }
        if (user.role === 'admin') {
          const activeAdmins = this.users.filter((u) => u.role === 'admin' && !u.disabled && u.id !== user.id);
          if (activeAdmins.length === 0) {
            throw new Error('Không thể khóa tài khoản quản trị cuối cùng');
          }
        }
        if (!user.disabled) {
          user.tokenVersion = (user.tokenVersion || 1) + 1;
        }
      }
      user.disabled = nextDisabled;
    }
    this._saveUsers();
    return this.sanitizeUser(user);
  }

  deleteUser(userId, actorId = null) {
    if (userId === 'usr_admin') {
      throw new Error('Không thể xóa tài khoản admin chính');
    }
    if (actorId && userId === actorId) {
      throw new Error('Không thể tự xóa tài khoản đang đăng nhập');
    }
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      return false;
    }
    this.users.splice(idx, 1);
    this._saveUsers();
    return true;
  }

  createAuthToken(user) {
    const rec = this.users.find((u) => u.id === (user && user.id));
    if (!rec) {
      throw new Error('Không tìm thấy tài khoản để tạo token');
    }
    const rawPayload = `${rec.id}.${rec.tokenVersion || 1}.${Date.now()}`;
    const payloadB64 = Buffer.from(rawPayload, 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret).update(payloadB64).digest('base64url');
    return `${payloadB64}.${sig}`;
  }

  verifyAuthToken(token) {
    if (!token || typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const payloadB64 = token.slice(0, dot);
    const sigB64 = token.slice(dot + 1);
    if (!payloadB64 || !sigB64) return null;
    try {
      const expectedSig = crypto.createHmac('sha256', this.secret).update(payloadB64).digest();
      const actualSig = Buffer.from(sigB64, 'base64url');
      if (actualSig.length !== expectedSig.length) return null;
      if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;

      const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
      const parts = decoded.split('.');
      if (parts.length < 3) return null;
      const userId = parts[0];
      const tokenVer = Number(parts[1]);
      const user = this.users.find((u) => u.id === userId);
      if (!user || user.disabled) return null;
      if ((user.tokenVersion || 1) !== tokenVer) return null;
      return this.sanitizeUser(user);
    } catch (_) {
      return null;
    }
  }
}

function validatePasswordStrength(password, label = 'Mật khẩu') {
  const passStr = String(password || '');
  if (passStr.length < 6 || passStr.length > 128) {
    throw new Error(`${label} phải dài từ 6 đến 128 ký tự`);
  }
  if (!/[a-zA-Z]/.test(passStr) || !/\d/.test(passStr)) {
    throw new Error(`${label} phải bao gồm cả chữ cái (a-z) và chữ số (0-9)`);
  }
  return passStr;
}

function normalizeIp(raw) {
  let clean = String(raw || '').trim().replace(/^::ffff:/i, '');
  if (!clean || !/^[0-9a-fA-F:.\-]{1,64}$/.test(clean)) {
    return '';
  }
  return clean.toLowerCase();
}

function canonicalUsername(name) {
  return String(name || '').trim().toLowerCase().replace(/[._-]+/g, '');
}

const ANNOUNCEMENT_LEVELS = new Set(['info', 'warning', 'danger', 'success']);

function normalizeAnnouncement(raw, prev = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const level = ANNOUNCEMENT_LEVELS.has(src.level) ? src.level : 'info';
  return {
    enabled: Boolean(src.enabled),
    title: String(src.title || '').trim().slice(0, 100),
    message: String(src.message || '').trim().slice(0, 1000),
    level,
    updatedAt: src.updatedAt || (prev && prev.updatedAt) || null,
  };
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

module.exports = UserManager;
