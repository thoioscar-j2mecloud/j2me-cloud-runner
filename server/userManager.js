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
      contact: {
        facebook: '',
        zalo: '',
        telegram: '',
        note: '',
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
          const normalized = {
            allowPublicRegister: parsed.allowPublicRegister !== false,
            defaultMaxSessions: clampInt(parsed.defaultMaxSessions, 1, 100, defaults.defaultMaxSessions),
            maxTotalSessionRamMb: clampInt(parsed.maxTotalSessionRamMb, 0, 65536, defaults.maxTotalSessionRamMb),
            contact: {
              facebook: safeUrl(rawContact.facebook),
              zalo: safeUrl(rawContact.zalo),
              telegram: safeUrl(rawContact.telegram),
              note: String(rawContact.note || '').trim().slice(0, 240),
            },
          };
          if (
            parsed.maxTotalSessionRamMb === undefined ||
            !parsed.contact ||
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
      contact: { ...(this.settings.contact || { facebook: '', zalo: '', telegram: '', note: '' }) },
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
    if (patch.allowPublicRegister !== undefined) {
      this.settings.allowPublicRegister = Boolean(patch.allowPublicRegister);
    }
    if (patch.defaultMaxSessions !== undefined) {
      this.settings.defaultMaxSessions = clampInt(patch.defaultMaxSessions, 1, 100, this.settings.defaultMaxSessions);
    }
    if (patch.maxTotalSessionRamMb !== undefined) {
      this.settings.maxTotalSessionRamMb = clampInt(patch.maxTotalSessionRamMb, 0, 65536, this.settings.maxTotalSessionRamMb);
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
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt || null,
    };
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

  createUser({ username, password, role = 'user', maxSessions, allowCustomPerf = false } = {}) {
    const cleanName = String(username || '').trim();
    const canon = canonicalUsername(cleanName);
    if (!USERNAME_RE.test(cleanName) || canon.length < 3) {
      throw new Error('Tên đăng nhập phải dài 3–30 ký tự (chữ, số, ., _, -)');
    }
    const passStr = String(password || '');
    if (passStr.length < 6 || passStr.length > 128) {
      throw new Error('Mật khẩu phải từ 6 đến 128 ký tự');
    }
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
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    this.users.push(rec);
    this._saveUsers();
    return this.sanitizeUser(rec);
  }

  authenticate(username, password) {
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
    user.lastLoginAt = new Date().toISOString();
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
    const nextPass = String(newPassword || '');
    if (nextPass.length < 6 || nextPass.length > 128) {
      throw new Error('Mật khẩu mới phải từ 6 đến 128 ký tự');
    }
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

function canonicalUsername(name) {
  return String(name || '').trim().toLowerCase().replace(/[._-]+/g, '');
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

module.exports = UserManager;
