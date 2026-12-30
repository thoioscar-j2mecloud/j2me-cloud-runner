1: const fs = require('fs');
2: const path = require('path');
3: const net = require('net');
4: const crypto = require('crypto');
5: const { spawn, execFile } = require('child_process');
6: 
7: const MAX_LOGS = 500;
8: const PACKET_FRAME = 1;
9: const PACKET_META = 2;
10: const WS_BACKPRESSURE_BYTES = 128 * 1024;
11: 
12: class SessionManager {
13:   constructor({ dataDir, javaBridgeBuild, freej2meJar, jarManager, proxyManager = null }) {
14:     this.dataDir = dataDir;
15:     this.sessionsDir = path.join(dataDir, 'sessions');
16:     this.sessionsFile = path.join(dataDir, 'sessions.json');
17:     this.javaBridgeBuild = javaBridgeBuild;
18:     this.freej2meJar = freej2meJar;
19:     this.jarManager = jarManager;
20:     this.proxyManager = proxyManager;
21: 
22:     fs.mkdirSync(this.sessionsDir, { recursive: true });
23:     this.sessions = this._loadSessions();
24:     this.runtimes = new Map();
25: 
26:     for (const s of this.sessions) {
27:       this._ensureRuntime(s.id);
28:     }
29: 
30:     // Periodic thumbnail snapshot for AFK sessions with 0 viewers
31:     this.snapshotTimer = setInterval(() => {
32:       for (const s of this.sessions) {
33:         const rt = this.runtimes.get(s.id);
34:         if (rt && rt.status === 'running' && rt.viewers.size === 0 && rt.tcpSocket && !rt.tcpSocket.destroyed) {
35:           this._sendRawCommand(rt, { t: 'snapshot' });
36:         }
37:       }
38:     }, 10000);
39: 
40:     this._samplingRss = false;
41:     this.rssTimer = setInterval(() => {
42:       this._sampleProcessMemory();
43:     }, 10000);
44:   }
45: 
46:   _loadSessions() {
47:     try {
48:       if (fs.existsSync(this.sessionsFile)) {
49:         const parsed = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
50:         if (Array.isArray(parsed)) {
51:           return parsed;
52:         }
53:       }
54:     } catch (err) {
55:       console.error('[SessionManager] Failed to load sessions.json:', err.message);
56:     }
57:     return [];
58:   }
59: 
60:   _saveSessions() {
61:     fs.writeFileSync(this.sessionsFile, JSON.stringify(this.sessions, null, 2), 'utf8');
62:   }
63: 
64:   _ensureRuntime(id) {
65:     if (!this.runtimes.has(id)) {
66:       this.runtimes.set(id, {
67:         status: 'stopped',
68:         proc: null,
69:         pid: null,
70:         tcpSocket: null,
71:         tcpBuf: Buffer.alloc(0),
72:         startedAt: null,
73:         lastFrame: null,
74:         lastFrameAt: null,
75:         displayInfo: null,
76:         viewers: new Set(),
77:         logs: [],
78:         stdoutRemainder: '',
79:         stderrRemainder: '',
80:         crashTimes: [],
81:         stoppingIntentional: false,
82:         restartTimer: null,
83:         lastExitCode: null,
84:         rssMb: null,
85:         lastRawLog: null,
86:         lastRawRepeat: 1,
87:       });
88:     }
89:     return this.runtimes.get(id);
90:   }
91: 
92:   _sessionWorkDir(id) {
93:     const dir = path.join(this.sessionsDir, id);
94:     fs.mkdirSync(dir, { recursive: true });
95:     return dir;
96:   }
97: 
98:   _serializeSession(s) {
99:     const rt = this._ensureRuntime(s.id);
100:     const jar = this.jarManager.getJar(s.jarId);
101:     const proxy = s.proxyId && this.proxyManager ? this.proxyManager.getProxy(s.proxyId) : null;
102:     const proxyLabel = proxy
103:       ? `${proxy.type.toUpperCase()} ${proxy.host}:${proxy.port}${proxy.label ? ` (${proxy.label})` : ''}`
104:       : 'IP gốc (Direct)';
105:     const uptimeMs = rt.status === 'running' && rt.startedAt ? Date.now() - rt.startedAt : 0;
106:     return {
107:       ...s,
108:       proxyId: proxy ? proxy.id : null,
109:       proxyLabel,
110:       wantedRunning: Boolean(s.wantedRunning),
111:       jarName: jar ? jar.midletName : '(JAR đã xóa)',
112:       jarFile: jar ? jar.originalName : '',
113:       jarIcon: jar ? jar.iconDataUrl : '',
114:       status: rt.status,
115:       pid: rt.pid,
116:       rssMb: rt.rssMb,
117:       startedAt: rt.startedAt,
118:       uptimeMs,
119:       viewerCount: rt.viewers.size,
120:       hasFrame: Boolean(rt.lastFrame),
121:       lastFrameAt: rt.lastFrameAt,
122:       displayInfo: rt.displayInfo,
123:       lastExitCode: rt.lastExitCode,
124:     };
125:   }
126: 
127:   listSessions() {
128:     return this.sessions.map((s) => this._serializeSession(s));
129:   }
130: 
131:   getSession(id) {
132:     const s = this.sessions.find((x) => x.id === id);
133:     return s ? this._serializeSession(s) : null;
134:   }
135: 
136:   createSession(opts = {}) {
137:     const jar = this.jarManager.getJar(opts.jarId);
138:     if (!jar) {
139:       throw new Error('Không tìm thấy file .jar được chọn');
140:     }
141: 
142:     const proxyId = opts.proxyId && this.proxyManager && this.proxyManager.getProxy(opts.proxyId)
143:       ? opts.proxyId
144:       : null;
145: 
146:     const id = `acc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
147:     const session = {
148:       id,
149:       name: String(opts.name || jar.midletName || 'Phiên mới').trim().slice(0, 60),
150:       jarId: jar.id,
151:       proxyId,
152:       width: clampInt(opts.width, 96, 1080, 240),
153:       height: clampInt(opts.height, 96, 1920, 320),
154:       activeFps: clampInt(opts.activeFps, 1, 60, 24),
155:       idleFps: clampInt(opts.idleFps, 1, 60, 4),
156:       maxMemMb: clampInt(opts.maxMemMb, 64, 1024, 128),
157:       autoRestart: opts.autoRestart !== false,
158:       wantedRunning: false,
159:       createdAt: new Date().toISOString(),
160:     };
161: 
162:     this.sessions.push(session);
163:     this._saveSessions();
164:     this._ensureRuntime(id);
165:     this._sessionWorkDir(id);
166:     return this._serializeSession(session);
167:   }
168: 
169:   updateSession(id, patch = {}) {
170:     const s = this.sessions.find((x) => x.id === id);
171:     if (!s) {
172:       throw new Error('Không tìm thấy phiên');
173:     }
174:     if (typeof patch.name === 'string' && patch.name.trim()) {
175:       s.name = patch.name.trim().slice(0, 60);
176:     }
177:     if (patch.jarId && this.jarManager.getJar(patch.jarId)) {
178:       s.jarId = patch.jarId;
179:     }
180:     if (patch.proxyId !== undefined) {
181:       if (!patch.proxyId) {
182:         s.proxyId = null;
183:       } else if (this.proxyManager && this.proxyManager.getProxy(patch.proxyId)) {
184:         s.proxyId = patch.proxyId;
185:       } else {
186:         throw new Error('Proxy được chọn không tồn tại');
187:       }
188:     }
189:     if (patch.width !== undefined) s.width = clampInt(patch.width, 96, 1080, s.width);
190:     if (patch.height !== undefined) s.height = clampInt(patch.height, 96, 1920, s.height);
191:     if (patch.activeFps !== undefined) s.activeFps = clampInt(patch.activeFps, 1, 60, s.activeFps);
192:     if (patch.idleFps !== undefined) s.idleFps = clampInt(patch.idleFps, 1, 60, s.idleFps);
193:     if (patch.maxMemMb !== undefined) s.maxMemMb = clampInt(patch.maxMemMb, 64, 1024, s.maxMemMb);
194:     if (patch.autoRestart !== undefined) s.autoRestart = Boolean(patch.autoRestart);
195:     this._saveSessions();
196: 
197:     const rt = this._ensureRuntime(id);
198:     if (rt.status === 'running' && rt.tcpSocket && !rt.tcpSocket.destroyed) {
199:       if (patch.width !== undefined || patch.height !== undefined) {
200:         this._sendRawCommand(rt, { t: 'resize', w: s.width, h: s.height });
201:       }
202:       if (patch.activeFps !== undefined || patch.idleFps !== undefined) {
203:         this._sendRawCommand(rt, { t: 'fps', active: s.activeFps, idle: s.idleFps });
204:       }
205:     }
206:     return this._serializeSession(s);
207:   }
208: 
209:   async deleteSession(id, wipeData = true) {
210:     const idx = this.sessions.findIndex((x) => x.id === id);
211:     if (idx === -1) {
212:       return false;
213:     }
214:     await this.stopSession(id);
215:     this.sessions.splice(idx, 1);
216:     this._saveSessions();
217:     this.runtimes.delete(id);
218: 
219:     if (wipeData) {
220:       const dir = path.join(this.sessionsDir, id);
221:       if (fs.existsSync(dir)) {
222:         fs.rmSync(dir, { recursive: true, force: true });
223:       }
224:     }
225:     return true;
226:   }
227: 
228:   clearProxyFromSessions(proxyId) {
229:     let changed = false;
230:     for (const s of this.sessions) {
231:       if (s.proxyId === proxyId) {
232:         s.proxyId = null;
233:         changed = true;
234:       }
235:     }
236:     if (changed) {
237:       this._saveSessions();
238:     }
239:   }
240: 
241:   async startSession(id, actor = null) {
242:     const s = this.sessions.find((x) => x.id === id);
243:     if (!s) {
244:       throw new Error('Không tìm thấy phiên');
245:     }
246:     const jar = this.jarManager.getJar(s.jarId);
247:     if (!jar) {
248:       throw new Error('File .jar của phiên không tồn tại');
249:     }
250:     const jarPath = this.jarManager.getJarFilePath(jar.id);
251:     if (!fs.existsSync(jarPath)) {
252:       throw new Error('Không tìm thấy file .jar trên ổ đĩa');
253:     }
254:     if (!fs.existsSync(this.freej2meJar)) {
255:       throw new Error('Chưa có freej2me.jar. Hãy chạy setup trước.');
256:     }
257: 
258:     if (!s.wantedRunning) {
259:       s.wantedRunning = true;
260:       this._saveSessions();
261:     }
262: 
263:     const rt = this._ensureRuntime(id);
264:     if (rt.restartTimer) {
265:       clearTimeout(rt.restartTimer);
266:       rt.restartTimer = null;
267:     }
268:     if (rt.status === 'running' || rt.status === 'starting') {
269:       return this._serializeSession(s);
270:     }
271: 
272:     rt.status = 'starting';
273:     rt.stoppingIntentional = false;
274:     rt.lastExitCode = null;
275:     rt.rssMb = null;
276:     rt.tcpBuf = Buffer.alloc(0);
277:     rt.stdoutRemainder = '';
278:     rt.stderrRemainder = '';
279:     rt.lastRawLog = null;
280:     rt.lastRawRepeat = 1;
281:     const workDir = this._sessionWorkDir(id);
282:     const cp = `${this.javaBridgeBuild}${path.delimiter}${this.freej2meJar}`;
283: 
284:     const proxy = s.proxyId && this.proxyManager ? this.proxyManager.getProxy(s.proxyId) : null;
285:     const proxyProps = [];
286:     if (proxy) {
287:       proxyProps.push(
288:         `-Dwebj2me.proxy.type=${proxy.type}`,
289:         `-Dwebj2me.proxy.host=${proxy.host}`,
290:         `-Dwebj2me.proxy.port=${proxy.port}`,
291:         '-Djdk.http.auth.tunneling.disabledSchemes=',
292:         '-Djdk.http.auth.proxying.disabledSchemes='
293:       );
294:       if (proxy.username) {
295:         proxyProps.push(`-Dwebj2me.proxy.user=${proxy.username}`);
296:         proxyProps.push(`-Dwebj2me.proxy.pass=${proxy.password || ''}`);
297:       }
298:       if (proxy.type === 'socks4') {
299:         proxyProps.push('-DsocksProxyVersion=4');
300:       }
301:     }
302: 
303:     const args = [
304:       '-Djava.awt.headless=true',
305:       '-Xms24m',
306:       `-Xmx${s.maxMemMb}m`,
307:       '-XX:+UseSerialGC',
308:       '-XX:-OmitStackTraceInFastThrow',
309:       '-XX:MaxMetaspaceSize=64m',
310:       '-XX:ReservedCodeCacheSize=32m',
311:       '-XX:MinHeapFreeRatio=10',
312:       '-XX:MaxHeapFreeRatio=25',
313:       '-Dfile.encoding=UTF-8',
314:       ...proxyProps,
315:       '-cp',
316:       cp,
317:       'webj2me.WebRunner',
318:       '--jar',
319:       jarPath,
320:       '--width',
321:       String(s.width),
322:       '--height',
323:       String(s.height),
324:       '--fps',
325:       String(s.activeFps),
326:       '--idle-fps',
327:       String(s.idleFps),
328:     ];
329: 
330:     if (proxy) {
331:       this._appendLog(rt, `[System] Proxy: ${proxy.type.toUpperCase()} ${proxy.host}:${proxy.port}${proxy.username ? ' (auth)' : ''}`);
332:     }
333:     this._appendLog(rt, `[System] Starting JVM (${s.width}x${s.height}, Xmx${s.maxMemMb}m): ${jar.originalName}`);
334:     const proc = spawn('java', args, {
335:       cwd: workDir,
336:       stdio: ['ignore', 'pipe', 'pipe'],
337:       windowsHide: true,
338:     });
339: 
340:     rt.proc = proc;
341:     rt.pid = proc.pid || null;
342:     rt.startedAt = Date.now();
343:     this._broadcastJson(rt, { t: 'status', status: 'starting', pid: rt.pid });
344: 
345:     const handleChunk = (isErr, chunk) => {
346:       const text = chunk.toString('utf8');
347:       const key = isErr ? 'stderrRemainder' : 'stdoutRemainder';
348:       const combined = rt[key] + text;
349:       const lines = combined.split(/\r?\n/);
350:       rt[key] = lines.pop() || '';
351:       for (const line of lines) {
352:         if (!line) continue;
353:         this._appendLog(rt, isErr ? `[ERR] ${line}` : line);
354:         const match = line.match(/@@WEBJ2ME_READY port=(\d+)@@/);
355:         if (match && rt.proc === proc) {
356:           const port = Number(match[1]);
357:           this._connectBridge(s, rt, proc, port);
358:         }
359:       }
360:     };
361: 
362:     proc.stdout.on('data', (d) => handleChunk(false, d));
363:     proc.stderr.on('data', (d) => handleChunk(true, d));
364: 
365:     proc.on('error', (err) => {
366:       this._appendLog(rt, `[System] Process error: ${err.message}`);
367:     });
368: 
369:     proc.on('exit', (code, signal) => {
370:       if (rt.proc !== proc) {
371:         return;
372:       }
373:       rt.lastExitCode = code;
374:       this._appendLog(rt, `[System] Process exited (code=${code}, signal=${signal || 'none'})`);
375:       if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
376:         rt.tcpSocket.destroy();
377:       }
378:       rt.tcpSocket = null;
379:       rt.proc = null;
380:       rt.pid = null;
381:       rt.rssMb = null;
382:       rt.status = 'stopped';
383:       this._broadcastJson(rt, { t: 'status', status: 'stopped', exitCode: code });
384: 
385:       if (!rt.stoppingIntentional && s.autoRestart) {
386:         const now = Date.now();
387:         rt.crashTimes = rt.crashTimes.filter((ts) => now - ts < 60000);
388:         rt.crashTimes.push(now);
389:         if (rt.crashTimes.length <= 5) {
390:           this._appendLog(rt, '[System] Auto-restarting in 2.5s...');
391:           rt.restartTimer = setTimeout(() => {
392:             rt.restartTimer = null;
393:             this.startSession(s.id).catch((e) => {
394:               this._appendLog(rt, `[System] Auto-restart failed: ${e.message}`);
395:             });
396:           }, 2500);
397:         } else {
398:           this._appendLog(rt, '[System] Too many crashes within 60s; auto-restart paused.');
399:         }
400:       }
401:     });
402: 
403:     return this._serializeSession(s);
404:   }
405: 
406:   _connectBridge(session, rt, proc, port) {
407:     if (rt.proc !== proc) {
408:       return;
409:     }
410:     const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
411:       if (rt.proc !== proc) {
412:         sock.destroy();
413:         return;
414:       }
415:       sock.setNoDelay(true);
416:       rt.tcpSocket = sock;
417:       rt.status = 'running';
418:       this._appendLog(rt, `[System] Bridge connected on 127.0.0.1:${port}`);
419:       this._broadcastJson(rt, { t: 'status', status: 'running', pid: rt.pid, startedAt: rt.startedAt });
420:       this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
421:       this._sendRawCommand(rt, { t: 'snapshot' });
422:     });
423: 
424:     sock.on('data', (chunk) => {
425:       if (rt.proc !== proc) return;
426:       rt.tcpBuf = Buffer.concat([rt.tcpBuf, chunk]);
427:       while (rt.tcpBuf.length >= 5) {
428:         const pktType = rt.tcpBuf.readUInt8(0);
429:         const pktLen = rt.tcpBuf.readUInt32BE(1);
430:         if (pktLen > 16 * 1024 * 1024) {
431:           this._appendLog(rt, `[System] Invalid bridge packet length: ${pktLen}`);
432:           sock.destroy();
433:           return;
434:         }
435:         if (rt.tcpBuf.length < 5 + pktLen) {
436:           break;
437:         }
438:         const payload = rt.tcpBuf.subarray(5, 5 + pktLen);
439:         rt.tcpBuf = rt.tcpBuf.subarray(5 + pktLen);
440:         this._handleBridgePacket(rt, pktType, payload);
441:       }
442:     });
443: 
444:     sock.on('error', (err) => {
445:       if (rt.proc === proc) {
446:         this._appendLog(rt, `[System] Bridge socket error: ${err.message}`);
447:       }
448:     });
449:   }
450: 
451:   _handleBridgePacket(rt, pktType, payload) {
452:     if (pktType === PACKET_FRAME) {
453:       const frameCopy = Buffer.from(payload);
454:       rt.lastFrame = frameCopy;
455:       rt.lastFrameAt = Date.now();
456:       for (const ws of rt.viewers) {
457:         if (ws.readyState === 1 && ws.bufferedAmount <= WS_BACKPRESSURE_BYTES) {
458:           ws.send(frameCopy, { binary: true });
459:         }
460:       }
461:     } else if (pktType === PACKET_META) {
462:       try {
463:         const meta = JSON.parse(payload.toString('utf8'));
464:         rt.displayInfo = meta;
465:         const uptimeMs = rt.startedAt ? Date.now() - rt.startedAt : 0;
466:         this._broadcastJson(rt, {
467:           t: 'meta',
468:           ...meta,
469:           status: rt.status,
470:           uptimeMs,
471:         });
472:       } catch (_) {
473:       }
474:     }
475:   }
476: 
477:   async stopSession(id, { preserveWanted = false } = {}) {
478:     const rt = this.runtimes.get(id);
479:     const s = this.sessions.find((x) => x.id === id);
480:     if (s && !preserveWanted && s.wantedRunning) {
481:       s.wantedRunning = false;
482:       this._saveSessions();
483:     }
484:     if (!rt) {
485:       return s ? this._serializeSession(s) : null;
486:     }
487:     if (rt.restartTimer) {
488:       clearTimeout(rt.restartTimer);
489:       rt.restartTimer = null;
490:     }
491:     rt.stoppingIntentional = true;
492: 
493:     const proc = rt.proc;
494:     if (!proc) {
495:       rt.status = 'stopped';
496:       rt.rssMb = null;
497:       return s ? this._serializeSession(s) : null;
498:     }
499: 
500:     if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
501:       this._sendRawCommand(rt, { t: 'quit' });
502:     }
503: 
504:     await new Promise((resolve) => {
505:       let finished = false;
506:       const done = () => {
507:         if (!finished) {
508:           finished = true;
509:           clearTimeout(killTimer);
510:           resolve();
511:         }
512:       };
513:       proc.once('exit', done);
514:       const killTimer = setTimeout(() => {
515:         try {
516:           proc.kill('SIGKILL');
517:         } catch (_) {}
518:         done();
519:       }, 2500);
520:     });
521: 
522:     rt.rssMb = null;
523:     return s ? this._serializeSession(s) : null;
524:   }
525: 
526:   async stopAllSessions() {
527:     const active = this.sessions.filter((s) => {
528:       const rt = this.runtimes.get(s.id);
529:       return (rt && (rt.status === 'running' || rt.status === 'starting')) || s.wantedRunning;
530:     });
531:     await Promise.all(active.map((s) => this.stopSession(s.id, { preserveWanted: false })));
532:     return this.listSessions();
533:   }
534: 
535:   async startAllSessions() {
536:     const targets = this.sessions.filter((s) => {
537:       const rt = this.runtimes.get(s.id);
538:       return !rt || rt.status === 'stopped';
539:     });
540:     for (let i = 0; i < targets.length; i++) {
541:       try {
542:         await this.startSession(targets[i].id);
543:       } catch (err) {
544:         console.error(`[SessionManager] startAll failed for ${targets[i].id}:`, err.message);
545:       }
546:       if (i + 1 < targets.length) {
547:         await new Promise((r) => setTimeout(r, 800));
548:       }
549:     }
550:     return this.listSessions();
551:   }
552: 
553:   async resumeWantedSessions() {
554:     const toResume = this.sessions.filter((s) => s.wantedRunning === true);
555:     if (toResume.length === 0) return;
556:     console.log(`[SessionManager] Auto-resuming ${toResume.length} session(s)...`);
557:     for (let i = 0; i < toResume.length; i++) {
558:       const s = toResume[i];
559:       try {
560:         await this.startSession(s.id);
561:       } catch (err) {
562:         console.error(`[SessionManager] Failed to auto-resume ${s.id}:`, err.message);
563:       }
564:       if (i + 1 < toResume.length) {
565:         await new Promise((r) => setTimeout(r, 1500));
566:       }
567:     }
568:   }
569: 
570:   _sampleProcessMemory() {
571:     if (this._samplingRss) return;
572:     const pidEntries = [];
573:     for (const s of this.sessions) {
574:       const rt = this.runtimes.get(s.id);
575:       if (rt && (rt.status === 'running' || rt.status === 'starting') && rt.pid) {
576:         pidEntries.push({ id: s.id, rt, pid: rt.pid });
577:       }
578:     }
579:     if (pidEntries.length === 0) return;
580: 
581:     if (process.platform === 'win32') {
582:       this._samplingRss = true;
583:       const filter = pidEntries.map((e) => `ProcessId=${e.pid}`).join(' OR ');
584:       const cmd = `Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object ProcessId,WorkingSetSize | ConvertTo-Json -Compress`;
585:       execFile('powershell', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
586:         this._samplingRss = false;
587:         if (err || !stdout || !stdout.trim()) return;
588:         try {
589:           const parsed = JSON.parse(stdout.trim());
590:           const rows = Array.isArray(parsed) ? parsed : [parsed];
591:           const map = new Map();
592:           for (const r of rows) {
593:             if (r && r.ProcessId) {
594:               map.set(Number(r.ProcessId), Math.round(Number(r.WorkingSetSize || 0) / (1024 * 1024)));
595:             }
596:           }
597:           for (const e of pidEntries) {
598:             if (map.has(e.pid)) {
599:               e.rt.rssMb = map.get(e.pid);
600:             }
601:           }
602:         } catch (_) {}
603:       });
604:     } else {
605:       for (const e of pidEntries) {
606:         try {
607:           const statusTxt = fs.readFileSync(`/proc/${e.pid}/status`, 'utf8');
608:           const m = statusTxt.match(/VmRSS:\s+(\d+)\s+kB/);
609:           if (m) {
610:             e.rt.rssMb = Math.round(Number(m[1]) / 1024);
611:           }
612:         } catch (_) {}
613:       }
614:     }
615:   }
616: 
617:   async restartSession(id) {
618:     await this.stopSession(id);
619:     return this.startSession(id);
620:   }
621: 
622:   async resetRms(id) {
623:     const s = this.sessions.find((x) => x.id === id);
624:     if (!s) {
625:       throw new Error('Không tìm thấy phiên');
626:     }
627:     const rt = this._ensureRuntime(id);
628:     const wasRunning = rt.status === 'running' || rt.status === 'starting';
629:     if (wasRunning) {
630:       await this.stopSession(id);
631:     }
632:     const workDir = this._sessionWorkDir(id);
633:     for (const sub of ['rms', 'config', 'freej2me_system']) {
634:       const target = path.join(workDir, sub);
635:       if (fs.existsSync(target)) {
636:         fs.rmSync(target, { recursive: true, force: true });
637:       }
638:     }
639:     rt.lastFrame = null;
640:     rt.displayInfo = null;
641:     this._appendLog(rt, '[System] Đã xóa bộ nhớ RMS & cài đặt riêng của phiên.');
642:     if (wasRunning) {
643:       return this.startSession(id);
644:     }
645:     return this._serializeSession(s);
646:   }
647: 
648:   attachViewer(id, ws) {
649:     const s = this.sessions.find((x) => x.id === id);
650:     if (!s) {
651:       return false;
652:     }
653:     const rt = this._ensureRuntime(id);
654:     rt.viewers.add(ws);
655:     if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
656:       this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
657:     }
658: 
659:     ws.send(JSON.stringify({
660:       t: 'init',
661:       session: this._serializeSession(s),
662:       logs: rt.logs.slice(-100),
663:     }));
664: 
665:     if (rt.lastFrame) {
666:       ws.send(rt.lastFrame, { binary: true });
667:     }
668:     if (rt.displayInfo) {
669:       ws.send(JSON.stringify({
670:         t: 'meta',
671:         ...rt.displayInfo,
672:         status: rt.status,
673:         uptimeMs: rt.startedAt ? Date.now() - rt.startedAt : 0,
674:       }));
675:     }
676:     return true;
677:   }
678: 
679:   detachViewer(id, ws) {
680:     const rt = this.runtimes.get(id);
681:     if (!rt) return;
682:     rt.viewers.delete(ws);
683:     if (rt.tcpSocket && !rt.tcpSocket.destroyed) {
684:       this._sendRawCommand(rt, { t: 'viewers', count: rt.viewers.size });
685:     }
686:   }
687: 
688:   sendInput(id, msg) {
689:     const rt = this.runtimes.get(id);
690:     const s = this.sessions.find((x) => x.id === id);
691:     if (!rt || !s || !msg || typeof msg.t !== 'string') {
692:       return false;
693:     }
694: 
695:     const allowed = new Set(['key', 'keyTap', 'ptr', 'text', 'cmd', 'snapshot', 'fps', 'pause', 'resize']);
696:     if (!allowed.has(msg.t)) {
697:       return false;
698:     }
699: 
700:     if (msg.t === 'resize') {
701:       s.width = clampInt(msg.w, 96, 1080, s.width);
702:       s.height = clampInt(msg.h, 96, 1920, s.height);
703:       this._saveSessions();
704:       msg = { t: 'resize', w: s.width, h: s.height };
705:     } else if (msg.t === 'fps') {
706:       if (msg.active !== undefined) s.activeFps = clampInt(msg.active, 1, 60, s.activeFps);
707:       if (msg.idle !== undefined) s.idleFps = clampInt(msg.idle, 1, 60, s.idleFps);
708:       this._saveSessions();
709:       msg = { t: 'fps', active: s.activeFps, idle: s.idleFps };
710:     }
711: 
712:     return this._sendRawCommand(rt, msg);
713:   }
714: 
715:   getScreenshot(id) {
716:     const rt = this.runtimes.get(id);
717:     return rt ? rt.lastFrame : null;
718:   }
719: 
720:   getLogs(id) {
721:     const rt = this.runtimes.get(id);
722:     return rt ? [...rt.logs] : [];
723:   }
724: 
725:   _sendRawCommand(rt, obj) {
726:     if (!rt.tcpSocket || rt.tcpSocket.destroyed) {
727:       return false;
728:     }
729:     try {
730:       rt.tcpSocket.write(`${JSON.stringify(obj)}\n`, 'utf8');
731:       return true;
732:     } catch (_) {
733:       return false;
734:     }
735:   }
736: 
737:   _appendLog(rt, line) {
738:     const ts = new Date().toISOString().slice(11, 19);
739:     if (line === rt.lastRawLog && rt.logs.length > 0) {
740:       rt.lastRawRepeat += 1;
741:       const count = rt.lastRawRepeat;
742:       const stamped = `${ts} ${line} (x${count})`;
743:       rt.logs[rt.logs.length - 1] = stamped;
744:       if (count === 2 || count === 5 || count === 10 || count === 25 || count === 50 || count % 100 === 0) {
745:         this._broadcastJson(rt, { t: 'log', line: stamped });
746:       }
747:       return;
748:     }
749: 
750:     rt.lastRawLog = line;
751:     rt.lastRawRepeat = 1;
752:     const stamped = `${ts} ${line}`;
753:     rt.logs.push(stamped);
754:     if (rt.logs.length > MAX_LOGS) {
755:       rt.logs.splice(0, rt.logs.length - MAX_LOGS);
756:     }
757:     this._broadcastJson(rt, { t: 'log', line: stamped });
758:   }
759: 
760:   _broadcastJson(rt, obj) {
761:     if (!rt.viewers.size) return;
762:     const str = JSON.stringify(obj);
763:     for (const ws of rt.viewers) {
764:       if (ws.readyState === 1) {
765:         ws.send(str);
766:       }
767:     }
768:   }
769: 
770:   async shutdownAll() {
771:     clearInterval(this.snapshotTimer);
772:     clearInterval(this.rssTimer);
773:     const ids = Array.from(this.runtimes.keys());
774:     await Promise.all(ids.map((id) => this.stopSession(id, { preserveWanted: true })));
775:   }
776: }
777: 
778: function clampInt(val, min, max, fallback) {
779:   const n = Number(val);
780:   if (!Number.isFinite(n)) return fallback;
781:   return Math.max(min, Math.min(max, Math.round(n)));
782: }
783: 
784: module.exports = SessionManager;