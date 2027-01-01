const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const MAX_LOGS = 500;
const PACKET_FRAME = 1;
const PACKET_META = 2;
const WS_BACKPRESSURE_BYTES = 128 * 1024;
const OPTIMAL_WIDTH = 240;
const OPTIMAL_HEIGHT = 320;
const OPTIMAL_ACTIVE_FPS = 24;
const OPTIMAL_IDLE_FPS = 4;
const OPTIMAL_MAX_MEM_MB = 128;

class SessionManager {
  constructor({ dataDir, javaBridgeBuild, freej2meJar, jarManager, proxyManager = null, allowDirectIp = false, getRamGuardConfig = null }) {
    this.dataDir = dataDir;
    this.sessionsDir = path.join(dataDir, 'sessions');
    this.sessionsFile = path.join(dataDir, 'sessions.json');
    this.javaBridgeBuild = javaBridgeBuild;
    this.freej2meJar = freej2meJar;
    this.jarManager = jarManager;
    this.proxyManager = proxyManager;
    this.allowDirectIp = Boolean(allowDirectIp);
    this.getRamGuardConfig = typeof getRamGuardConfig === 'function'
      ? getRamGuardConfig
      : () => ({ maxTotalSessionRamMb: 2048 });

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

    this.afkHeartbeatTimer = setInterval(() => {
      for (const s of this.sessions) {
        const rt = this.runtimes.get(s.id);
        if (rt && rt.status === 'running' && rt.viewers.size === 0) {
          if (!rt.afkSince) {
            rt.afkSince = Date.now();
          }
          rt.afkHeartbeatCount += 1;
          const up = formatShortDuration(rt.startedAt ? Date.now() - rt.startedAt : 0);
          const ramTxt = rt.rssMb !== null && rt.rssMb !== undefined ? `${rt.rssMb}MB` : '?';
          const fpsTxt = rt.displayInfo && rt.displayInfo.realFps !== undefined ? `${rt.displayInfo.realFps}` : '?';
          const sockTxt = rt.lastSocketTarget ? ` · TCP ${rt.lastSocketTarget}` : '';
          this._appendLog(
            rt,
            `[AFK-Check #${rt.afkHeartbeatCount}] Vẫn đang treo ngầm · Uptime ${up} · RAM ${ramTxt} · Game ${fpsTxt} FPS${sockTxt}`
          );
        }
      }
    }, 60000);

    this._samplingRss = false;
    this.rssTimer = setInterval(() => {
      this._sampleProcessMemory();
    }, 10000);
  }

  _loadSessions() {
    try {
      if (fs.existsSync(this.sessionsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
        if (Array.isArray(parsed)) {
          let migrated = false;
          const list = parsed.map((s) => {
            if (s && !s.ownerId) {
              migrated = true;
              return { ...s, ownerId: 'usr_admin' };
            }
            return s;
          });
          if (migrated) {
            fs.writeFileSync(this.sessionsFile, JSON.stringify(list, null, 2), 'utf8');
          }
          return list;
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
        rssMb: null,
        lastRawLog: null,
        lastRawRepeat: 1,
        afkSince: null,
        afkHeartbeatCount: 0,
        lastSocketTarget: null,
        lastSocketAt: null,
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
    const ownerId = s.ownerId || 'usr_admin';
    const proxy = s.proxyId && this.proxyManager ? this.proxyManager.getProxy(s.proxyId, ownerId) : null;
    const proxyLabel = proxy
      ? `${proxy.type.toUpperCase()} ${proxy.host}:${proxy.port}${proxy.username ? ` (${proxy.username})` : ''}${proxy.label ? ` #${proxy.label}` : ''}`
      : (this.allowDirectIp ? '🌐 IP gốc (Direct)' : '⚠ Chưa gán Proxy');
    const uptimeMs = rt.status === 'running' && rt.startedAt ? Date.now() - rt.startedAt : 0;
    return {
      ...s,
      ownerId,
      proxyId: proxy ? proxy.id : null,
      proxyLabel,
      proxyExitIp: proxy && proxy.lastCheck ? proxy.lastCheck.exitIp || null : null,
      wantedRunning: Boolean(s.wantedRunning),
      jarName: jar ? jar.midletName : '(JAR đã xóa)',
      jarFile: jar ? jar.originalName : '',
      jarIcon: jar ? jar.iconDataUrl : '',
      status: rt.status,
      pid: rt.pid,
      rssMb: rt.rssMb,
      startedAt: rt.startedAt,
      uptimeMs,
      viewerCount: rt.viewers.size,
      hasFrame: Boolean(rt.lastFrame),
      lastFrameAt: rt.lastFrameAt,
      displayInfo: rt.displayInfo,
      lastExitCode: rt.lastExitCode,
      afkSince: rt.afkSince,
      afkHeartbeatCount: rt.afkHeartbeatCount,
      lastSocketTarget: rt.lastSocketTarget,
    };
  }

  listSessions(ownerId = null) {
    const list = ownerId ? this.sessions.filter((s) => (s.ownerId || 'usr_admin') === ownerId) : this.sessions;
    return list.map((s) => this._serializeSession(s));
  }

  getSession(id) {
    const s = this.sessions.find((x) => x.id === id);
    return s ? this._serializeSession(s) : null;
  }

  canCustomPerf(user) {
    return Boolean(!user || user.role === 'admin' || user.allowCustomPerf);
  }

  getServerRamStatus() {
    const cfg = this.getRamGuardConfig() || {};
    const maxTotalSessionRamMb = clampInt(cfg.maxTotalSessionRamMb, 0, 65536, 2048);
    let usedSessionRamMb = 0;
    let runningCount = 0;
    for (const s of this.sessions) {
      const rt = this.runtimes.get(s.id);
      if (rt && (rt.status === 'running' || rt.status === 'starting')) {
        runningCount += 1;
        usedSessionRamMb += Number.isFinite(rt.rssMb) ? rt.rssMb : s.maxMemMb;
      }
    }
    const totalMb = Math.round(os.totalmem() / (1024 * 1024));
    const freeMb = Math.round(os.freemem() / (1024 * 1024));
    const usedPct = maxTotalSessionRamMb > 0 ? Math.round((usedSessionRamMb / maxTotalSessionRamMb) * 100) : 0;
    const isFull = maxTotalSessionRamMb > 0 && usedSessionRamMb >= maxTotalSessionRamMb;
    const reason = isFull
      ? `Tổng RAM tất cả acc đang treo đã đạt giới hạn (${usedSessionRamMb} MB / ${maxTotalSessionRamMb} MB). Tạm khóa tạo/chạy thêm phiên mới!`
      : null;
    return {
      usedSessionRamMb,
      maxTotalSessionRamMb,
      runningCount,
      usedPct,
      isFull,
      reason,
      totalMb,
      freeMb,
    };
  }

  assertServerRamAvailable(actor = null) {
    const ram = this.getServerRamStatus();
    if (ram.isFull) {
      const msg = actor && actor.role === 'admin'
        ? ram.reason
        : 'Máy chủ hiện đang quá tải, tạm khóa tạo/chạy thêm phiên mới. Vui lòng thử lại sau hoặc liên hệ Admin!';
      const err = new Error(msg);
      err.statusCode = 503;
      throw err;
    }
  }

  createSession(opts = {}, owner = null) {
    this.assertServerRamAvailable(owner);

    const jar = this.jarManager.getJar(opts.jarId);
    if (!jar) {
      throw new Error('Không tìm thấy file .jar được chọn');
    }

    const ownerId = owner ? owner.id : (opts.ownerId || 'usr_admin');
    if (owner && owner.maxSessions) {
      const ownedCount = this.sessions.filter((s) => (s.ownerId || 'usr_admin') === ownerId).length;
      if (ownedCount >= owner.maxSessions) {
        throw new Error(`Bạn đã đạt giới hạn tối đa ${owner.maxSessions} phiên treo`);
      }
    }

    const canUseDirect = this.allowDirectIp && owner && owner.role === 'admin';
    let proxyId = null;
    if (opts.proxyId) {
      const foundProxy = this.proxyManager && this.proxyManager.getProxy(opts.proxyId, ownerId);
      if (!foundProxy) {
        throw new Error('Proxy được chọn không tồn tại hoặc không thuộc tài khoản của bạn');
      }
      proxyId = foundProxy.id;
    } else if (!canUseDirect) {
      throw new Error('Bắt buộc chọn Proxy riêng của bạn (IP gốc máy chủ đã bị tắt)');
    }

    const allowCustom = this.canCustomPerf(owner);
    const width = allowCustom ? clampInt(opts.width, 96, 1080, OPTIMAL_WIDTH) : OPTIMAL_WIDTH;
    const height = allowCustom ? clampInt(opts.height, 96, 1920, OPTIMAL_HEIGHT) : OPTIMAL_HEIGHT;
    const activeFps = allowCustom ? clampInt(opts.activeFps, 1, 60, OPTIMAL_ACTIVE_FPS) : OPTIMAL_ACTIVE_FPS;
    const idleFps = allowCustom ? clampInt(opts.idleFps, 1, 60, OPTIMAL_IDLE_FPS) : OPTIMAL_IDLE_FPS;
    const maxMemMb = allowCustom ? clampInt(opts.maxMemMb, 64, 1024, OPTIMAL_MAX_MEM_MB) : OPTIMAL_MAX_MEM_MB;

    const id = `acc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const session = {
      id,
      ownerId,
      name: String(opts.name || jar.midletName || 'Phiên mới').trim().slice(0, 60),
      jarId: jar.id,
      proxyId,
      width,
      height,
      activeFps,
      idleFps,
      maxMemMb,
      autoRestart: opts.autoRestart !== false,
      wantedRunning: false,
      createdAt: new Date().toISOString(),
    };

    this.sessions.push(session);
    this._saveSessions();
    this._ensureRuntime(id);
    this._sessionWorkDir(id);
    return this._serializeSession(session);
  }

  updateSession(id, patch = {}, actor = null) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) {
      throw new Error('Không tìm thấy phiên');
    }
    const wantsPerfChange =
      (patch.width !== undefined && Number(patch.width) !== OPTIMAL_WIDTH) ||
      (patch.height !== undefined && Number(patch.height) !== OPTIMAL_HEIGHT) ||
      (patch.activeFps !== undefined && Number(patch.activeFps) !== OPTIMAL_ACTIVE_FPS) ||
      (patch.idleFps !== undefined && Number(patch.idleFps) !== OPTIMAL_IDLE_FPS) ||
      (patch.maxMemMb !== undefined && Number(patch.maxMemMb) !== OPTIMAL_MAX_MEM_MB);
    if (!this.canCustomPerf(actor) && wantsPerfChange) {
      const err = new Error('Tài khoản của bạn đang bị khóa cấu hình tối ưu mặc định (240×320 · 24/4 FPS · 128MB). Liên hệ Admin nếu cần mở tùy chỉnh.');
      err.statusCode = 403;
      throw err;
    }

    if (typeof patch.name === 'string' && patch.name.trim()) {
      s.name = patch.name.trim().slice(0, 60);
    }
    if (patch.jarId && this.jarManager.getJar(patch.jarId)) {
      s.jarId = patch.jarId;
    }
    if (patch.proxyId !== undefined) {
      const ownerId = s.ownerId || 'usr_admin';
      const canUseDirect = this.allowDirectIp && actor && actor.role === 'admin';
      if (!patch.proxyId) {
        if (!canUseDirect) {
          throw new Error('Không thể bỏ Proxy — IP gốc máy chủ đã bị tắt');
        }
        s.proxyId = null;
      } else {
        const foundProxy = this.proxyManager && this.proxyManager.getProxy(patch.proxyId, ownerId);
        if (!foundProxy) {
          throw new Error('Proxy được chọn không tồn tại hoặc không thuộc tài khoản của bạn');
        }
        s.proxyId = foundProxy.id;
      }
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

  async deleteSessionsByOwner(ownerId) {
    if (!ownerId) return 0;
    const owned = this.sessions.filter((s) => (s.ownerId || 'usr_admin') === ownerId);
    for (const s of owned) {
      await this.deleteSession(s.id, true);
    }
    return owned.length;
  }

  async clearProxyFromSessions(proxyId) {
    let changed = false;
    for (const s of this.sessions) {
      if (s.proxyId === proxyId) {
        s.proxyId = null;
        s.wantedRunning = false;
        changed = true;
        const rt = this.runtimes.get(s.id);
        if (rt && (rt.status === 'running' || rt.status === 'starting')) {
          this._appendLog(rt, '[System] Proxy đã bị xóa — dừng phiên để không lộ IP gốc máy chủ.');
          await this.stopSession(s.id, { preserveWanted: false });
        }
      }
    }
    if (changed) {
      this._saveSessions();
    }
  }

  async startSession(id, actor = null) {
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

    const ownerId = s.ownerId || 'usr_admin';
    const proxy = s.proxyId && this.proxyManager ? this.proxyManager.getProxy(s.proxyId, ownerId) : null;
    if (!proxy && !this.allowDirectIp) {
      throw new Error('Phiên chưa có Proxy hợp lệ — không cho phép chạy bằng IP gốc máy chủ');
    }

    const rt = this._ensureRuntime(id);
    if (rt.restartTimer) {
      clearTimeout(rt.restartTimer);
      rt.restartTimer = null;
    }
    if (rt.status === 'running' || rt.status === 'starting') {
      return this._serializeSession(s);
    }

    this.assertServerRamAvailable(actor);

    if (!s.wantedRunning) {
      s.wantedRunning = true;
      this._saveSessions();
    }

    rt.status = 'starting';
    rt.stoppingIntentional = false;
    rt.lastExitCode = null;
    rt.rssMb = null;
    rt.tcpBuf = Buffer.alloc(0);
    rt.stdoutRemainder = '';
    rt.stderrRemainder = '';
    rt.lastRawLog = null;
    rt.lastRawRepeat = 1;
    rt.afkSince = null;
    rt.afkHeartbeatCount = 0;
    rt.lastSocketTarget = null;
    rt.lastSocketAt = null;
    const workDir = this._sessionWorkDir(id);
    const cp = `${this.javaBridgeBuild}${path.delimiter}${this.freej2meJar}`;

    const proxyProps = [];
    if (proxy) {
      proxyProps.push(
        `-Dwebj2me.proxy.type=${proxy.type}`,
        `-Dwebj2me.proxy.host=${proxy.host}`,
        `-Dwebj2me.proxy.port=${proxy.port}`,
        '-Djdk.http.auth.tunneling.disabledSchemes=',
        '-Djdk.http.auth.proxying.disabledSchemes='
      );
      if (proxy.username) {
        proxyProps.push(`-Dwebj2me.proxy.user=${proxy.username}`);
        proxyProps.push(`-Dwebj2me.proxy.pass=${proxy.password || ''}`);
      }
      if (proxy.type === 'socks4') {
        proxyProps.push('-DsocksProxyVersion=4');
      }
    }

    const args = [
      '-Djava.awt.headless=true',
      '-Xms24m',
      `-Xmx${s.maxMemMb}m`,
      '-XX:+UseSerialGC',
      '-XX:-OmitStackTraceInFastThrow',
      '-XX:MaxMetaspaceSize=64m',
      '-XX:ReservedCodeCacheSize=32m',
      '-XX:MinHeapFreeRatio=10',
      '-XX:MaxHeapFreeRatio=25',
      '-Dfile.encoding=UTF-8',
      ...proxyProps,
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

    if (proxy) {
      this._appendLog(
        rt,
        `[System] Proxy: ${proxy.type.toUpperCase()} ${proxy.host}:${proxy.port}${proxy.username ? ` (${proxy.username})` : ''}`
      );
    }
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
        const sockMatch = line.match(/\[WebJ2ME-Net\] Socket connected:\s*([^\s]+)/);
        if (sockMatch && rt.proc === proc) {
          rt.lastSocketTarget = sockMatch[1];
          rt.lastSocketAt = Date.now();
        }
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
      rt.rssMb = null;
      rt.afkSince = null;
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
        if (ws.readyState === 1 && ws.bufferedAmount <= WS_BACKPRESSURE_BYTES) {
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

  async stopSession(id, { preserveWanted = false } = {}) {
    const rt = this.runtimes.get(id);
    const s = this.sessions.find((x) => x.id === id);
    if (s && !preserveWanted && s.wantedRunning) {
      s.wantedRunning = false;
      this._saveSessions();
    }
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
      rt.rssMb = null;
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

    rt.rssMb = null;
    rt.afkSince = null;
    return s ? this._serializeSession(s) : null;
  }

  async stopAllSessions(ownerId = null) {
    const active = this.sessions.filter((s) => {
      if (ownerId && (s.ownerId || 'usr_admin') !== ownerId) return false;
      const rt = this.runtimes.get(s.id);
      return (rt && (rt.status === 'running' || rt.status === 'starting')) || s.wantedRunning;
    });
    await Promise.all(active.map((s) => this.stopSession(s.id, { preserveWanted: false })));
    return this.listSessions(ownerId);
  }

  async startAllSessions(ownerId = null, actor = null) {
    const targets = this.sessions.filter((s) => {
      if (ownerId && (s.ownerId || 'usr_admin') !== ownerId) return false;
      const rt = this.runtimes.get(s.id);
      return !rt || rt.status === 'stopped';
    });
    for (let i = 0; i < targets.length; i++) {
      try {
        await this.startSession(targets[i].id, actor);
      } catch (err) {
        console.error(`[SessionManager] startAll failed for ${targets[i].id}:`, err.message);
      }
      if (i + 1 < targets.length) {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    return this.listSessions(ownerId);
  }

  async resumeWantedSessions() {
    const toResume = this.sessions.filter((s) => s.wantedRunning === true);
    if (toResume.length === 0) return;
    console.log(`[SessionManager] Auto-resuming ${toResume.length} session(s)...`);
    for (let i = 0; i < toResume.length; i++) {
      const s = toResume[i];
      try {
        await this.startSession(s.id);
      } catch (err) {
        console.error(`[SessionManager] Failed to auto-resume ${s.id}:`, err.message);
      }
      if (i + 1 < toResume.length) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }

  _sampleProcessMemory() {
    if (this._samplingRss) return;
    const pidEntries = [];
    for (const s of this.sessions) {
      const rt = this.runtimes.get(s.id);
      if (rt && (rt.status === 'running' || rt.status === 'starting') && rt.pid) {
        pidEntries.push({ id: s.id, rt, pid: rt.pid });
      }
    }
    if (pidEntries.length === 0) return;

    if (process.platform === 'win32') {
      this._samplingRss = true;
      const filter = pidEntries.map((e) => `ProcessId=${e.pid}`).join(' OR ');
      const cmd = `Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object ProcessId,WorkingSetSize | ConvertTo-Json -Compress`;
      execFile('powershell', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
        this._samplingRss = false;
        if (err || !stdout || !stdout.trim()) return;
        try {
          const parsed = JSON.parse(stdout.trim());
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          const map = new Map();
          for (const r of rows) {
            if (r && r.ProcessId) {
              map.set(Number(r.ProcessId), Math.round(Number(r.WorkingSetSize || 0) / (1024 * 1024)));
            }
          }
          for (const e of pidEntries) {
            if (map.has(e.pid)) {
              e.rt.rssMb = map.get(e.pid);
            }
          }
        } catch (_) {}
      });
    } else {
      for (const e of pidEntries) {
        try {
          const statusTxt = fs.readFileSync(`/proc/${e.pid}/status`, 'utf8');
          const m = statusTxt.match(/VmRSS:\s+(\d+)\s+kB/);
          if (m) {
            e.rt.rssMb = Math.round(Number(m[1]) / 1024);
          }
        } catch (_) {}
      }
    }
  }

  async restartSession(id, actor = null) {
    await this.stopSession(id);
    return this.startSession(id, actor);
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
    if (rt.afkSince && rt.status === 'running') {
      const afkMs = Math.max(0, Date.now() - rt.afkSince);
      rt.afkSince = null;
      this._appendLog(
        rt,
        `[AFK] Mở lại web — phiên đã treo ngầm liên tục ${formatShortDuration(afkMs)} không gián đoạn (PID ${rt.pid})`
      );
    }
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
    const s = this.sessions.find((x) => x.id === id);
    rt.viewers.delete(ws);
    if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
      this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
    }
    if (rt.viewers.size === 0 && rt.status === 'running') {
      rt.afkSince = Date.now();
      rt.afkHeartbeatCount = 0;
      const idleFps = s ? s.idleFps : 4;
      this._appendLog(
        rt,
        `[AFK] Đã đóng tab trình duyệt (0 người xem) — game tiếp tục treo ngầm ở ${idleFps} FPS (PID ${rt.pid})`
      );
    }
  }

  sendInput(id, msg, actor = null) {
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
      if (!this.canCustomPerf(actor)) {
        return false;
      }
      s.width = clampInt(msg.w, 96, 1080, s.width);
      s.height = clampInt(msg.h, 96, 1920, s.height);
      this._saveSessions();
      msg = { t: 'resize', w: s.width, h: s.height };
    } else if (msg.t === 'fps') {
      if (!this.canCustomPerf(actor)) {
        return false;
      }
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
    const ts = new Date().toISOString().slice(11, 19);
    if (line === rt.lastRawLog && rt.logs.length > 0) {
      rt.lastRawRepeat += 1;
      const count = rt.lastRawRepeat;
      const stamped = `${ts} ${line} (x${count})`;
      rt.logs[rt.logs.length - 1] = stamped;
      if (count === 2 || count === 5 || count === 10 || count === 25 || count === 50 || count % 100 === 0) {
        this._broadcastJson(rt, { t: 'log', line: stamped });
      }
      return;
    }

    rt.lastRawLog = line;
    rt.lastRawRepeat = 1;
    const stamped = `${ts} ${line}`;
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
    clearInterval(this.afkHeartbeatTimer);
    clearInterval(this.rssTimer);
    const ids = Array.from(this.runtimes.keys());
    await Promise.all(ids.map((id) => this.stopSession(id, { preserveWanted: true })));
  }
}

function formatShortDuration(ms) {
  const sec = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

module.exports = SessionManager;
