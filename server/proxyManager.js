const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');

const SUPPORTED_TYPES = new Set(['socks5', 'http', 'socks4']);

class ProxyManager {
  constructor(dataDir) {
    this.proxiesFile = path.join(dataDir, 'proxies.json');
    fs.mkdirSync(dataDir, { recursive: true });
    this.proxies = this._loadProxies();
  }

  _loadProxies() {
    try {
      if (fs.existsSync(this.proxiesFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.proxiesFile, 'utf8'));
        if (Array.isArray(parsed)) {
          let migrated = false;
          const list = parsed
            .filter((p) => p && p.id && p.host && p.port)
            .map((p) => {
              if (!p.ownerId) {
                migrated = true;
                return { ...p, ownerId: 'usr_admin' };
              }
              return p;
            });
          if (migrated) {
            fs.writeFileSync(this.proxiesFile, JSON.stringify(list, null, 2), 'utf8');
          }
          return list;
        }
      }
    } catch (err) {
      console.error('[ProxyManager] Failed to load proxies.json:', err.message);
    }
    return [];
  }

  _saveProxies() {
    fs.writeFileSync(this.proxiesFile, JSON.stringify(this.proxies, null, 2), 'utf8');
  }

  _sanitize(p, sessions = []) {
    const usedBy = sessions.filter((s) => s.proxyId === p.id);
    const activeBy = usedBy.filter((s) => s.status === 'running' || s.status === 'starting');
    return {
      id: p.id,
      ownerId: p.ownerId || 'usr_admin',
      type: p.type,
      host: p.host,
      port: p.port,
      username: p.username || '',
      hasAuth: Boolean(p.username),
      label: p.label || '',
      createdAt: p.createdAt,
      lastCheck: p.lastCheck || null,
      usedByCount: usedBy.length,
      activeByCount: activeBy.length,
    };
  }

  listProxies(sessions = [], ownerId = null) {
    const list = ownerId ? this.proxies.filter((p) => p.ownerId === ownerId) : this.proxies;
    return list.map((p) => this._sanitize(p, sessions));
  }

  getProxy(id, ownerId = null) {
    const found = this.proxies.find((p) => p.id === id);
    if (!found) return null;
    if (ownerId && found.ownerId !== ownerId) return null;
    return { ...found };
  }

  getPublicProxy(id, sessions = [], ownerId = null) {
    const found = this.proxies.find((p) => p.id === id);
    if (!found) return null;
    if (ownerId && found.ownerId !== ownerId) return null;
    return this._sanitize(found, sessions);
  }

  parseProxyLine(rawLine, defaultType = 'socks5') {
    let line = String(rawLine || '').trim();
    if (!line || line.startsWith('#')) {
      return null;
    }

    let label = '';
    const wsHash = line.match(/^(.*?)\s+#(.*)$/);
    if (wsHash) {
      line = wsHash[1].trim();
      label = wsHash[2].trim().slice(0, 50);
    }

    let type = SUPPORTED_TYPES.has(defaultType) ? defaultType : 'socks5';
    const schemeMatch = line.match(/^([a-zA-Z0-9]+):\/\/(.+)$/);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      if (scheme === 'https') type = 'http';
      else if (scheme === 'socks4a') type = 'socks4';
      else if (SUPPORTED_TYPES.has(scheme)) type = scheme;
      else throw new Error(`Giao thức proxy không hỗ trợ: ${scheme}`);
      line = schemeMatch[2].trim();
    }

    // Strip optional trailing /path or #fragment on URL-style inputs
    if (!wsHash) {
      const hashAfterPort = line.match(/^([^#]+?:\d+)#(.*)$/);
      if (hashAfterPort) {
        line = hashAfterPort[1].trim();
        label = hashAfterPort[2].trim().slice(0, 50);
      }
    }
    line = line.replace(/\/+$/, '');

    let host = '';
    let portStr = '';
    let username = '';
    let password = '';

    const atIdx = line.lastIndexOf('@');
    if (atIdx !== -1) {
      const authPart = line.slice(0, atIdx);
      const hostPortPart = line.slice(atIdx + 1);
      const colonAuth = authPart.indexOf(':');
      if (colonAuth >= 0) {
        username = decodeSafe(authPart.slice(0, colonAuth));
        password = decodeSafe(authPart.slice(colonAuth + 1));
      } else {
        username = decodeSafe(authPart);
      }
      ({ host, portStr } = splitHostPort(hostPortPart));
    } else if (line.startsWith('[')) {
      ({ host, portStr } = splitHostPort(line));
    } else {
      const parts = line.split(':');
      if (parts.length === 2) {
        host = parts[0].trim();
        portStr = parts[1].trim();
      } else if (parts.length >= 4 && /^\d+$/.test(parts[1].trim())) {
        host = parts[0].trim();
        portStr = parts[1].trim();
        username = parts[2];
        password = parts.slice(3).join(':');
      } else {
        ({ host, portStr } = splitHostPort(line));
      }
    }

    const port = Number(portStr);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Định dạng proxy không hợp lệ: ${rawLine}`);
    }
    if (type === 'socks4') {
      password = '';
    }

    return {
      type,
      host,
      port,
      username,
      password,
      label,
    };
  }

  addBulkProxies(text, defaultType = 'socks5', sessions = [], ownerId = 'usr_admin', maxProxies = 0) {
    const rawLines = String(text || '').split(/\r?\n/);
    if (rawLines.length > 500) {
      throw new Error('Mỗi lần chỉ được dán tối đa 500 dòng proxy');
    }
    const added = [];
    const updated = [];
    const errors = [];
    let currentOwned = this.proxies.filter((p) => p.ownerId === ownerId).length;

    for (let i = 0; i < rawLines.length; i++) {
      const raw = rawLines[i].trim();
      if (!raw || raw.startsWith('#')) continue;
      try {
        const parsed = this.parseProxyLine(raw, defaultType);
        if (!parsed) continue;

        const existing = this.proxies.find(
          (p) =>
            p.ownerId === ownerId &&
            p.type === parsed.type &&
            p.host.toLowerCase() === parsed.host.toLowerCase() &&
            p.port === parsed.port &&
            (p.username || '') === (parsed.username || '')
        );
        if (existing) {
          existing.password = parsed.password;
          if (parsed.label) existing.label = parsed.label;
          updated.push(this._sanitize(existing, sessions));
        } else {
          if (maxProxies > 0 && currentOwned >= maxProxies) {
            throw new Error(`Kho proxy tối đa ${maxProxies} dòng mỗi tài khoản`);
          }
          const rec = {
            id: `px_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
            ownerId,
            ...parsed,
            createdAt: new Date().toISOString(),
            lastCheck: null,
          };
          this.proxies.push(rec);
          currentOwned += 1;
          added.push(this._sanitize(rec, sessions));
        }
      } catch (err) {
        errors.push(`Dòng ${i + 1}: ${err.message}`);
      }
    }

    if (added.length > 0 || updated.length > 0) {
      this._saveProxies();
    }
    if (added.length === 0 && updated.length === 0 && errors.length > 0) {
      throw new Error(errors[0]);
    }

    return {
      added,
      updated,
      errors,
      proxies: this.listProxies(sessions, ownerId),
    };
  }

  deleteProxy(id, ownerId = null) {
    const idx = this.proxies.findIndex((p) => p.id === id && (!ownerId || p.ownerId === ownerId));
    if (idx === -1) return false;
    this.proxies.splice(idx, 1);
    this._saveProxies();
    return true;
  }

  deleteProxiesByOwner(ownerId) {
    if (!ownerId) return 0;
    const before = this.proxies.length;
    this.proxies = this.proxies.filter((p) => p.ownerId !== ownerId);
    const removed = before - this.proxies.length;
    if (removed > 0) {
      this._saveProxies();
    }
    return removed;
  }

  async checkProxy(id, opts = {}, sessions = [], ownerId = null) {
    const proxy = this.proxies.find((p) => p.id === id && (!ownerId || p.ownerId === ownerId));
    if (!proxy) {
      throw new Error('Không tìm thấy proxy');
    }

    const gameHost = opts.gameHost || '112.213.85.101';
    const gamePort = Number(opts.gamePort || 19128);
    const ipEndpoints = opts.ipHost
      ? [{ host: opts.ipHost, port: Number(opts.ipPort || 80), path: opts.ipPath || '/' }]
      : [
          { host: 'api.ipify.org', port: 80, path: '/' },
          { host: 'ifconfig.me', port: 80, path: '/ip' },
        ];

    let exitIp = '';
    let latencyMs = null;
    let ipError = null;

    for (const ep of ipEndpoints) {
      const t0 = Date.now();
      try {
        exitIp = await this._fetchHttpViaProxy(proxy, ep.host, ep.port, ep.path, 7000);
        latencyMs = Date.now() - t0;
        ipError = null;
        break;
      } catch (err) {
        ipError = err.message;
      }
    }

    let gamePortOk = false;
    let gamePortMs = null;
    let gamePortError = null;
    const g0 = Date.now();
    try {
      const sock = await this.connectThroughProxy(proxy, gameHost, gamePort, 7000);
      gamePortMs = Date.now() - g0;
      gamePortOk = true;
      sock.destroy();
    } catch (err) {
      gamePortError = err.message;
    }

    const ok = Boolean(exitIp) || gamePortOk;
    proxy.lastCheck = {
      ok,
      exitIp: exitIp || null,
      latencyMs,
      gamePortOk,
      gamePortMs,
      error: !ok ? (gamePortError || ipError || 'Kết nối thất bại') : (!gamePortOk ? gamePortError : null),
      checkedAt: new Date().toISOString(),
    };
    this._saveProxies();
    return this._sanitize(proxy, sessions);
  }

  async checkAllProxies(opts = {}, sessions = [], ownerId = null) {
    const results = [];
    const targets = ownerId ? this.proxies.filter((p) => p.ownerId === ownerId) : this.proxies;
    for (const p of targets) {
      try {
        results.push(await this.checkProxy(p.id, opts, sessions, ownerId));
      } catch (_) {}
    }
    return results;
  }

  async _fetchHttpViaProxy(proxy, host, port, reqPath, timeoutMs) {
    const sock = await this.connectThroughProxy(proxy, host, port, timeoutMs);
    return new Promise((resolve, reject) => {
      let done = false;
      const chunks = [];
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          sock.destroy();
          reject(new Error('Hết thời gian chờ đọc IP'));
        }
      }, timeoutMs);

      sock.on('data', (chunk) => chunks.push(chunk));
      sock.on('error', (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      });
      sock.on('end', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const raw = Buffer.concat(chunks).toString('utf8');
        const splitIdx = raw.indexOf('\r\n\r\n');
        if (splitIdx === -1) {
          return reject(new Error('Phản hồi HTTP không hợp lệ'));
        }
        const body = raw.slice(splitIdx + 4).trim().split(/\s+/)[0];
        if (!body || body.length > 64) {
          return reject(new Error('Không đọc được IP đầu ra'));
        }
        resolve(body);
      });

      const req = `GET ${reqPath} HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: curl/8.0\r\nConnection: close\r\n\r\n`;
      sock.write(req);
    });
  }

  connectThroughProxy(proxy, targetHost, targetPort, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const sock = net.createConnection({ host: proxy.host, port: proxy.port });
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          sock.destroy();
          reject(new Error(`Timeout kết nối proxy ${proxy.host}:${proxy.port}`));
        }
      }, timeoutMs);

      const fail = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          sock.destroy();
          reject(err);
        }
      };

      sock.once('error', fail);

      sock.once('connect', () => {
        sock.setNoDelay(true);
        if (proxy.type === 'socks5') {
          this._handshakeSocks5(sock, proxy, targetHost, targetPort, (err) => {
            if (err) return fail(err);
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              sock.removeListener('error', fail);
              resolve(sock);
            }
          });
        } else if (proxy.type === 'http') {
          this._handshakeHttpConnect(sock, proxy, targetHost, targetPort, (err) => {
            if (err) return fail(err);
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              sock.removeListener('error', fail);
              resolve(sock);
            }
          });
        } else if (proxy.type === 'socks4') {
          this._handshakeSocks4(sock, proxy, targetHost, targetPort, (err) => {
            if (err) return fail(err);
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              sock.removeListener('error', fail);
              resolve(sock);
            }
          });
        } else {
          fail(new Error(`Unsupported proxy type: ${proxy.type}`));
        }
      });
    });
  }

  _handshakeSocks5(sock, proxy, targetHost, targetPort, cb) {
    let stage = 'greeting';
    let buf = Buffer.alloc(0);
    const hasAuth = Boolean(proxy.username);

    const cleanup = () => {
      sock.removeListener('data', onData);
      sock.removeListener('close', onClose);
    };

    const onClose = () => {
      cleanup();
      cb(new Error('SOCKS5 proxy đóng kết nối'));
    };

    const sendConnect = () => {
      stage = 'connect';
      const isV4 = net.isIPv4(targetHost);
      const hostBuf = isV4
        ? Buffer.from(targetHost.split('.').map(Number))
        : Buffer.from(targetHost, 'utf8');
      const req = Buffer.alloc(4 + (isV4 ? 4 : 1 + hostBuf.length) + 2);
      req[0] = 0x05;
      req[1] = 0x01;
      req[2] = 0x00;
      if (isV4) {
        req[3] = 0x01;
        hostBuf.copy(req, 4);
        req.writeUInt16BE(targetPort, 8);
      } else {
        req[3] = 0x03;
        req[4] = hostBuf.length;
        hostBuf.copy(req, 5);
        req.writeUInt16BE(targetPort, 5 + hostBuf.length);
      }
      sock.write(req);
    };

    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 'greeting') {
        if (buf.length < 2) return;
        const ver = buf[0];
        const method = buf[1];
        buf = buf.subarray(2);
        if (ver !== 0x05) {
          cleanup();
          return cb(new Error('SOCKS5 version mismatch'));
        }
        if (method === 0x02) {
          stage = 'auth';
          const u = Buffer.from(proxy.username || '', 'utf8');
          const p = Buffer.from(proxy.password || '', 'utf8');
          const pkt = Buffer.alloc(3 + u.length + p.length);
          pkt[0] = 0x01;
          pkt[1] = u.length;
          u.copy(pkt, 2);
          pkt[2 + u.length] = p.length;
          p.copy(pkt, 3 + u.length);
          sock.write(pkt);
        } else if (method === 0x00) {
          sendConnect();
        } else {
          cleanup();
          return cb(new Error(`SOCKS5 từ chối phương thức xác thực (${method})`));
        }
      }

      if (stage === 'auth') {
        if (buf.length < 2) return;
        const status = buf[1];
        buf = buf.subarray(2);
        if (status !== 0x00) {
          cleanup();
          return cb(new Error('Sai user/pass SOCKS5 proxy'));
        }
        sendConnect();
      }

      if (stage === 'connect') {
        if (buf.length < 4) return;
        const rep = buf[1];
        const atyp = buf[3];
        let needLen = 4;
        if (atyp === 0x01) needLen = 10;
        else if (atyp === 0x04) needLen = 22;
        else if (atyp === 0x03) {
          if (buf.length < 5) return;
          needLen = 5 + buf[4] + 2;
        }
        if (buf.length < needLen) return;
        cleanup();
        if (rep !== 0x00) {
          return cb(new Error(`SOCKS5 CONNECT thất bại (mã ${rep})`));
        }
        const leftover = buf.subarray(needLen);
        if (leftover.length > 0) {
          sock.unshift(leftover);
        }
        cb(null);
      }
    };

    sock.on('data', onData);
    sock.once('close', onClose);
    sock.write(hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]));
  }

  _handshakeHttpConnect(sock, proxy, targetHost, targetPort, cb) {
    let buf = Buffer.alloc(0);

    const cleanup = () => {
      sock.removeListener('data', onData);
      sock.removeListener('close', onClose);
    };

    const onClose = () => {
      cleanup();
      cb(new Error('HTTP proxy đóng kết nối'));
    };

    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) {
        if (buf.length > 16384) {
          cleanup();
          cb(new Error('HTTP proxy header quá dài'));
        }
        return;
      }
      cleanup();
      const headerStr = buf.subarray(0, idx).toString('utf8');
      const statusLine = headerStr.split('\r\n')[0] || '';
      if (!/^HTTP\/1\.[01]\s+200\b/i.test(statusLine)) {
        return cb(new Error(`HTTP CONNECT bị từ chối (${statusLine.trim()})`));
      }
      const leftover = buf.subarray(idx + 4);
      if (leftover.length > 0) {
        sock.unshift(leftover);
      }
      cb(null);
    };

    sock.on('data', onData);
    sock.once('close', onClose);

    const authHeader = proxy.username
      ? `Proxy-Authorization: Basic ${Buffer.from(`${proxy.username}:${proxy.password || ''}`).toString('base64')}\r\n`
      : '';
    const req =
      `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\n` +
      `Host: ${targetHost}:${targetPort}\r\n` +
      `Proxy-Connection: Keep-Alive\r\n` +
      authHeader +
      `\r\n`;
    sock.write(req);
  }

  _handshakeSocks4(sock, proxy, targetHost, targetPort, cb) {
    let buf = Buffer.alloc(0);

    const cleanup = () => {
      sock.removeListener('data', onData);
      sock.removeListener('close', onClose);
    };

    const onClose = () => {
      cleanup();
      cb(new Error('SOCKS4 proxy đóng kết nối'));
    };

    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length < 8) return;
      cleanup();
      const cd = buf[1];
      if (cd !== 0x5A) {
        return cb(new Error(`SOCKS4 CONNECT thất bại (mã ${cd})`));
      }
      const leftover = buf.subarray(8);
      if (leftover.length > 0) {
        sock.unshift(leftover);
      }
      cb(null);
    };

    sock.on('data', onData);
    sock.once('close', onClose);

    const userBuf = Buffer.from(proxy.username || '', 'utf8');
    if (net.isIPv4(targetHost)) {
      const ipBytes = Buffer.from(targetHost.split('.').map(Number));
      const pkt = Buffer.alloc(9 + userBuf.length);
      pkt[0] = 0x04;
      pkt[1] = 0x01;
      pkt.writeUInt16BE(targetPort, 2);
      ipBytes.copy(pkt, 4);
      userBuf.copy(pkt, 8);
      pkt[8 + userBuf.length] = 0x00;
      sock.write(pkt);
    } else {
      const hostBuf = Buffer.from(targetHost, 'utf8');
      const pkt = Buffer.alloc(10 + userBuf.length + hostBuf.length);
      pkt[0] = 0x04;
      pkt[1] = 0x01;
      pkt.writeUInt16BE(targetPort, 2);
      pkt[4] = 0x00; pkt[5] = 0x00; pkt[6] = 0x00; pkt[7] = 0x01;
      userBuf.copy(pkt, 8);
      pkt[8 + userBuf.length] = 0x00;
      hostBuf.copy(pkt, 9 + userBuf.length);
      pkt[9 + userBuf.length + hostBuf.length] = 0x00;
      sock.write(pkt);
    }
  }
}

function splitHostPort(hp) {
  const s = hp.trim();
  if (s.startsWith('[')) {
    const close = s.indexOf(']');
    if (close < 0 || s[close + 1] !== ':') {
      return { host: '', portStr: '' };
    }
    return {
      host: s.slice(1, close).trim(),
      portStr: s.slice(close + 2).trim(),
    };
  }
  const colon = s.lastIndexOf(':');
  if (colon <= 0) {
    return { host: '', portStr: '' };
  }
  return {
    host: s.slice(0, colon).trim(),
    portStr: s.slice(colon + 1).trim(),
  };
}

function decodeSafe(str) {
  try {
    return decodeURIComponent(str);
  } catch (_) {
    return str;
  }
}

module.exports = ProxyManager;
