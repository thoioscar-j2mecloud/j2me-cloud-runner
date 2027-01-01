const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const multer = require('multer');
const { WebSocketServer } = require('ws');

const UserManager = require('./userManager');
const JarManager = require('./jarManager');
const ProxyManager = require('./proxyManager');
const SessionManager = require('./sessionManager');
const VisitTracker = require('./visitTracker');
const {
  isLoopbackAddress,
  getClientIp,
  RateLimiter,
  securityHeadersMiddleware,
  csrfOriginGuard,
  POLICIES,
} = require('./security');

const MAX_PROXIES_PER_USER = 100;
const MAX_PRIVATE_JARS_PER_USER = 5;
const wsConnectionsByIp = new Map();

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOAD_TMP_DIR = path.join(DATA_DIR, 'tmp');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const JAVA_BRIDGE_BUILD = path.join(ROOT_DIR, 'java-bridge', 'build');
const FREEJ2ME_JAR = path.join(ROOT_DIR, 'java-bridge', 'lib', 'freej2me.jar');

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3080);
const ALLOW_DIRECT_IP = process.env.ALLOW_DIRECT_IP === 'true';
const AUTH_COOKIE_NAME = 'j2me_sid';
const LEGACY_AUTH_COOKIE_NAME = 'j2me_auth';

fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });

const userManager = new UserManager(DATA_DIR);
const jarManager = new JarManager(DATA_DIR);
const proxyManager = new ProxyManager(DATA_DIR);
const visitTracker = new VisitTracker(DATA_DIR);
const security = new RateLimiter();
const sessionManager = new SessionManager({
  dataDir: DATA_DIR,
  javaBridgeBuild: JAVA_BRIDGE_BUILD,
  freej2meJar: FREEJ2ME_JAR,
  jarManager,
  proxyManager,
  allowDirectIp: ALLOW_DIRECT_IP,
  getRamGuardConfig: () => userManager.getSettings(),
});

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        result[k] = decodeURIComponent(v);
      } catch (_) {
        result[k] = v;
      }
    }
  }
  return result;
}

function getAuthUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[AUTH_COOKIE_NAME] || '';
  return userManager.verifyAuthToken(token);
}

function isSecureRequest(req) {
  if (!req) return false;
  if (req.secure) return true;
  const remoteAddr = (req.socket && req.socket.remoteAddress) || '';
  const trustProxy = process.env.TRUST_PROXY === 'true' || isLoopbackAddress(remoteAddr);
  if (!trustProxy || !req.headers) return false;
  const protoFirst = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (protoFirst === 'https') return true;
  const cfVisitor = String(req.headers['cf-visitor'] || '').toLowerCase();
  return cfVisitor.includes('"https"');
}

function setAuthCookie(req, res, token) {
  const sec = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${sec}`,
    `${LEGACY_AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${sec}`,
  ]);
}

function clearAuthCookie(req, res) {
  const sec = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `${AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${sec}`,
    `${LEGACY_AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${sec}`,
  ]);
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Chỉ quản trị viên (Admin) mới có quyền này' });
  }
  next();
}

function ensureOwnedSession(req, res) {
  const session = sessionManager.getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'Không tìm thấy phiên' });
    return null;
  }
  if (session.ownerId !== req.user.id && req.user.role !== 'admin') {
    res.status(403).json({ error: 'Bạn không có quyền truy cập phiên của người khác' });
    return null;
  }
  return session;
}

function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(ifaces)) {
    if (!Array.isArray(list)) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

const app = express();
app.disable('x-powered-by');
app.use(securityHeadersMiddleware);
app.use(express.json({ limit: '512kb' }));

const upload = multer({
  dest: UPLOAD_TMP_DIR,
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.use((req, res, next) => {
  if (req.method === 'GET' && (req.path === '/' || req.path === '/index.html')) {
    visitTracker.recordPageView(getClientIp(req), req.headers['user-agent'] || '');
  }
  next();
});

app.use(express.static(PUBLIC_DIR));
app.use('/api', csrfOriginGuard);
app.use('/api', (req, res, next) => {
  const ip = getClientIp(req);
  const check = security.consume(`api:${ip}`, POLICIES.globalApi);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSec));
    return res.status(429).json({
      error: `Gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${check.retryAfterSec}s.`,
    });
  }
  next();
});

// Public Contact & Auth endpoints
app.get('/api/contact', (req, res) => {
  res.json({ contact: userManager.getSettings().contact });
});

app.get('/api/auth/status', (req, res) => {
  const user = getAuthUser(req);
  const settings = userManager.getSettings();
  const ip = getClientIp(req);
  visitTracker.touchOnline(ip);
  res.json({
    authRequired: true,
    authenticated: Boolean(user),
    user,
    clientIp: ip,
    visitSummary: visitTracker.getPublicSummary(),
    allowPublicRegister: settings.allowPublicRegister,
    requireProxy: !ALLOW_DIRECT_IP,
    contact: settings.contact,
    announcement: settings.announcement,
  });
});

app.post('/api/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const username = String((req.body && req.body.username) || '').trim();
  const password = String((req.body && req.body.password) || '');
  const ipKey = `login-ip:${ip}`;
  const targetKey = `login-target:${ip}:${username.toLowerCase()}`;

  const ipCheck = security.check(ipKey, POLICIES.loginIp);
  const tgtCheck = security.check(targetKey, POLICIES.loginTarget);
  if (!ipCheck.allowed || !tgtCheck.allowed) {
    const retryAfter = Math.max(ipCheck.retryAfterSec || 0, tgtCheck.retryAfterSec || 0, 1);
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({
      error: `Bạn đã thử đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${retryAfter}s.`,
    });
  }

  try {
    const user = userManager.authenticate(username, password, ip);
    security.reset(ipKey);
    security.reset(targetKey);
    const token = userManager.createAuthToken(user);
    setAuthCookie(req, res, token);
    return res.json({ ok: true, authenticated: true, user, clientIp: ip });
  } catch (err) {
    if (err.statusCode === 403) {
      return res.status(403).json({ error: err.message });
    }
    const isAdminAttempt = userManager.isAdminUsername(username);
    const ipFail = security.recordFailure(ipKey, isAdminAttempt ? POLICIES.loginAdminIp : POLICIES.loginIp);
    const tgtFail = security.recordFailure(targetKey, POLICIES.loginTarget);
    if (ipFail.blocked || tgtFail.blocked) {
      const retryAfter = Math.max(ipFail.retryAfterSec || 0, tgtFail.retryAfterSec || 0, 1);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: `Bạn đã thử đăng nhập sai quá nhiều lần. IP tạm khóa ${retryAfter}s.`,
      });
    }
    return res.status(401).json({ error: err.message });
  }
});

app.post('/api/auth/register', (req, res) => {
  const ip = getClientIp(req);
  const spamCheck = security.consume(`reg-spam:${ip}`, { max: 20, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000, reason: 'Spam đăng ký tài khoản' });
  if (!spamCheck.allowed) {
    res.setHeader('Retry-After', String(spamCheck.retryAfterSec));
    return res.status(429).json({ error: `Thao tác đăng ký quá nhanh. Thử lại sau ${spamCheck.retryAfterSec}s.` });
  }
  const ipStatus = userManager.getIpRegistrationStatus(ip);
  if (ipStatus.banned) {
    return res.status(403).json({ error: 'IP của bạn đang bị chặn đăng ký. Hãy liên hệ Admin để được hỗ trợ!' });
  }
  if (!ipStatus.canRegister) {
    return res.status(429).json({
      error: `IP của bạn đã đăng ký tối đa ${ipStatus.count}/${ipStatus.limit} tài khoản. Hãy liên hệ Admin để mở thêm lượt đăng ký!`,
    });
  }
  const burstPolicy = {
    ...POLICIES.registerIp,
    max: Math.max(POLICIES.registerIp.max, ipStatus.limit === 0 ? 20 : ipStatus.limit),
  };
  const createCheck = security.check(`register:${ip}`, burstPolicy);
  if (!createCheck.allowed) {
    res.setHeader('Retry-After', String(createCheck.retryAfterSec));
    return res.status(429).json({ error: `IP này đã tạo quá nhiều tài khoản. Vui lòng thử lại sau ${createCheck.retryAfterSec}s.` });
  }
  try {
    const settings = userManager.getSettings();
    if (!settings.allowPublicRegister) {
      return res.status(403).json({ error: 'Chức năng tự đăng ký đang tắt, hãy liên hệ Admin để cấp tài khoản' });
    }
    const username = req.body && req.body.username;
    const password = req.body && req.body.password;
    const user = userManager.createUser({ username, password, role: 'user', registeredIp: ip });
    security.consume(`register:${ip}`, burstPolicy);
    const token = userManager.createAuthToken(user);
    setAuthCookie(req, res, token);
    return res.status(201).json({ ok: true, authenticated: true, user, clientIp: ip });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', (req, res) => {
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Cần đăng nhập' });
  }
  const ip = getClientIp(req);
  const chk = security.consume(`chpass:${ip}`, POLICIES.changePassIp);
  if (!chk.allowed) {
    res.setHeader('Retry-After', String(chk.retryAfterSec));
    return res.status(429).json({ error: `Đổi mật khẩu quá nhanh. Thử lại sau ${chk.retryAfterSec}s.` });
  }
  try {
    const oldPassword = req.body && req.body.oldPassword;
    const newPassword = req.body && req.body.newPassword;
    const updated = userManager.changePassword(authUser.id, oldPassword, newPassword, { force: false });
    const token = userManager.createAuthToken(updated);
    setAuthCookie(req, res, token);
    return res.json({ ok: true, user: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/change-username', (req, res) => {
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Cần đăng nhập' });
  }
  if (authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Chỉ quản trị viên (Admin) mới có quyền đổi tên đăng nhập' });
  }
  const ip = getClientIp(req);
  const chk = security.consume(`chpass:${ip}`, POLICIES.changePassIp);
  if (!chk.allowed) {
    res.setHeader('Retry-After', String(chk.retryAfterSec));
    return res.status(429).json({ error: `Thao tác quá nhanh. Thử lại sau ${chk.retryAfterSec}s.` });
  }
  try {
    const newUsername = req.body && req.body.newUsername;
    const password = req.body && req.body.password;
    const updated = userManager.changeUsername(authUser.id, newUsername, password);
    const token = userManager.createAuthToken(updated);
    setAuthCookie(req, res, token);
    return res.json({ ok: true, user: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Require valid user session for all remaining /api/* routes
app.use('/api', (req, res, next) => {
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Cần đăng nhập' });
  }
  req.user = user;
  next();
});

app.get('/api/health', (req, res) => {
  visitTracker.touchOnline(getClientIp(req));
  const userSessions = sessionManager.listSessions(req.user.id);
  const userProxies = proxyManager.listProxies(userSessions, req.user.id);
  const runningCount = userSessions.filter((s) => s.status === 'running' || s.status === 'starting').length;
  const ramStatus = sessionManager.getServerRamStatus();
  const isAdmin = req.user.role === 'admin';
  const currentSettings = userManager.getSettings();

  const payload = {
    ok: true,
    clientIp: getClientIp(req),
    uptimeSec: Math.round(process.uptime()),
    freej2meReady: fs.existsSync(FREEJ2ME_JAR),
    javaBridgeReady: fs.existsSync(path.join(JAVA_BRIDGE_BUILD, 'webj2me', 'WebRunner.class')),
    jarCount: jarManager.listJars(req.user).length,
    proxyCount: userProxies.length,
    sessionCount: userSessions.length,
    runningCount,
    maxSessions: req.user.maxSessions,
    allowCustomPerf: isAdmin || Boolean(req.user.allowCustomPerf),
    requireProxy: !ALLOW_DIRECT_IP,
    autoResume: process.env.AUTO_RESUME_SESSIONS !== 'false',
    port: PORT,
    visitSummary: visitTracker.getPublicSummary(),
    announcement: currentSettings.announcement,
    serverRam: isAdmin
      ? {
          usedSessionRamMb: ramStatus.usedSessionRamMb,
          maxTotalSessionRamMb: ramStatus.maxTotalSessionRamMb,
          runningCount: ramStatus.runningCount,
          usedPct: ramStatus.usedPct,
          isFull: ramStatus.isFull,
          reason: ramStatus.reason,
        }
      : {
          isFull: ramStatus.isFull,
          reason: ramStatus.isFull
            ? 'Máy chủ hiện đang quá tải, tạm ngừng tạo/chạy thêm phiên mới. Vui lòng thử lại sau hoặc liên hệ Admin!'
            : null,
        },
  };

  if (isAdmin) {
    payload.totalSessionRssMb = userSessions.reduce((sum, s) => sum + (Number.isFinite(s.rssMb) ? s.rssMb : 0), 0);
    payload.memory = {
      totalMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMb: Math.round(os.freemem() / (1024 * 1024)),
      nodeRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    };
    payload.lanUrls = getLanAddresses().map((ip) => `http://${ip}:${PORT}`);
  }

  res.json(payload);
});

// Admin-only routes
app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const allSessions = sessionManager.listSessions();
  const allProxies = proxyManager.listProxies(allSessions);
  const ramStatus = sessionManager.getServerRamStatus();
  const users = userManager.listUsers().map((u) => {
    const ownedSessions = allSessions.filter((s) => s.ownerId === u.id);
    const ownedRunning = ownedSessions.filter((s) => s.status === 'running' || s.status === 'starting');
    const ownedProxies = allProxies.filter((p) => p.ownerId === u.id);
    const totalRssMb = ownedSessions.reduce((sum, s) => sum + (Number.isFinite(s.rssMb) ? s.rssMb : 0), 0);
    return {
      ...u,
      sessionCount: ownedSessions.length,
      runningCount: ownedRunning.length,
      proxyCount: ownedProxies.length,
      totalRssMb,
      proxies: ownedProxies,
      sessions: ownedSessions.map((s) => ({
        id: s.id,
        name: s.name,
        jarName: s.jarName,
        status: s.status,
        rssMb: s.rssMb,
        uptimeMs: s.uptimeMs,
        width: s.width,
        height: s.height,
        activeFps: s.activeFps,
        idleFps: s.idleFps,
        maxMemMb: s.maxMemMb,
        proxyLabel: s.proxyLabel,
        proxyExitIp: s.proxyExitIp,
      })),
    };
  });

  const totalRunning = allSessions.filter((s) => s.status === 'running' || s.status === 'starting').length;
  const totalSessionRssMb = allSessions.reduce((sum, s) => sum + (Number.isFinite(s.rssMb) ? s.rssMb : 0), 0);

  res.json({
    settings: userManager.getSettings(),
    users,
    trackedIps: userManager.listTrackedIps(),
    system: {
      totalMb: ramStatus.totalMb,
      freeMb: ramStatus.freeMb,
      usedPct: ramStatus.usedPct,
      nodeRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      totalSessions: allSessions.length,
      totalRunning,
      totalSessionRssMb,
      totalProxies: allProxies.length,
      ramStatus,
    },
    security: {
      blockedIps: security.listBlocked(),
    },
    visits: visitTracker.getAdminStats(),
  });
});

app.post('/api/admin/visits/reset', requireAdmin, (req, res) => {
  const visits = visitTracker.reset();
  return res.json({ ok: true, visits });
});

app.post('/api/admin/security/unblock', requireAdmin, (req, res) => {
  const body = req.body || {};
  if (body.all) {
    const cleared = security.unblockAll();
    return res.json({ ok: true, cleared });
  }
  const ok = security.unblock(body.key);
  return res.json({ ok });
});

app.patch('/api/admin/settings', requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const settings = userManager.updateSettings({
      allowPublicRegister: body.allowPublicRegister,
      defaultMaxSessions: body.defaultMaxSessions,
      maxTotalSessionRamMb: body.maxTotalSessionRamMb,
      maxAccountsPerIp: body.maxAccountsPerIp,
      contact: body.contact,
      announcement: body.announcement,
    });
    return res.json({ settings });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/admin/ips', requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const trackedIps = userManager.setIpPolicy(body.ip, {
      maxAccounts: body.maxAccounts,
      banned: body.banned,
      resetCustom: body.resetCustom,
    });
    if (body.banned !== true) {
      const cleanIp = String(body.ip || '').trim().replace(/^::ffff:/i, '').toLowerCase();
      if (cleanIp) {
        security.reset(`register:${cleanIp}`);
        security.reset(`reg-spam:${cleanIp}`);
        security.reset(`login-ip:${cleanIp}`);
      }
    }
    return res.json({ ok: true, trackedIps });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/proxies/:id/check', requireAdmin, async (req, res) => {
  try {
    const allSessions = sessionManager.listSessions();
    const proxy = await proxyManager.checkProxy(req.params.id, req.body || {}, allSessions, null);
    return res.json({ proxy });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/proxies/:id', requireAdmin, async (req, res) => {
  try {
    const ok = proxyManager.deleteProxy(req.params.id, null);
    if (!ok) {
      return res.status(404).json({ error: 'Không tìm thấy proxy' });
    }
    await sessionManager.clearProxyFromSessions(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/users/:id/proxies', requireAdmin, (req, res) => {
  try {
    const target = userManager.getUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    const text = req.body && req.body.text;
    const defaultType = (req.body && req.body.defaultType) || 'socks5';
    const allSessions = sessionManager.listSessions();
    const result = proxyManager.addBulkProxies(text, defaultType, allSessions, target.id, 0);
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/users/:id/proxies/check-all', requireAdmin, async (req, res) => {
  try {
    const target = userManager.getUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    const allSessions = sessionManager.listSessions();
    const proxies = await proxyManager.checkAllProxies(req.body || {}, allSessions, target.id);
    return res.json({ proxies });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/users/:id/proxies', requireAdmin, async (req, res) => {
  try {
    const target = userManager.getUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    const owned = proxyManager.listProxies([], target.id);
    for (const p of owned) {
      await sessionManager.clearProxyFromSessions(p.id);
    }
    const removed = proxyManager.deleteProxiesByOwner(target.id);
    return res.json({ ok: true, removed });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/users', requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const user = userManager.createUser({
      username: body.username,
      password: body.password,
      role: 'user',
      maxSessions: body.maxSessions,
      allowCustomPerf: Boolean(body.allowCustomPerf),
    });
    return res.status(201).json({ user });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    let user = userManager.updateUser(req.params.id, {
      maxSessions: body.maxSessions,
      disabled: body.disabled,
      allowCustomPerf: body.allowCustomPerf,
    });
    if (typeof body.password === 'string' && body.password.trim()) {
      user = userManager.changePassword(req.params.id, null, body.password, { force: true });
    }
    if (body.disabled === true) {
      await sessionManager.stopAllSessions(req.params.id);
    }
    return res.json({ user });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/users/:id/stop-all', requireAdmin, async (req, res) => {
  try {
    const target = userManager.getUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    await sessionManager.stopAllSessions(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const targetId = req.params.id;
    const target = userManager.getUserById(targetId);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    if (target.id === 'usr_admin') {
      return res.status(400).json({ error: 'Không thể xóa tài khoản admin chính' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập' });
    }
    await sessionManager.deleteSessionsByOwner(targetId);
    proxyManager.deleteProxiesByOwner(targetId);
    userManager.deleteUser(targetId, req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// JAR routes
app.get('/api/jars', (req, res) => {
  res.json({ jars: jarManager.listJars(req.user) });
});

app.post('/api/jars/upload', upload.single('jar'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Chưa chọn file .jar để tải lên' });
  }
  const cleanupTmp = () => {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
    }
  };
  const ip = getClientIp(req);
  const heavyChk = security.consume(`heavy:${ip}`, POLICIES.heavyIp);
  if (!heavyChk.allowed) {
    cleanupTmp();
    res.setHeader('Retry-After', String(heavyChk.retryAfterSec));
    return res.status(429).json({ error: `Thao tác tải lên quá nhanh. Thử lại sau ${heavyChk.retryAfterSec}s.` });
  }
  try {
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && jarManager.countPrivateJarsByOwner(req.user.id) >= MAX_PRIVATE_JARS_PER_USER) {
      cleanupTmp();
      return res.status(400).json({ error: `Mỗi tài khoản khách chỉ được upload tối đa ${MAX_PRIVATE_JARS_PER_USER} file .jar riêng` });
    }
    const wantsShared = isAdmin && !(req.body && req.body.shared === 'false');
    const customName = (req.body && req.body.customName) || '';
    const jar = jarManager.saveUploadedJar(req.file.path, req.file.originalname, {
      ownerId: wantsShared ? null : req.user.id,
      shared: wantsShared,
      customName,
    });
    return res.status(201).json({ jar });
  } catch (err) {
    cleanupTmp();
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/jars/import', requireAdmin, (req, res) => {
  try {
    const filePath = req.body && req.body.filePath;
    const customName = (req.body && req.body.customName) || '';
    const jar = jarManager.importLocalJar(filePath, { customName });
    return res.status(201).json({ jar });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/jars/:id', (req, res) => {
  const jar = jarManager.getJar(req.params.id);
  if (!jar) {
    return res.status(404).json({ error: 'Không tìm thấy file .jar' });
  }
  if (!jarManager.canDeleteJar(jar, req.user)) {
    return res.status(403).json({ error: 'Bạn không có quyền đổi tên file .jar dùng chung của hệ thống' });
  }
  try {
    const updated = jarManager.renameJar(req.params.id, req.body && req.body.name);
    return res.json({ jar: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/jars/:id', (req, res) => {
  const jar = jarManager.getJar(req.params.id);
  if (!jar) {
    return res.status(404).json({ error: 'Không tìm thấy file .jar' });
  }
  if (!jarManager.canDeleteJar(jar, req.user)) {
    return res.status(403).json({ error: 'Bạn không có quyền xóa file .jar dùng chung của hệ thống' });
  }
  jarManager.deleteJar(req.params.id);
  return res.json({ ok: true });
});

// Proxy routes (scoped strictly to req.user.id)
app.get('/api/proxies', (req, res) => {
  const sessions = sessionManager.listSessions(req.user.id);
  res.json({ proxies: proxyManager.listProxies(sessions, req.user.id) });
});

app.post('/api/proxies', (req, res) => {
  try {
    const text = req.body && req.body.text;
    const defaultType = (req.body && req.body.defaultType) || 'socks5';
    const sessions = sessionManager.listSessions(req.user.id);
    const cap = req.user.role === 'admin' ? 0 : MAX_PROXIES_PER_USER;
    const result = proxyManager.addBulkProxies(text, defaultType, sessions, req.user.id, cap);
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/proxies/:id', async (req, res) => {
  try {
    const ok = proxyManager.deleteProxy(req.params.id, req.user.id);
    if (!ok) {
      return res.status(404).json({ error: 'Không tìm thấy proxy thuộc tài khoản của bạn' });
    }
    await sessionManager.clearProxyFromSessions(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/proxies/check-all', async (req, res) => {
  const ip = getClientIp(req);
  const heavyChk = security.consume(`heavy:${ip}`, POLICIES.heavyIp);
  if (!heavyChk.allowed) {
    res.setHeader('Retry-After', String(heavyChk.retryAfterSec));
    return res.status(429).json({ error: `Kiểm tra proxy quá nhanh. Thử lại sau ${heavyChk.retryAfterSec}s.` });
  }
  try {
    const sessions = sessionManager.listSessions(req.user.id);
    const proxies = await proxyManager.checkAllProxies(req.body || {}, sessions, req.user.id);
    return res.json({ proxies });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/proxies/:id/check', async (req, res) => {
  try {
    const sessions = sessionManager.listSessions(req.user.id);
    const proxy = await proxyManager.checkProxy(req.params.id, req.body || {}, sessions, req.user.id);
    return res.json({ proxy });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Session routes (scoped strictly to req.user.id)
app.get('/api/sessions', (req, res) => {
  res.json({ sessions: sessionManager.listSessions(req.user.id) });
});

app.post('/api/sessions', (req, res) => {
  try {
    const body = req.body || {};
    const jar = jarManager.getJar(body.jarId);
    if (!jar) {
      return res.status(400).json({ error: 'Không tìm thấy file .jar được chọn' });
    }
    if (!jarManager.canAccessJar(jar, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền sử dụng file .jar này' });
    }
    const session = sessionManager.createSession(body, req.user);
    return res.status(201).json({ session });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.post('/api/sessions/stop-all', async (req, res) => {
  try {
    const sessions = await sessionManager.stopAllSessions(req.user.id);
    return res.json({ sessions });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/start-all', async (req, res) => {
  try {
    const sessions = await sessionManager.startAllSessions(req.user.id, req.user);
    return res.json({ sessions });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id', (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  try {
    const body = req.body || {};
    if (body.jarId) {
      const jar = jarManager.getJar(body.jarId);
      if (!jar || !jarManager.canAccessJar(jar, req.user)) {
        return res.status(403).json({ error: 'Bạn không có quyền chọn file .jar này' });
      }
    }
    const session = sessionManager.updateSession(req.params.id, body, req.user);
    return res.json({ session });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  const wipe = req.query.wipe !== 'false';
  const ok = await sessionManager.deleteSession(req.params.id, wipe);
  if (!ok) {
    return res.status(404).json({ error: 'Không tìm thấy phiên' });
  }
  return res.json({ ok: true });
});

app.post('/api/sessions/:id/start', async (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  try {
    const session = await sessionManager.startSession(req.params.id, req.user);
    return res.json({ session });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/stop', async (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  try {
    const session = await sessionManager.stopSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Không tìm thấy phiên' });
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/restart', async (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  try {
    const session = await sessionManager.restartSession(req.params.id, req.user);
    return res.json({ session });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/reset-rms', async (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  try {
    const session = await sessionManager.resetRms(req.params.id);
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.get('/api/sessions/:id/screenshot', (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  const frame = sessionManager.getScreenshot(req.params.id);
  if (!frame) {
    return res.status(404).json({ error: 'Chưa có khung hình' });
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.send(frame);
});

app.get('/api/sessions/:id/logs', (req, res) => {
  const existing = ensureOwnedSession(req, res);
  if (!existing) return;
  return res.json({ logs: sessionManager.getLogs(req.params.id) });
});

// Multer & fallback JSON error handler
app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message || 'Lỗi máy chủ' });
  }
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const ip = getClientIp(req);
  const user = getAuthUser(req);
  if (!user) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  let pathname = '';
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch (_) {
    socket.destroy();
    return;
  }

  const match = pathname.match(/^\/ws\/session\/([^/]+)$/);
  if (!match) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  const sessionId = decodeURIComponent(match[1]);
  const session = sessionManager.getSession(sessionId);
  if (!session) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  if (session.ownerId !== user.id && user.role !== 'admin') {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }

  const curWsCount = wsConnectionsByIp.get(ip) || 0;
  if (curWsCount >= POLICIES.maxWsPerIp) {
    socket.write('HTTP/1.1 429 Too Many Connections\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wsConnectionsByIp.set(ip, (wsConnectionsByIp.get(ip) || 0) + 1);
    wss.emit('connection', ws, req, sessionId, user, ip);
  });
});

wss.on('connection', (ws, req, sessionId, user, ip) => {
  sessionManager.attachViewer(sessionId, ws);
  let msgWinStart = Date.now();
  let msgWinCount = 0;
  let closed = false;
  const pingTimer = setInterval(() => {
    if (ws.readyState === 1) {
      try {
        ws.ping();
      } catch (_) {}
    }
  }, 25000);
  if (typeof pingTimer.unref === 'function') {
    pingTimer.unref();
  }

  const releaseConn = () => {
    if (closed) return;
    closed = true;
    clearInterval(pingTimer);
    sessionManager.detachViewer(sessionId, ws);
    const cur = wsConnectionsByIp.get(ip) || 0;
    if (cur <= 1) {
      wsConnectionsByIp.delete(ip);
    } else {
      wsConnectionsByIp.set(ip, cur - 1);
    }
  };

  ws.on('message', (data) => {
    const now = Date.now();
    if (now - msgWinStart >= 1000) {
      msgWinStart = now;
      msgWinCount = 0;
    }
    msgWinCount += 1;
    if (msgWinCount > POLICIES.maxWsMsgPerSec) {
      return;
    }
    try {
      const currentUser = user ? userManager.getUserById(user.id) : null;
      if (!currentUser || currentUser.disabled) {
        ws.close();
        return;
      }
      const msg = JSON.parse(data.toString('utf8'));
      sessionManager.sendInput(sessionId, msg, currentUser);
    } catch (_) {
    }
  });

  ws.on('close', releaseConn);
  ws.on('error', releaseConn);
});

server.listen(PORT, HOST, () => {
  console.log(`[J2ME Cloud Runner] Listening on http://localhost:${PORT}`);
  for (const ip of getLanAddresses()) {
    console.log(`[J2ME Cloud Runner] LAN URL: http://${ip}:${PORT}`);
  }
  console.log(`[J2ME Cloud Runner] Multi-user isolation ENABLED (requireProxy=${!ALLOW_DIRECT_IP})`);
  if (process.env.AUTO_RESUME_SESSIONS !== 'false') {
    sessionManager.resumeWantedSessions().catch((err) => {
      console.error('[J2ME Cloud Runner] Auto-resume error:', err.message);
    });
  }
});

let shuttingDown = false;
async function handleShutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[J2ME Cloud Runner] Received ${sig}, shutting down sessions...`);
  try {
    visitTracker.flush();
  } catch (_) {}
  try {
    await sessionManager.shutdownAll();
  } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3500);
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
