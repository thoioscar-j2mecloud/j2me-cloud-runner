const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { WebSocketServer } = require('ws');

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
const WEB_PASSWORD = (process.env.WEB_PASSWORD || '').trim();
const AUTH_COOKIE_NAME = 'j2me_auth';

fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });

const jarManager = new JarManager(DATA_DIR);
const proxyManager = new ProxyManager(DATA_DIR);
const sessionManager = new SessionManager({
  dataDir: DATA_DIR,
  javaBridgeBuild: JAVA_BRIDGE_BUILD,
  freej2meJar: FREEJ2ME_JAR,
  jarManager,
  proxyManager,
});

function expectedToken() {
  return crypto
    .createHmac('sha256', WEB_PASSWORD)
    .update('j2me-cloud-runner-auth-v1')
    .digest('hex');
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function isAuthenticated(req) {
  if (!WEB_PASSWORD) return true;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[AUTH_COOKIE_NAME] || '';
  const expected = expectedToken();
  if (token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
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
  res.json({
    authRequired: Boolean(WEB_PASSWORD),
    authenticated: isAuthenticated(req),
  });
});

app.post('/api/auth/login', (req, res) => {
  if (!WEB_PASSWORD) {
    return res.json({ ok: true, authenticated: true });
  }
  const pass = String((req.body && req.body.password) || '');
  const a = Buffer.from(pass);
  const b = Buffer.from(WEB_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Sai mật khẩu' });
  }
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(expectedToken())}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`
  );
  return res.json({ ok: true, authenticated: true });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
  );
  res.json({ ok: true });
});

// Protect remaining /api/* routes when WEB_PASSWORD is set
app.use('/api', (req, res, next) => {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
});

app.get('/api/health', (req, res) => {
  const sessions = sessionManager.listSessions();
  const runningCount = sessions.filter((s) => s.status === 'running' || s.status === 'starting').length;
  const totalSessionRssMb = sessions.reduce((sum, s) => sum + (Number.isFinite(s.rssMb) ? s.rssMb : 0), 0);
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    freej2meReady: fs.existsSync(FREEJ2ME_JAR),
    javaBridgeReady: fs.existsSync(path.join(JAVA_BRIDGE_BUILD, 'webj2me', 'WebRunner.class')),
    jarCount: jarManager.listJars().length,
    proxyCount: proxyManager.listProxies().length,
    sessionCount: sessions.length,
    runningCount,
    totalSessionRssMb,
    autoResume: process.env.AUTO_RESUME_SESSIONS !== 'false',
    memory: {
      totalMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMb: Math.round(os.freemem() / (1024 * 1024)),
      nodeRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    },
    port: PORT,
    lanUrls: getLanAddresses().map((ip) => `http://${ip}:${PORT}`),
  });
});

// JAR routes
app.get('/api/jars', (req, res) => {
  res.json({ jars: jarManager.listJars() });
});

app.post('/api/jars/upload', upload.single('jar'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Chưa chọn file .jar để tải lên' });
  }
  try {
    const jar = jarManager.saveUploadedJar(req.file.path, req.file.originalname);
    return res.status(201).json({ jar });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/jars/import', (req, res) => {
  try {
    const filePath = req.body && req.body.filePath;
    const jar = jarManager.importLocalJar(filePath);
    return res.status(201).json({ jar });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/jars/:id', (req, res) => {
  const ok = jarManager.deleteJar(req.params.id);
  if (!ok) {
    return res.status(404).json({ error: 'Không tìm thấy file .jar' });
  }
  return res.json({ ok: true });
});

// Proxy routes
app.get('/api/proxies', (req, res) => {
  const sessions = sessionManager.listSessions();
  res.json({ proxies: proxyManager.listProxies(sessions) });
});

app.post('/api/proxies', (req, res) => {
  try {
    const text = req.body && req.body.text;
    const defaultType = (req.body && req.body.defaultType) || 'socks5';
    const sessions = sessionManager.listSessions();
    const result = proxyManager.addBulkProxies(text, defaultType, sessions);
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/proxies/:id', (req, res) => {
  const ok = proxyManager.deleteProxy(req.params.id);
  if (!ok) {
    return res.status(404).json({ error: 'Không tìm thấy proxy' });
  }
  sessionManager.clearProxyFromSessions(req.params.id);
  return res.json({ ok: true });
});

app.post('/api/proxies/check-all', async (req, res) => {
  try {
    const sessions = sessionManager.listSessions();
    const proxies = await proxyManager.checkAllProxies(req.body || {}, sessions);
    return res.json({ proxies });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/proxies/:id/check', async (req, res) => {
  try {
    const sessions = sessionManager.listSessions();
    const proxy = await proxyManager.checkProxy(req.params.id, req.body || {}, sessions);
    return res.json({ proxy });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Session routes
app.get('/api/sessions', (req, res) => {
  res.json({ sessions: sessionManager.listSessions() });
});

app.post('/api/sessions', (req, res) => {
  try {
    const session = sessionManager.createSession(req.body || {});
    return res.status(201).json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/stop-all', async (req, res) => {
  try {
    const sessions = await sessionManager.stopAllSessions();
    return res.json({ sessions });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/start-all', async (req, res) => {
  try {
    const sessions = await sessionManager.startAllSessions();
    return res.json({ sessions });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id', (req, res) => {
  try {
    const session = sessionManager.updateSession(req.params.id, req.body || {});
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  const wipe = req.query.wipe !== 'false';
  const ok = await sessionManager.deleteSession(req.params.id, wipe);
  if (!ok) {
    return res.status(404).json({ error: 'Không tìm thấy phiên' });
  }
  return res.json({ ok: true });
});

app.post('/api/sessions/:id/start', async (req, res) => {
  try {
    const session = await sessionManager.startSession(req.params.id);
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/stop', async (req, res) => {
  try {
    const session = await sessionManager.stopSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Không tìm thấy phiên' });
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/restart', async (req, res) => {
  try {
    const session = await sessionManager.restartSession(req.params.id);
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/reset-rms', async (req, res) => {
  try {
    const session = await sessionManager.resetRms(req.params.id);
    return res.json({ session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.get('/api/sessions/:id/screenshot', (req, res) => {
  const frame = sessionManager.getScreenshot(req.params.id);
  if (!frame) {
    return res.status(404).json({ error: 'Chưa có khung hình' });
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.send(frame);
});

app.get('/api/sessions/:id/logs', (req, res) => {
  const session = sessionManager.getSession(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Không tìm thấy phiên' });
  }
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
  if (!isAuthenticated(req)) {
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
  if (!sessionManager.getSession(sessionId)) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, sessionId);
  });
});

wss.on('connection', (ws, req, sessionId) => {
  sessionManager.attachViewer(sessionId, ws);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString('utf8'));
      sessionManager.sendInput(sessionId, msg);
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
  if (WEB_PASSWORD) {
    console.log('[J2ME Cloud Runner] Password protection ENABLED (WEB_PASSWORD)');
  }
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
