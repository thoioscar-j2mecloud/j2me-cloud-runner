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

function setAuthCookie(res, token) {
  res.setHeader('Set-Cookie', [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`,
    `${LEGACY_AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
  ]);
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', [
    `${AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
    `${LEGACY_AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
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
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  dest: UPLOAD_TMP_DIR,
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.use(express.static(PUBLIC_DIR));

// Auth endpoints
app.get('/api/auth/status', (req, res) => {
  const user = getAuthUser(req);
  const settings = userManager.getSettings();
  res.json({
    authRequired: true,
    authenticated: Boolean(user),
    user,
    allowPublicRegister: settings.allowPublicRegister,
    requireProxy: !ALLOW_DIRECT_IP,
  });
});

app.post('/api/auth/login', (req, res) => {
  try {
    const username = req.body && req.body.username;
    const password = req.body && req.body.password;
    const user = userManager.authenticate(username, password);
    const token = userManager.createAuthToken(user);
    setAuthCookie(res, token);
    return res.json({ ok: true, authenticated: true, user });
  } catch (err) {
    return res.status(401).json({ error: err.message });
  }
});

app.post('/api/auth/register', (req, res) => {
  try {
    const settings = userManager.getSettings();
    if (!settings.allowPublicRegister) {
      return res.status(403).json({ error: 'Chức năng tự đăng ký đang tắt, hãy liên hệ Admin để cấp tài khoản' });
    }
    const username = req.body && req.body.username;
    const password = req.body && req.body.password;
    const user = userManager.createUser({ username, password, role: 'user' });
    const token = userManager.createAuthToken(user);
    setAuthCookie(res, token);
    return res.status(201).json({ ok: true, authenticated: true, user });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', (req, res) => {
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({ error: 'Cần đăng nhập' });
  }
  try {
    const oldPassword = req.body && req.body.oldPassword;
    const newPassword = req.body && req.body.newPassword;
    const updated = userManager.changePassword(authUser.id, oldPassword, newPassword, { force: false });
    const token = userManager.createAuthToken(updated);
    setAuthCookie(res, token);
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
  const userSessions = sessionManager.listSessions(req.user.id);
  const userProxies = proxyManager.listProxies(userSessions, req.user.id);
  const runningCount = userSessions.filter((s) => s.status === 'running' || s.status === 'starting').length;
  const totalSessionRssMb = userSessions.reduce((sum, s) => sum + (Number.isFinite(s.rssMb) ? s.rssMb : 0), 0);
  const ramStatus = sessionManager.getServerRamStatus();

  const payload = {
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    freej2meReady: fs.existsSync(FREEJ2ME_JAR),
    javaBridgeReady: fs.existsSync(path.join(JAVA_BRIDGE_BUILD, 'webj2me', 'WebRunner.class')),
    jarCount: jarManager.listJars(req.user).length,
    proxyCount: userProxies.length,
    sessionCount: userSessions.length,
    runningCount,
    totalSessionRssMb,
    maxSessions: req.user.maxSessions,
    allowCustomPerf: req.user.role === 'admin' || Boolean(req.user.allowCustomPerf),
    requireProxy: !ALLOW_DIRECT_IP,
    autoResume: process.env.AUTO_RESUME_SESSIONS !== 'false',
    port: PORT,
    serverRam: {
      usedSessionRamMb: ramStatus.usedSessionRamMb,
      maxTotalSessionRamMb: ramStatus.maxTotalSessionRamMb,
      runningCount: ramStatus.runningCount,
      usedPct: ramStatus.usedPct,
      isFull: ramStatus.isFull,
      reason: ramStatus.reason,
    },
  };

  if (req.user.role === 'admin') {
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
  });
});

app.patch('/api/admin/settings', requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const settings = userManager.updateSettings({
      allowPublicRegister: body.allowPublicRegister,
      defaultMaxSessions: body.defaultMaxSessions,
      maxTotalSessionRamMb: body.maxTotalSessionRamMb,
    });
    return res.json({ settings });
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
  try {
    const isAdmin = req.user.role === 'admin';
    const wantsShared = isAdmin && !(req.body && req.body.shared === 'false');
    const jar = jarManager.saveUploadedJar(req.file.path, req.file.originalname, {
      ownerId: wantsShared ? null : req.user.id,
      shared: wantsShared,
    });
    return res.status(201).json({ jar });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/jars/import', requireAdmin, (req, res) => {
  try {
    const filePath = req.body && req.body.filePath;
    const jar = jarManager.importLocalJar(filePath);
    return res.status(201).json({ jar });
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
    const result = proxyManager.addBulkProxies(text, defaultType, sessions, req.user.id);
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
    const sessions = await sessionManager.startAllSessions(req.user.id);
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
    const session = await sessionManager.startSession(req.params.id);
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
    const session = await sessionManager.restartSession(req.params.id);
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
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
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

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, sessionId, user);
  });
});

wss.on('connection', (ws, req, sessionId, user) => {
  sessionManager.attachViewer(sessionId, ws);

  ws.on('message', (data) => {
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

  ws.on('close', () => {
    sessionManager.detachViewer(sessionId, ws);
  });

  ws.on('error', () => {
    sessionManager.detachViewer(sessionId, ws);
  });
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
    await sessionManager.shutdownAll();
  } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3500);
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
