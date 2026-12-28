const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');

const MAX_LOGS = 300;
const PACKET_FRAME = 1;
const PACKET_META = 2;

class SessionManager {
  constructor({ dataDir, javaBridgeBuild, freej2meJar, jarManager }) {
    this.dataDir = dataDir;
    this.sessionsDir = path.join(dataDir, 'sessions');
    this.sessionsFile = path.join(dataDir, 'sessions.json');
    this.javaBridgeBuild = javaBridgeBuild;
    this.freej2meJar = freej2meJar;
    this.jarManager = jarManager;

    fs.mkdirSync(this.sessionsDir, { recursive: true });
    this.sessions = this._loadSessions();
    this.runtimes = new Map();

    for (const s of this.sessions) {
      this._ensureRuntime(s.id);
    }

    // Periodic thumbnail snapshot for AFK sessions with 0 viewers
    this.snapshotTimer = setInterval(() => {
      for (const s of this.sessions) {
        const rt = this.runtimes.get(s.id);
        if (rt && rt.status === 'running' && rt.viewers.size === 0 && rt.tcpSocket && !rt.tcpSocket.destroyed) {
          this._sendRawCommand(rt, { t: 'snapshot' });
        }
      }
    }, 10000);
  }

  _loadSessions() {
    try {
      if (fs.existsSync(this.sessionsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (err) {
      console.error('[SessionManager] Failed to load sessions.json:', err.message);
    }
    return [];
  }

  _saveSessions() {
    fs.writeFileSync(this.sessionsFile, JSON.stringify(this.sessions, null, 2), 'utf8');
  }

  _ensureRuntime(id) {
    if (!this.runtimes.has(id)) {
      this.runtimes.set(id, {
        status: 'stopped',
        proc: null,
        pid: null,
        tcpSocket: null,
        tcpBuf: Buffer.alloc(0),
        startedAt: null,
        lastFrame: null,
        lastFrameAt: null,
        displayInfo: null,
        viewers: new Set(),
        logs: [],
        stdoutRemainder: '',
        stderrRemainder: '',
        crashTimes: [],
        stoppingIntentional: false,
        restartTimer: null,
        lastExitCode: null,
      });
    }
    return this.runtimes.get(id);
  }

  _sessionWorkDir(id) {
    const dir = path.join(this.sessionsDir, id);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  _serializeSession(s) {
    const rt = this._ensureRuntime(s.id);
    const jar = this.jarManager.getJar(s.jarId);
    const uptimeMs = rt.status === 'running' && rt.startedAt ? Date.now() - rt.startedAt : 0;
    return {
      ...s,
      jarName: jar ? jar.midletName : '(JAR đã xóa)',
      jarFile: jar ? jar.originalName : '',
      jarIcon: jar ? jar.iconDataUrl : '',
      status: rt.status,
      pid: rt.pid,
      startedAt: rt.startedAt,
      uptimeMs,
      viewerCount: rt.viewers.size,
      hasFrame: Boolean(rt.lastFrame),
      lastFrameAt: rt.lastFrameAt,
      displayInfo: rt.displayInfo,
      lastExitCode: rt.lastExitCode,
    };
  }

  listSessions() {
    return this.sessions.map((s) => this._serializeSession(s));
  }

  getSession(id) {
    const s = this.sessions.find((x) => x.id === id);
    return s ? this._serializeSession(s) : null;
  }

  createSession(opts = {}) {
    const jar = this.jarManager.getJar(opts.jarId);
    if (!jar) {
      throw new Error('Không tìm thấy file .jar được chọn');
    }

    const id = `acc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const session = {
      id,
      name: String(opts.name || jar.midletName || 'Phiên mới').trim().slice(0, 60),
      jarId: jar.id,
      width: clampInt(opts.width, 96, 1080, 240),
      height: clampInt(opts.height, 96, 1920, 320),
      activeFps: clampInt(opts.activeFps, 1, 60, 20),
      idleFps: clampInt(opts.idleFps, 1, 60, 6),
      maxMemMb: clampInt(opts.maxMemMb, 64, 1024, 192),
      autoRestart: opts.autoRestart !== false,
      createdAt: new Date().toISOString(),
    };

    this.sessions.push(session);
    this._saveSessions();
    this._ensureRuntime(id);
    this._sessionWorkDir(id);
    return this._serializeSession(session);
  }

  updateSession(id, patch = {}) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) {
      throw new Error('Không tìm thấy phiên');
    }
    if (typeof patch.name === 'string' && patch.name.trim()) {
      s.name = patch.name.trim().slice(0, 60);
    }
    if (patch.jarId && this.jarManager.getJar(patch.jarId)) {
      s.jarId = patch.jarId;
    }
    if (patch.width !== undefined) s.width = clampInt(patch.width, 96, 1080, s.width);
    if (patch.height !== undefined) s.height = clampInt(patch.height, 96, 1920, s.height);
    if (patch.activeFps !== undefined) s.activeFps = clampInt(patch.activeFps, 1, 60, s.activeFps);
    if (patch.idleFps !== undefined) s.idleFps = clampInt(patch.idleFps, 1, 60, s.idleFps);
    if (patch.maxMemMb !== undefined) s.maxMemMb = clampInt(patch.maxMemMb, 64, 1024, s.maxMemMb);
    if (patch.autoRestart !== undefined) s.autoRestart = Boolean(patch.autoRestart);
    this._saveSessions();

    const rt = this._ensureRuntime(id);
    if (rt.status === 'running' && rt.tcpSocket && !rt.tcpSocket.destroyed) {
      if (patch.width !== undefined || patch.height !== undefined) {
        this._sendRawCommand(rt, { t: 'resize', w: s.width, h: s.height });
      }
      if (patch.activeFps !== undefined || patch.idleFps !== undefined) {
        this._sendRawCommand(rt, { t: 'fps', active: s.activeFps, idle: s.idleFps });
      }
    }
    return this._serializeSession(s);
  }

  async deleteSession(id, wipeData = true) {
    const idx = this.sessions.findIndex((x) => x.id === id);
    if (idx === -1) {
      return false;
    }
    await this.stopSession(id);
    this.sessions.splice(idx, 1);
    this._saveSessions();
    this.runtimes.delete(id);

    if (wipeData) {
      const dir = path.join(this.sessionsDir, id);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    return true;
  }

  async startSession(id) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) {
      throw new Error('Không tìm thấy phiên');
    }
    const jar = this.jarManager.getJar(s.jarId);
    if (!jar) {
      throw new Error('File .jar của phiên không tồn tại');
    }
    const jarPath = this.jarManager.getJarFilePath(jar.id);
    if (!fs.existsSync(jarPath)) {
      throw new Error('Không tìm thấy file .jar trên ổ đĩa');
    }
    if (!fs.existsSync(this.freej2meJar)) {
      throw new Error('Chưa có freej2me.jar. Hãy chạy setup trước.');
    }

    const rt = this._ensureRuntime(id);
    if (rt.restartTimer) {
      clearTimeout(rt.restartTimer);
      rt.restartTimer = null;
    }
    if (rt.status === 'running' || rt.status === 'starting') {
      return this._serializeSession(s);
    }

    rt.status = 'starting';
    rt.stoppingIntentional = false;
    rt.lastExitCode = null;
    rt.tcpBuf = Buffer.alloc(0);
    rt.stdoutRemainder = '';
    rt.stderrRemainder = '';
    const workDir = this._sessionWorkDir(id);
    const cp = `${this.javaBridgeBuild}${path.delimiter}${this.freej2meJar}`;

    const args = [
      '-Djava.awt.headless=true',
      `-Xmx${s.maxMemMb}m`,
      '-Dfile.encoding=UTF-8',
      '-cp',
      cp,
      'webj2me.WebRunner',
      '--jar',
      jarPath,
      '--width',
      String(s.width),
      '--height',
      String(s.height),
      '--fps',
      String(s.activeFps),
      '--idle-fps',
      String(s.idleFps),
    ];

    this._appendLog(rt, `[System] Starting JVM (${s.width}x${s.height}, Xmx${s.maxMemMb}m): ${jar.originalName}`);
    const proc = spawn('java', args, {
      cwd: workDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    rt.proc = proc;
    rt.pid = proc.pid || null;
    rt.startedAt = Date.now();
    this._broadcastJson(rt, { t: 'status', status: 'starting', pid: rt.pid });

    const handleChunk = (isErr, chunk) => {
      const text = chunk.toString('utf8');
      const key = isErr ? 'stderrRemainder' : 'stdoutRemainder';
      const combined = rt[key] + text;
      const lines = combined.split(/\r?\n/);
      rt[key] = lines.pop() || '';
      for (const line of lines) {
        if (!line) continue;
        this._appendLog(rt, isErr ? `[ERR] ${line}` : line);
        const match = line.match(/@@WEBJ2ME_READY port=(\d+)@@/);
        if (match && rt.proc === proc) {
          const port = Number(match[1]);
          this._connectBridge(s, rt, proc, port);
        }
      }
    };

    proc.stdout.on('data', (d) => handleChunk(false, d));
    proc.stderr.on('data', (d) => handleChunk(true, d));

    proc.on('error', (err) => {
      this._appendLog(rt, `[System] Process error: ${err.message}`);
    });

    proc.on('exit', (code, signal) => {
      if (rt.proc !== proc) {
        return;
      }
      rt.lastExitCode = code;
      this._appendLog(rt, `[System] Process exited (code=${code}, signal=${signal || 'none'})`);
      if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
        rt.tcpSocket.destroy();
      }
      rt.tcpSocket = null;
      rt.proc = null;
      rt.pid = null;
      rt.status = 'stopped';
      this._broadcastJson(rt, { t: 'status', status: 'stopped', exitCode: code });

      if (!rt.stoppingIntentional && s.autoRestart) {
        const now = Date.now();
        rt.crashTimes = rt.crashTimes.filter((ts) => now - ts < 60000);
        rt.crashTimes.push(now);
        if (rt.crashTimes.length <= 5) {
          this._appendLog(rt, '[System] Auto-restarting in 2.5s...');
          rt.restartTimer = setTimeout(() => {
            rt.restartTimer = null;
            this.startSession(s.id).catch((e) => {
              this._appendLog(rt, `[System] Auto-restart failed: ${e.message}`);
            });
          }, 2500);
        } else {
          this._appendLog(rt, '[System] Too many crashes within 60s; auto-restart paused.');
        }
      }
    });

    return this._serializeSession(s);
  }

  _connectBridge(session, rt, proc, port) {
    if (rt.proc !== proc) {
      return;
    }
    const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
      if (rt.proc !== proc) {
        sock.destroy();
        return;
      }
      sock.setNoDelay(true);
      rt.tcpSocket = sock;
      rt.status = 'running';
      this._appendLog(rt, `[System] Bridge connected on 127.0.0.1:${port}`);
      this._broadcastJson(rt, { t: 'status', status: 'running', pid: rt.pid, startedAt: rt.startedAt });
      this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
      this._sendRawCommand(rt, { t: 'snapshot' });
    });

    sock.on('data', (chunk) => {
      if (rt.proc !== proc) return;
      rt.tcpBuf = Buffer.concat([rt.tcpBuf, chunk]);
      while (rt.tcpBuf.length >= 5) {
        const pktType = rt.tcpBuf.readUInt8(0);
        const pktLen = rt.tcpBuf.readUInt32BE(1);
        if (pktLen > 16 * 1024 * 1024) {
          this._appendLog(rt, `[System] Invalid bridge packet length: ${pktLen}`);
          sock.destroy();
          return;
        }
        if (rt.tcpBuf.length < 5 + pktLen) {
          break;
        }
        const payload = rt.tcpBuf.subarray(5, 5 + pktLen);
        rt.tcpBuf = rt.tcpBuf.subarray(5 + pktLen);
        this._handleBridgePacket(rt, pktType, payload);
      }
    });

    sock.on('error', (err) => {
      if (rt.proc === proc) {
        this._appendLog(rt, `[System] Bridge socket error: ${err.message}`);
      }
    });
  }

  _handleBridgePacket(rt, pktType, payload) {
    if (pktType === PACKET_FRAME) {
      const frameCopy = Buffer.from(payload);
      rt.lastFrame = frameCopy;
      rt.lastFrameAt = Date.now();
      for (const ws of rt.viewers) {
        if (ws.readyState === 1) {
          ws.send(frameCopy, { binary: true });
        }
      }
    } else if (pktType === PACKET_META) {
      try {
        const meta = JSON.parse(payload.toString('utf8'));
        rt.displayInfo = meta;
        const uptimeMs = rt.startedAt ? Date.now() - rt.startedAt : 0;
        this._broadcastJson(rt, {
          t: 'meta',
          ...meta,
          status: rt.status,
          uptimeMs,
        });
      } catch (_) {
      }
    }
  }

  async stopSession(id) {
    const rt = this.runtimes.get(id);
    const s = this.sessions.find((x) => x.id === id);
    if (!rt) {
      return s ? this._serializeSession(s) : null;
    }
    if (rt.restartTimer) {
      clearTimeout(rt.restartTimer);
      rt.restartTimer = null;
    }
    rt.stoppingIntentional = true;

    const proc = rt.proc;
    if (!proc) {
      rt.status = 'stopped';
      return s ? this._serializeSession(s) : null;
    }

    if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
      this._sendRawCommand(rt, { t: 'quit' });
    }

    await new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (!finished) {
          finished = true;
          clearTimeout(killTimer);
          resolve();
        }
      };
      proc.once('exit', done);
      const killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch (_) {}
        done();
      }, 2500);
    });

    return s ? this._serializeSession(s) : null;
  }

  async restartSession(id) {
    await this.stopSession(id);
    return this.startSession(id);
  }

  async resetRms(id) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) {
      throw new Error('Không tìm thấy phiên');
    }
    const rt = this._ensureRuntime(id);
    const wasRunning = rt.status === 'running' || rt.status === 'starting';
    if (wasRunning) {
      await this.stopSession(id);
    }
    const workDir = this._sessionWorkDir(id);
    for (const sub of ['rms', 'config', 'freej2me_system']) {
      const target = path.join(workDir, sub);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
    rt.lastFrame = null;
    rt.displayInfo = null;
    this._appendLog(rt, '[System] Đã xóa bộ nhớ RMS & cài đặt riêng của phiên.');
    if (wasRunning) {
      return this.startSession(id);
    }
    return this._serializeSession(s);
  }

  attachViewer(id, ws) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) {
      return false;
    }
    const rt = this._ensureRuntime(id);
    rt.viewers.add(ws);
    if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
      this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
    }

    ws.send(JSON.stringify({
      t: 'init',
      session: this._serializeSession(s),
      logs: rt.logs.slice(-100),
    }));

    if (rt.lastFrame) {
      ws.send(rt.lastFrame, { binary: true });
    }
    if (rt.displayInfo) {
      ws.send(JSON.stringify({
        t: 'meta',
        ...rt.displayInfo,
        status: rt.status,
        uptimeMs: rt.startedAt ? Date.now() - rt.startedAt : 0,
      }));
    }
    return true;
  }

  detachViewer(id, ws) {
    const rt = this.runtimes.get(id);
    if (!rt) return;
    rt.viewers.delete(ws);
    if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
      this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
    }
  }

  sendInput(id, msg) {
    const rt = this.runtimes.get(id);
    const s = this.sessions.find((x) => x.id === id);
    if (!rt || !s || !msg || typeof msg.t !== 'string') {
      return false;
    }

    const allowed = new Set(['key', 'keyTap', 'ptr', 'text', 'cmd', 'snapshot', 'fps', 'pause', 'resize']);
    if (!allowed.has(msg.t)) {
      return false;
    }

    if (msg.t === 'resize') {
      s.width = clampInt(msg.w, 96, 1080, s.width);
      s.height = clampInt(msg.h, 96, 1920, s.height);
      this._saveSessions();
      msg = { t: 'resize', w: s.width, h: s.height };
    } else if (msg.t === 'fps') {
      if (msg.active !== undefined) s.activeFps = clampInt(msg.active, 1, 60, s.activeFps);
      if (msg.idle !== undefined) s.idleFps = clampInt(msg.idle, 1, 60, s.idleFps);
      this._saveSessions();
      msg = { t: 'fps', active: s.activeFps, idle: s.idleFps };
    }

    return this._sendRawCommand(rt, msg);
  }

  getScreenshot(id) {
    const rt = this.runtimes.get(id);
    return rt ? rt.lastFrame : null;
  }

  getLogs(id) {
    const rt = this.runtimes.get(id);
    return rt ? [...rt.logs] : [];
  }

  _sendRawCommand(rt, obj) {
    if (!rt.tcpSocket || rt.tcpSocket.destroyed) {
      return false;
    }
    try {
      rt.tcpSocket.write(`${JSON.stringify(obj)}\n`, 'utf8');
      return true;
    } catch (_) {
      return false;
    }
  }

  _appendLog(rt, line) {
    const stamped = `${new Date().toISOString().slice(11, 19)} ${line}`;
    rt.logs.push(stamped);
    if (rt.logs.length > MAX_LOGS) {
      rt.logs.splice(0, rt.logs.length - MAX_LOGS);
    }
    this._broadcastJson(rt, { t: 'log', line: stamped });
  }

  _broadcastJson(rt, obj) {
    if (!rt.viewers.size) return;
    const str = JSON.stringify(obj);
    for (const ws of rt.viewers) {
      if (ws.readyState === 1) {
        ws.send(str);
      }
    }
  }

  async shutdownAll() {
    clearInterval(this.snapshotTimer);
    const ids = Array.from(this.runtimes.keys());
    await Promise.all(ids.map((id) => this.stopSession(id)));
  }
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

module.exports = SessionManager;
