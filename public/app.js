(() => {
  const OPT_PRESETS = {
    eco: { width: 240, height: 320, maxMemMb: 128, activeFps: 24, idleFps: 4 },
    balanced: { width: 240, height: 320, maxMemMb: 160, activeFps: 30, idleFps: 5 },
    wide: { width: 240, height: 400, maxMemMb: 192, activeFps: 30, idleFps: 5 },
    touch: { width: 360, height: 640, maxMemMb: 256, activeFps: 25, idleFps: 4 },
  };

  const state = {
    jars: [],
    proxies: [],
    sessions: [],
    selectedSessionId: localStorage.getItem('j2me_selected_session') || null,
    view: 'focus',
    ws: null,
    wsSessionId: null,
    qwertyMode: false,
    showKeypad: true,
    showLogs: false,
    zoom: 'auto',
    logs: [],
    nativeWidth: 240,
    nativeHeight: 320,
    displayInfo: null,
    pointerDown: false,
    authRequired: true,
    user: null,
    clientIp: '',
    allowPublicRegister: true,
    requireProxy: true,
    allowCustomPerf: false,
    serverRam: null,
    contact: { facebook: '', zalo: '', telegram: '', note: '' },
    announcement: null,
    visitSummary: null,
    expandedAdminUsers: new Set(),
    expandedAdminProxyUsers: new Set(),
    adminActiveTab: 'users',
    adminUserSearch: '',
    adminUserFilter: 'all',
    adminUsersCache: [],
    dismissedAnnouncementAt: localStorage.getItem('j2me_dismissed_announcement') || '',
    hideAdminName: localStorage.getItem('j2me_hide_admin_name') === '1',
    adminUsernames: new Set(),
    pollTimer: null,
    pendingFrameBlob: null,
    isDecodingFrame: false,
  };

  const els = {
    homeAnnouncementBanner: document.getElementById('homeAnnouncementBanner'),
    authAnnouncementBanner: document.getElementById('authAnnouncementBanner'),
    floatingVisitWidget: document.getElementById('floatingVisitWidget'),
    floatOnlineCount: document.getElementById('floatOnlineCount'),
    floatTodayViews: document.getElementById('floatTodayViews'),
    floatTotalViews: document.getElementById('floatTotalViews'),
    serverRamBanner: document.getElementById('serverRamBanner'),
    lockedPerfBadge: document.getElementById('lockedPerfBadge'),
    customPerfModalFields: document.getElementById('customPerfModalFields'),
    lockedPerfModalNotice: document.getElementById('lockedPerfModalNotice'),
    modalSharedJarList: document.getElementById('modalSharedJarList'),
    sharedJarsModalSection: document.getElementById('sharedJarsModalSection'),
    modalPrivateJarList: document.getElementById('modalPrivateJarList'),
    privateJarsModalSection: document.getElementById('privateJarsModalSection'),
    adminShareJarWrap: document.getElementById('adminShareJarWrap'),
    chkUploadJarShared: document.getElementById('chkUploadJarShared'),
    jarCustomName: document.getElementById('jarCustomName'),
    inpAdminMaxSessionRamMb: document.getElementById('inpAdminMaxSessionRamMb'),
    authClientIpHint: document.getElementById('authClientIpHint'),
    authVisitStats: document.getElementById('authVisitStats'),
    authContactBox: document.getElementById('authContactBox'),
    btnOpenContactModal: document.getElementById('btnOpenContactModal'),
    contactModal: document.getElementById('contactModal'),
    contactModalBody: document.getElementById('contactModalBody'),
    adminRenameSection: document.getElementById('adminRenameSection'),
    adminRenameForm: document.getElementById('adminRenameForm'),
    renameNewUsername: document.getElementById('renameNewUsername'),
    renameCurPass: document.getElementById('renameCurPass'),
    renameError: document.getElementById('renameError'),
    adminSecurityText: document.getElementById('adminSecurityText'),
    btnAdminUnblockAll: document.getElementById('btnAdminUnblockAll'),
    inpContactFb: document.getElementById('inpContactFb'),
    inpContactZalo: document.getElementById('inpContactZalo'),
    inpContactTele: document.getElementById('inpContactTele'),
    inpContactNote: document.getElementById('inpContactNote'),
    adminContactError: document.getElementById('adminContactError'),
    btnAdminSaveContact: document.getElementById('btnAdminSaveContact'),
    authOverlay: document.getElementById('authOverlay'),
    authTabLogin: document.getElementById('authTabLogin'),
    authTabRegister: document.getElementById('authTabRegister'),
    authForm: document.getElementById('authForm'),
    authUsername: document.getElementById('authUsername'),
    authPassword: document.getElementById('authPassword'),
    authError: document.getElementById('authError'),
    registerForm: document.getElementById('registerForm'),
    regUsername: document.getElementById('regUsername'),
    regPassword: document.getElementById('regPassword'),
    regPasswordConfirm: document.getElementById('regPasswordConfirm'),
    regError: document.getElementById('regError'),
    userPill: document.getElementById('userPill'),
    btnToggleHideAdminName: document.getElementById('btnToggleHideAdminName'),
    chkHideAdminName: document.getElementById('chkHideAdminName'),
    btnChangePassword: document.getElementById('btnChangePassword'),
    btnOpenAdminModal: document.getElementById('btnOpenAdminModal'),
    adminLocalJarSection: document.getElementById('adminLocalJarSection'),
    passwordModal: document.getElementById('passwordModal'),
    changePasswordForm: document.getElementById('changePasswordForm'),
    oldPass: document.getElementById('oldPass'),
    newPass: document.getElementById('newPass'),
    confirmNewPass: document.getElementById('confirmNewPass'),
    passwordModalError: document.getElementById('passwordModalError'),
    adminModal: document.getElementById('adminModal'),
    adminStatsBar: document.getElementById('adminStatsBar'),
    adminKpiRam: document.getElementById('adminKpiRam'),
    adminKpiTabs: document.getElementById('adminKpiTabs'),
    adminKpiUsers: document.getElementById('adminKpiUsers'),
    adminKpiOnline: document.getElementById('adminKpiOnline'),
    adminTabUserCount: document.getElementById('adminTabUserCount'),
    adminTabIpCount: document.getElementById('adminTabIpCount'),
    inpAdminUserSearch: document.getElementById('inpAdminUserSearch'),
    adminUserFilterInfo: document.getElementById('adminUserFilterInfo'),
    chkAnnouncementEnabled: document.getElementById('chkAnnouncementEnabled'),
    selAnnouncementLevel: document.getElementById('selAnnouncementLevel'),
    inpAnnouncementTitle: document.getElementById('inpAnnouncementTitle'),
    txtAnnouncementMessage: document.getElementById('txtAnnouncementMessage'),
    adminAnnouncementError: document.getElementById('adminAnnouncementError'),
    btnAdminSaveAnnouncement: document.getElementById('btnAdminSaveAnnouncement'),
    btnAdminClearAnnouncement: document.getElementById('btnAdminClearAnnouncement'),
    btnAdminResetVisits: document.getElementById('btnAdminResetVisits'),
    visitOnlineNow: document.getElementById('visitOnlineNow'),
    visitTodayViews: document.getElementById('visitTodayViews'),
    visitTotalViews: document.getElementById('visitTotalViews'),
    visitTotalUnique: document.getElementById('visitTotalUnique'),
    adminVisitDailyList: document.getElementById('adminVisitDailyList'),
    chkAdminAllowRegister: document.getElementById('chkAdminAllowRegister'),
    inpAdminDefaultMaxSessions: document.getElementById('inpAdminDefaultMaxSessions'),
    inpAdminMaxAccountsPerIp: document.getElementById('inpAdminMaxAccountsPerIp'),
    btnAdminSaveSettings: document.getElementById('btnAdminSaveSettings'),
    adminAddIpPolicyForm: document.getElementById('adminAddIpPolicyForm'),
    inpAdminIpAddr: document.getElementById('inpAdminIpAddr'),
    inpAdminIpMax: document.getElementById('inpAdminIpMax'),
    adminIpError: document.getElementById('adminIpError'),
    adminIpList: document.getElementById('adminIpList'),
    adminCreateUserForm: document.getElementById('adminCreateUserForm'),
    newClientUsername: document.getElementById('newClientUsername'),
    newClientPassword: document.getElementById('newClientPassword'),
    newClientMaxSessions: document.getElementById('newClientMaxSessions'),
    adminModalError: document.getElementById('adminModalError'),
    adminUserList: document.getElementById('adminUserList'),
    btnLogout: document.getElementById('btnLogout'),
    serverStatsText: document.getElementById('serverStatsText'),
    afkCounterPill: document.getElementById('afkCounterPill'),
    lanUrlPill: document.getElementById('lanUrlPill'),
    btnViewFocus: document.getElementById('btnViewFocus'),
    btnViewGrid: document.getElementById('btnViewGrid'),
    btnOpenProxyModal: document.getElementById('btnOpenProxyModal'),
    proxyCountLabel: document.getElementById('proxyCountLabel'),
    btnOpenJarModal: document.getElementById('btnOpenJarModal'),
    btnOpenSessionModal: document.getElementById('btnOpenSessionModal'),
    btnNewSessionMini: document.getElementById('btnNewSessionMini'),
    btnNewJarMini: document.getElementById('btnNewJarMini'),
    btnEmptyUploadJar: document.getElementById('btnEmptyUploadJar'),
    btnEmptyCreateSession: document.getElementById('btnEmptyCreateSession'),
    activeCountLabel: document.getElementById('activeCountLabel'),
    btnStopAllSidebar: document.getElementById('btnStopAllSidebar'),
    activeSessionList: document.getElementById('activeSessionList'),
    sessionList: document.getElementById('sessionList'),
    jarList: document.getElementById('jarList'),
    sidebarDropZone: document.getElementById('sidebarDropZone'),
    focusView: document.getElementById('focusView'),
    gridView: document.getElementById('gridView'),
    sessionGrid: document.getElementById('sessionGrid'),
    btnGridStartAll: document.getElementById('btnGridStartAll'),
    btnGridStopAll: document.getElementById('btnGridStopAll'),
    btnGridRefresh: document.getElementById('btnGridRefresh'),
    noSessionPlaceholder: document.getElementById('noSessionPlaceholder'),
    activeSessionStage: document.getElementById('activeSessionStage'),
    stageStatusBadge: document.getElementById('stageStatusBadge'),
    stageSessionName: document.getElementById('stageSessionName'),
    stageMetaBadge: document.getElementById('stageMetaBadge'),
    afkNoticeBar: document.getElementById('afkNoticeBar'),
    afkNoticeText: document.getElementById('afkNoticeText'),
    telemetryPill: document.getElementById('telemetryPill'),
    btnStart: document.getElementById('btnStart'),
    btnStop: document.getElementById('btnStop'),
    btnRestart: document.getElementById('btnRestart'),
    btnPause: document.getElementById('btnPause'),
    selectOptPreset: document.getElementById('selectOptPreset'),
    selectResolution: document.getElementById('selectResolution'),
    selectFpsProfile: document.getElementById('selectFpsProfile'),
    selectZoom: document.getElementById('selectZoom'),
    selectSessionProxy: document.getElementById('selectSessionProxy'),
    chkAutoRestart: document.getElementById('chkAutoRestart'),
    btnToggleQwerty: document.getElementById('btnToggleQwerty'),
    btnToggleKeypad: document.getElementById('btnToggleKeypad'),
    btnToggleLogs: document.getElementById('btnToggleLogs'),
    btnScreenshot: document.getElementById('btnScreenshot'),
    btnResetRms: document.getElementById('btnResetRms'),
    btnDeleteSession: document.getElementById('btnDeleteSession'),
    textInputBar: document.getElementById('textInputBar'),
    lcduiPromptBadge: document.getElementById('lcduiPromptBadge'),
    lcduiPromptHint: document.getElementById('lcduiPromptHint'),
    textInputField: document.getElementById('textInputField'),
    selectTextMode: document.getElementById('selectTextMode'),
    btnSendText: document.getElementById('btnSendText'),
    btnSendTextSubmit: document.getElementById('btnSendTextSubmit'),
    canvasWrapper: document.getElementById('canvasWrapper'),
    gameCanvas: document.getElementById('gameCanvas'),
    canvasOverlayMsg: document.getElementById('canvasOverlayMsg'),
    keypadPanel: document.getElementById('keypadPanel'),
    logsDrawer: document.getElementById('logsDrawer'),
    logsContent: document.getElementById('logsContent'),
    btnClearLogsView: document.getElementById('btnClearLogsView'),
    sessionModal: document.getElementById('sessionModal'),
    createSessionForm: document.getElementById('createSessionForm'),
    sessName: document.getElementById('sessName'),
    sessJarId: document.getElementById('sessJarId'),
    sessProxyId: document.getElementById('sessProxyId'),
    sessOptPreset: document.getElementById('sessOptPreset'),
    sessResPreset: document.getElementById('sessResPreset'),
    customResRow: document.getElementById('customResRow'),
    sessWidth: document.getElementById('sessWidth'),
    sessHeight: document.getElementById('sessHeight'),
    sessMaxMem: document.getElementById('sessMaxMem'),
    sessActiveFps: document.getElementById('sessActiveFps'),
    sessIdleFps: document.getElementById('sessIdleFps'),
    sessAutoRestart: document.getElementById('sessAutoRestart'),
    sessStartImmediately: document.getElementById('sessStartImmediately'),
    sessionModalError: document.getElementById('sessionModalError'),
    jarModal: document.getElementById('jarModal'),
    modalDropZone: document.getElementById('modalDropZone'),
    jarFileInput: document.getElementById('jarFileInput'),
    btnPickJarFile: document.getElementById('btnPickJarFile'),
    importLocalJarForm: document.getElementById('importLocalJarForm'),
    localJarPath: document.getElementById('localJarPath'),
    jarModalError: document.getElementById('jarModalError'),
    proxyModal: document.getElementById('proxyModal'),
    btnOpenProxyGuideFromSession: document.getElementById('btnOpenProxyGuideFromSession'),
    btnToggleProxyGuide: document.getElementById('btnToggleProxyGuide'),
    proxyGuideBox: document.getElementById('proxyGuideBox'),
    addProxyForm: document.getElementById('addProxyForm'),
    proxyDefaultType: document.getElementById('proxyDefaultType'),
    proxyBulkInput: document.getElementById('proxyBulkInput'),
    btnCheckAllProxies: document.getElementById('btnCheckAllProxies'),
    proxyModalError: document.getElementById('proxyModalError'),
    proxyList: document.getElementById('proxyList'),
    toastContainer: document.getElementById('toastContainer'),
  };

  const ctx = els.gameCanvas.getContext('2d');

  function toast(msg, type = 'info') {
    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.textContent = msg;
    els.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 3600);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: {
        ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (!url.startsWith('/api/auth/')) {
        stopPolling();
        disconnectWebSocket();
        els.authOverlay.classList.remove('hidden');
      }
      throw new Error(data.error || 'Cần đăng nhập');
    }
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function formatClock(ts) {
    if (!ts) return '--:--:--';
    try {
      return new Date(ts).toLocaleTimeString('vi-VN', { hour12: false });
    } catch (_) {
      return '--:--:--';
    }
  }

  function formatUptime(ms) {
    if (!ms || ms < 1000) return '0s';
    const sec = Math.floor(ms / 1000);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function statusLabel(status) {
    if (status === 'running') return 'Đang treo';
    if (status === 'starting') return 'Đang khởi động';
    return 'Đã dừng';
  }

  function statusBadgeClass(status) {
    if (status === 'running') return 'badge badge-running';
    if (status === 'starting') return 'badge badge-starting';
    return 'badge badge-stopped';
  }

  function validatePasswordClient(pw, label = 'Mật khẩu') {
    const str = String(pw || '');
    if (str.length < 6 || str.length > 128) {
      return `${label} phải dài từ 6 đến 128 ký tự`;
    }
    if (!/[a-zA-Z]/.test(str) || !/\d/.test(str)) {
      return `${label} phải bao gồm cả chữ cái (a-z) và chữ số (0-9)`;
    }
    return null;
  }

  function formatSessionRam(s, info) {
    if (s.rssMb !== null && s.rssMb !== undefined) {
      return `~${s.rssMb} MB RAM`;
    }
    if (info && info.heapUsedMb !== undefined) {
      return `Heap ${info.heapUsedMb}/${info.heapMaxMb} MB`;
    }
    return `Max ${s.maxMemMb} MB`;
  }

  function switchAuthTab(tab) {
    const isReg = tab === 'register' && state.allowPublicRegister;
    els.authTabLogin.classList.toggle('active', !isReg);
    els.authTabRegister.classList.toggle('active', isReg);
    els.authForm.classList.toggle('hidden', isReg);
    els.registerForm.classList.toggle('hidden', !isReg);
    els.authError.classList.add('hidden');
    els.regError.classList.add('hidden');
  }

  function applyPerfUi() {
    const canCustom = Boolean(state.allowCustomPerf);
    els.selectOptPreset.classList.toggle('hidden', !canCustom);
    els.lockedPerfBadge.classList.toggle('hidden', canCustom);
    els.customPerfModalFields.classList.toggle('hidden', !canCustom);
    els.lockedPerfModalNotice.classList.toggle('hidden', canCustom);

    const prevFpsVal = els.selectFpsProfile.value;
    if (canCustom) {
      const fullOpts = [
        ['24/4', 'FPS 24 / Ngầm 4'],
        ['30/5', 'FPS 30 / Ngầm 5'],
        ['25/4', 'FPS 25 / Ngầm 4'],
        ['20/6', 'FPS 20 / Ngầm 6'],
        ['15/3', 'FPS 15 / Ngầm 3'],
        ['60/10', 'FPS 60 / Ngầm 10'],
      ];
      els.selectFpsProfile.innerHTML = fullOpts
        .map(([val, label]) => `<option value="${val}">${label}</option>`)
        .join('');
      els.selectFpsProfile.disabled = false;
      els.selectResolution.disabled = false;
      if (fullOpts.some(([v]) => v === prevFpsVal)) {
        els.selectFpsProfile.value = prevFpsVal;
      }
    } else {
      els.selectFpsProfile.innerHTML = '<option value="24/4" selected>FPS 24 / Ngầm 4 (Tối ưu)</option>';
      els.selectFpsProfile.value = '24/4';
      els.selectFpsProfile.disabled = true;
      els.selectResolution.value = '240x320';
      els.selectResolution.disabled = true;
      els.sessResPreset.value = '240x320';
      els.customResRow.classList.add('hidden');
      els.sessWidth.value = 240;
      els.sessHeight.value = 320;
      els.sessMaxMem.value = 128;
      els.sessActiveFps.value = 24;
      els.sessIdleFps.value = 4;
    }
  }

  function applyServerRamUi(ram) {
    state.serverRam = ram || null;
    const isFull = Boolean(ram && ram.isFull);
    if (isFull && ram.reason) {
      els.serverRamBanner.textContent = `⚠️ ${ram.reason}`;
      els.serverRamBanner.classList.remove('hidden');
    } else {
      els.serverRamBanner.classList.add('hidden');
    }
    const btns = [els.btnOpenSessionModal, els.btnNewSessionMini, els.btnEmptyCreateSession];
    for (const b of btns) {
      if (!b) continue;
      b.disabled = isFull;
      b.title = isFull && ram.reason ? ram.reason : 'Tạo phiên treo mới';
    }
  }

  function renderContactInto(container, contact) {
    if (!container) return;
    container.innerHTML = '';
    const c = contact || {};
    const links = [];
    if (c.facebook) links.push({ label: '📘 Facebook Admin', url: c.facebook, cls: 'contact-fb' });
    if (c.zalo) links.push({ label: '💬 Zalo Admin', url: c.zalo, cls: 'contact-zalo' });
    if (c.telegram) links.push({ label: '✈️ Telegram Admin', url: c.telegram, cls: 'contact-tele' });

    if (!links.length && !c.note) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');

    if (c.note) {
      const p = document.createElement('div');
      p.className = 'muted small';
      p.textContent = c.note;
      container.appendChild(p);
    }
    if (links.length) {
      const row = document.createElement('div');
      row.className = 'contact-links-row';
      for (const item of links) {
        const a = document.createElement('a');
        a.className = `contact-btn ${item.cls}`;
        a.href = item.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = item.label;
        row.appendChild(a);
      }
      container.appendChild(row);
    }
  }

  function renderContactUi(contact) {
    const c = contact && typeof contact === 'object'
      ? {
          facebook: contact.facebook || '',
          zalo: contact.zalo || '',
          telegram: contact.telegram || '',
          note: contact.note || '',
        }
      : { facebook: '', zalo: '', telegram: '', note: '' };
    state.contact = c;
    const hasContact = Boolean(c.facebook || c.zalo || c.telegram || c.note);
    if (els.btnOpenContactModal) {
      els.btnOpenContactModal.classList.toggle('hidden', !hasContact);
    }
    renderContactInto(els.authContactBox, c);
    renderContactInto(els.contactModalBody, c);
  }

  function isLocalAccessHost() {
    const h = String(location.hostname || '').toLowerCase();
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (/^(10\.|192\.168\.|127\.)/.test(h)) return true;
    return /^172\.(1[6-9]|2\d|3[0-1])\./.test(h);
  }

  function syncHideAdminNameUi() {
    if (els.btnToggleHideAdminName) {
      els.btnToggleHideAdminName.textContent = state.hideAdminName ? '🙈' : '👁️';
      els.btnToggleHideAdminName.title = state.hideAdminName
        ? 'Đang ẩn tên Admin — bấm để hiện lại'
        : 'Đang hiện tên Admin — bấm để ẩn đi';
    }
    if (els.chkHideAdminName) {
      els.chkHideAdminName.checked = state.hideAdminName;
    }
  }

  function setHideAdminName(hidden, notify = true) {
    state.hideAdminName = Boolean(hidden);
    localStorage.setItem('j2me_hide_admin_name', state.hideAdminName ? '1' : '0');
    syncHideAdminNameUi();
    renderUserPill();
    if (!els.adminModal.classList.contains('hidden')) {
      loadAdminOverview().catch(() => {});
    }
    if (notify) {
      toast(
        state.hideAdminName
          ? 'Đã ẩn tên Admin (IP vẫn hiển thị bình thường)'
          : 'Đã hiện lại tên Admin',
        'success'
      );
    }
  }

  function renderUserPill() {
    if (!els.userPill || !state.user) return;
    const isAdmin = state.user.role === 'admin';
    if (isAdmin && state.hideAdminName) {
      els.userPill.textContent = state.clientIp ? `🌐 IP: ${state.clientIp}` : '🛡 ••••••';
    } else {
      const ipTxt = state.clientIp ? ` · IP: ${state.clientIp}` : '';
      els.userPill.textContent = `👤 ${state.user.username}${isAdmin ? ' (Admin)' : ''}${ipTxt}`;
    }
    els.userPill.title = state.clientIp ? `IP của bạn: ${state.clientIp} (Bấm để sao chép)` : '';
  }

  function setClientIp(ip) {
    const clean = String(ip || '').trim();
    if (!clean) return;
    state.clientIp = clean;
    if (els.authClientIpHint) {
      els.authClientIpHint.textContent = `IP của bạn: ${clean}`;
      els.authClientIpHint.classList.remove('hidden');
    }
    renderUserPill();
  }

  function applyUserUi(user) {
    state.user = user || null;
    const loggedIn = Boolean(user);
    const isAdmin = Boolean(user && user.role === 'admin');
    state.allowCustomPerf = Boolean(user && (isAdmin || user.allowCustomPerf));
    els.btnLogout.classList.toggle('hidden', !loggedIn);
    els.btnChangePassword.classList.toggle('hidden', !loggedIn);
    els.userPill.classList.toggle('hidden', !loggedIn);
    if (els.btnToggleHideAdminName) {
      els.btnToggleHideAdminName.classList.toggle('hidden', !isAdmin);
    }
    els.btnOpenAdminModal.classList.toggle('hidden', !isAdmin);
    els.adminLocalJarSection.classList.toggle('hidden', !isAdmin);
    if (els.adminRenameSection) {
      els.adminRenameSection.classList.toggle('hidden', !isAdmin);
    }
    if (els.adminShareJarWrap) {
      els.adminShareJarWrap.classList.toggle('hidden', !isAdmin);
    }
    els.lanUrlPill.classList.toggle('hidden', !isAdmin || !isLocalAccessHost());
    if (user) {
      syncHideAdminNameUi();
      renderUserPill();
      if (user.mustChangePassword) {
        toast('Admin đang dùng mật khẩu mặc định (admin123) — hãy bấm 🔑 Đổi MK ngay!', 'error');
      }
    }
    applyPerfUi();
    renderVisitWidget(state.visitSummary);
    renderAnnouncementUi(state.announcement);
  }

  function renderVisitWidget(summary) {
    if (summary && typeof summary === 'object') {
      state.visitSummary = {
        totalViews: Number(summary.totalViews || 0),
        todayViews: Number(summary.todayViews || 0),
        onlineNow: Number(summary.onlineNow || 0),
      };
    }
    const v = state.visitSummary;
    if (!v || !els.floatingVisitWidget) return;
    if (els.floatOnlineCount) els.floatOnlineCount.textContent = String(v.onlineNow);
    if (els.floatTodayViews) els.floatTodayViews.textContent = String(v.todayViews);
    if (els.floatTotalViews) els.floatTotalViews.textContent = String(v.totalViews);
    const isAdmin = Boolean(state.user && state.user.role === 'admin');
    els.floatingVisitWidget.classList.toggle('clickable', isAdmin);
    els.floatingVisitWidget.title = isAdmin
      ? `Đang online: ${v.onlineNow} · Hôm nay: ${v.todayViews} · Tổng: ${v.totalViews} (Bấm để xem thống kê chi tiết)`
      : `Đang online: ${v.onlineNow} · Hôm nay: ${v.todayViews} · Tổng: ${v.totalViews}`;
    els.floatingVisitWidget.classList.remove('hidden');
  }

  function renderAuthVisitStats(summary) {
    renderVisitWidget(summary);
    if (!els.authVisitStats || !summary) return;
    const total = Number(summary.totalViews || 0);
    const today = Number(summary.todayViews || 0);
    const online = Number(summary.onlineNow || 0);
    els.authVisitStats.textContent = `👁 Tổng lượt vào web: ${total} · Hôm nay: ${today} · Đang online: ${online}`;
    els.authVisitStats.classList.remove('hidden');
  }

  function renderAnnouncementInto(container, ann, { allowDismiss = false } = {}) {
    if (!container) return;
    const isActive = Boolean(ann && ann.enabled && ann.message && String(ann.message).trim());
    if (!isActive) {
      container.innerHTML = '';
      container.className = container.id === 'authAnnouncementBanner'
        ? 'home-announcement auth-announcement hidden'
        : 'home-announcement hidden';
      return;
    }

    const level = ['info', 'warning', 'danger', 'success'].includes(ann.level) ? ann.level : 'info';
    const iconMap = { info: '📢', warning: '⚠️', danger: '🚨', success: '🎉' };
    const title = (ann.title && String(ann.title).trim()) || 'Thông báo từ Admin';
    const timeTxt = ann.updatedAt ? `Cập nhật: ${formatClock(ann.updatedAt)}` : '';
    const isAdmin = Boolean(state.user && state.user.role === 'admin');

    container.className = `${container.id === 'authAnnouncementBanner' ? 'home-announcement auth-announcement' : 'home-announcement'} level-${level}`;
    container.innerHTML = `
      <div class="home-announcement-body">
        <div class="home-announcement-icon">${iconMap[level]}</div>
        <div class="home-announcement-text">
          <div class="home-announcement-title">${escapeHtml(title)}</div>
          <div class="home-announcement-msg">${escapeHtml(ann.message)}</div>
          ${timeTxt ? `<div class="home-announcement-time">${escapeHtml(timeTxt)}</div>` : ''}
        </div>
      </div>
      ${allowDismiss ? `
        <div class="home-announcement-actions">
          ${isAdmin ? '<button type="button" class="btn btn-xs btn-secondary" data-ann-edit="1">✏️ Sửa</button>' : ''}
          <button type="button" class="icon-btn" data-ann-dismiss="1" title="Ẩn thông báo này">✕</button>
        </div>
      ` : ''}
    `;

    if (allowDismiss) {
      const editBtn = container.querySelector('[data-ann-edit]');
      if (editBtn) {
        editBtn.addEventListener('click', () => openAdminModal('announce'));
      }
      const closeBtn = container.querySelector('[data-ann-dismiss]');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => {
          const stamp = ann.updatedAt || '1';
          state.dismissedAnnouncementAt = stamp;
          localStorage.setItem('j2me_dismissed_announcement', stamp);
          container.classList.add('hidden');
        });
      }
    }
  }

  function renderAnnouncementUi(announcement) {
    if (announcement !== undefined) {
      state.announcement = announcement || null;
    }
    const ann = state.announcement;
    renderAnnouncementInto(els.authAnnouncementBanner, ann, { allowDismiss: false });

    const isActive = Boolean(ann && ann.enabled && ann.message && String(ann.message).trim());
    const dismissed = isActive && ann.updatedAt && state.dismissedAnnouncementAt === ann.updatedAt;
    if (!isActive || dismissed) {
      renderAnnouncementInto(els.homeAnnouncementBanner, null, { allowDismiss: false });
    } else {
      renderAnnouncementInto(els.homeAnnouncementBanner, ann, { allowDismiss: true });
    }
  }

  function switchAdminTab(tabName) {
    const valid = ['users', 'announce', 'ip', 'system'];
    const target = valid.includes(tabName) ? tabName : 'users';
    state.adminActiveTab = target;
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.adminTab === target);
    });
    document.querySelectorAll('[data-admin-pane]').forEach((pane) => {
      pane.classList.toggle('hidden', pane.dataset.adminPane !== target);
    });
  }

  async function openAdminModal(tabName = 'users') {
    if (!state.user || state.user.role !== 'admin') return;
    els.adminModalError.classList.add('hidden');
    if (els.adminAnnouncementError) els.adminAnnouncementError.classList.add('hidden');
    switchAdminTab(tabName);
    els.adminModal.classList.remove('hidden');
    try {
      await loadAdminOverview();
    } catch (err) {
      els.adminModalError.textContent = err.message;
      els.adminModalError.classList.remove('hidden');
    }
  }

  async function init() {
    try {
      const auth = await api('/api/auth/status');
      state.authRequired = auth.authRequired !== false;
      state.allowPublicRegister = auth.allowPublicRegister !== false;
      state.requireProxy = auth.requireProxy !== false;
      els.authTabRegister.classList.toggle('hidden', !state.allowPublicRegister);
      setClientIp(auth.clientIp);
      renderAuthVisitStats(auth.visitSummary);
      renderContactUi(auth.contact || {});
      renderAnnouncementUi(auth.announcement || null);

      if (!auth.authenticated || !auth.user) {
        applyUserUi(null);
        switchAuthTab('login');
        els.authOverlay.classList.remove('hidden');
        return;
      }
      applyUserUi(auth.user);
      await loadAllData();
      startPolling();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function loadAllData() {
    const [health, jarsData, sessData, proxyData] = await Promise.all([
      api('/api/health'),
      api('/api/jars'),
      api('/api/sessions'),
      api('/api/proxies'),
    ]);
    state.jars = jarsData.jars || [];
    state.sessions = sessData.sessions || [];
    state.proxies = proxyData.proxies || [];
    if (health.requireProxy !== undefined) {
      state.requireProxy = Boolean(health.requireProxy);
    }
    if (health.allowCustomPerf !== undefined) {
      const nextCustom = Boolean(health.allowCustomPerf);
      if (nextCustom !== state.allowCustomPerf) {
        state.allowCustomPerf = nextCustom;
        applyPerfUi();
      }
    }

    updateHealthHeader(health);

    if (state.selectedSessionId && !state.sessions.some((s) => s.id === state.selectedSessionId)) {
      state.selectedSessionId = null;
    }
    if (!state.selectedSessionId && state.sessions.length > 0) {
      state.selectedSessionId = state.sessions[0].id;
    }

    renderSidebar();
    renderStage();
    if (!els.proxyModal.classList.contains('hidden')) {
      renderProxyList();
    }
    if (!els.sessionModal.classList.contains('hidden')) {
      populateProxySelect(els.sessProxyId, els.sessProxyId.value);
    }
    if (!els.jarModal.classList.contains('hidden')) {
      renderSharedModalJars();
    }
    if (state.view === 'grid') {
      renderGrid();
    }
  }

  function updateHealthHeader(health) {
    if (health.clientIp) {
      setClientIp(health.clientIp);
    }
    if (health.visitSummary) {
      renderVisitWidget(health.visitSummary);
    }
    if (health.announcement !== undefined) {
      renderAnnouncementUi(health.announcement);
    }
    if (health.lanUrls && health.lanUrls.length > 0 && isLocalAccessHost()) {
      els.lanUrlPill.textContent = health.lanUrls[0];
      els.lanUrlPill.classList.remove('hidden');
    } else {
      els.lanUrlPill.classList.add('hidden');
    }
    if (els.proxyCountLabel) {
      els.proxyCountLabel.textContent = String(state.proxies.length);
    }
    const ram = health.serverRam;
    if (health.memory) {
      const limitTxt = ram && ram.maxTotalSessionRamMb > 0 ? `${ram.maxTotalSessionRamMb} MB` : 'Không giới hạn';
      const ramPoolTxt = ram && ram.usedSessionRamMb !== undefined ? `Tổng RAM treo: ${ram.usedSessionRamMb} / ${limitTxt}` : '';
      els.serverStatsText.textContent = `${ramPoolTxt ? `${ramPoolTxt} · ` : ''}Máy trống ${health.memory.freeMb}/${health.memory.totalMb} MB`;
    } else {
      els.serverStatsText.textContent = `Đang treo ${health.runningCount || 0}/${health.maxSessions || '?'} acc · Chế độ treo ngầm 24/24`;
    }
    if (health.allowCustomPerf !== undefined) {
      const nextCustom = Boolean(health.allowCustomPerf);
      if (nextCustom !== state.allowCustomPerf) {
        state.allowCustomPerf = nextCustom;
        applyPerfUi();
      }
    }
    applyServerRamUi(health.serverRam || null);
  }

  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function startPolling() {
    stopPolling();
    state.pollTimer = setInterval(async () => {
      try {
        const [health, sessData, proxyData] = await Promise.all([
          api('/api/health'),
          api('/api/sessions'),
          api('/api/proxies'),
        ]);
        state.sessions = sessData.sessions || [];
        state.proxies = proxyData.proxies || [];
        updateHealthHeader(health);
        renderSidebar();
        updateStageHeader();
        if (state.view === 'grid') {
          renderGrid();
        }
      } catch (_) {}
    }, 5000);
  }

  function populateProxySelect(selectEl, selectedProxyId) {
    if (!selectEl) return;
    selectEl.innerHTML = '';

    if (!state.requireProxy) {
      const directOpt = document.createElement('option');
      directOpt.value = '';
      directOpt.textContent = '🌐 IP gốc máy chủ (Direct)';
      selectEl.appendChild(directOpt);
    } else if (state.proxies.length === 0) {
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.disabled = true;
      emptyOpt.selected = true;
      emptyOpt.textContent = '⚠ Chưa có Proxy — hãy thêm Proxy trước';
      selectEl.appendChild(emptyOpt);
      return;
    } else if (!selectedProxyId && selectEl !== els.sessProxyId) {
      const pickOpt = document.createElement('option');
      pickOpt.value = '';
      pickOpt.disabled = true;
      pickOpt.selected = true;
      pickOpt.textContent = '⚠ Chọn Proxy của bạn';
      selectEl.appendChild(pickOpt);
    }

    for (const p of state.proxies) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const userPart = p.username ? ` · ${p.username}` : '';
      const ipPart = p.lastCheck && p.lastCheck.exitIp && p.lastCheck.exitIp !== p.host ? ` → ${p.lastCheck.exitIp}` : '';
      const lbl = p.label ? ` (${p.label})` : '';
      const chk = p.lastCheck
        ? (p.lastCheck.gamePortOk ? ' · ✅19128' : (p.lastCheck.ok ? ' · ⚠Chặn19128' : ' · ❌Lỗi'))
        : '';
      opt.textContent = `${p.type.toUpperCase()} ${p.host}:${p.port}${userPart}${ipPart}${lbl} [${p.usedByCount}/2 acc]${chk}`;
      selectEl.appendChild(opt);
    }

    if (selectedProxyId && state.proxies.some((p) => p.id === selectedProxyId)) {
      selectEl.value = selectedProxyId;
    } else if (state.requireProxy && selectEl === els.sessProxyId && state.proxies.length > 0) {
      const freeProxy = state.proxies.find((p) => p.usedByCount < 2) || state.proxies[0];
      selectEl.value = freeProxy.id;
    } else if (!state.requireProxy) {
      selectEl.value = selectedProxyId || '';
    }
  }

  function renderSidebar() {
    const activeSessions = state.sessions.filter((s) => s.status === 'running' || s.status === 'starting');
    els.afkCounterPill.textContent = `${activeSessions.length} / ${state.sessions.length} acc đang treo`;
    els.activeCountLabel.textContent = String(activeSessions.length);
    els.btnStopAllSidebar.classList.toggle('hidden', activeSessions.length === 0);

    els.activeSessionList.innerHTML = '';
    if (activeSessions.length === 0) {
      els.activeSessionList.innerHTML = '<div class="muted small">Không có phiên nào đang chạy.</div>';
    } else {
      for (const s of activeSessions) {
        const row = document.createElement('div');
        row.className = `active-row ${s.id === state.selectedSessionId ? 'active' : ''}`;
        const ramStr = s.rssMb ? ` · ${s.rssMb}MB` : '';
        row.innerHTML = `
          <div class="active-row-info">
            <span class="active-row-name">${escapeHtml(s.name)}</span>
            <span class="active-row-sub">${formatUptime(s.uptimeMs)}${ramStr} · ${s.width}×${s.height}</span>
          </div>
          <button class="btn btn-xs btn-danger" data-close-active="${s.id}" title="Đóng phiên đang treo này">✕ Đóng</button>
        `;
        row.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-close-active]');
          if (btn) {
            e.stopPropagation();
            handleQuickSessionAction('stop', btn.dataset.closeActive);
            return;
          }
          selectSession(s.id);
          setView('focus');
        });
        els.activeSessionList.appendChild(row);
      }
    }

    els.sessionList.innerHTML = '';
    if (state.sessions.length === 0) {
      els.sessionList.innerHTML = '<div class="muted small">Chưa có phiên nào. Bấm + để tạo.</div>';
    } else {
      for (const s of state.sessions) {
        const card = document.createElement('div');
        card.className = `list-card ${s.id === state.selectedSessionId ? 'active' : ''}`;
        const ramTxt = s.status === 'running' && s.rssMb ? ` · ${s.rssMb}MB` : '';
        card.innerHTML = `
          <div class="card-top">
            <div class="card-title-row">
              ${s.jarIcon
                ? `<img class="jar-icon" src="${s.jarIcon}" alt="">`
                : `<div class="jar-icon-placeholder">J</div>`}
              <span class="card-name">${escapeHtml(s.name)}</span>
            </div>
            <span class="${statusBadgeClass(s.status)}">${statusLabel(s.status)}</span>
          </div>
          <div class="card-meta">
            <span>${escapeHtml(s.jarName)}</span>
            <span>${s.status === 'running' ? `${formatUptime(s.uptimeMs)}${ramTxt}` : `${s.width}×${s.height} · ${s.maxMemMb}MB`}</span>
          </div>
          <div class="proxy-chip">🌐 ${escapeHtml((s.proxyLabel || '⚠ Chưa gán Proxy') + (s.proxyExitIp ? ` → ${s.proxyExitIp}` : ''))}</div>
          <div class="card-actions">
            ${s.status === 'stopped'
              ? `<button class="btn btn-sm btn-success" style="flex:1" data-action="start" data-id="${s.id}">▶ Chạy treo</button>`
              : `<button class="btn btn-sm btn-danger" style="flex:1" data-action="stop" data-id="${s.id}">✕ Đóng phiên</button>`}
            <button class="btn btn-sm btn-danger-soft" data-action="delete" data-id="${s.id}" title="Xóa hẳn phiên treo và dữ liệu RMS">🗑 Xóa</button>
          </div>
        `;
        card.addEventListener('click', (e) => {
          const actBtn = e.target.closest('[data-action]');
          if (actBtn) {
            e.stopPropagation();
            handleQuickSessionAction(actBtn.dataset.action, actBtn.dataset.id);
            return;
          }
          selectSession(s.id);
          setView('focus');
        });
        els.sessionList.appendChild(card);
      }
    }

    els.jarList.innerHTML = '';
    if (state.jars.length === 0) {
      els.jarList.innerHTML = '<div class="muted small">Chưa có file .jar nào.</div>';
    } else {
      const renderJarGroup = (title, items) => {
        if (!items.length) return;
        const hdr = document.createElement('div');
        hdr.className = 'jar-group-title';
        hdr.textContent = title;
        els.jarList.appendChild(hdr);
        for (const j of items) {
          const canDel = state.user && (state.user.role === 'admin' || (j.ownerId && j.ownerId === state.user.id));
          const card = document.createElement('div');
          card.className = 'list-card';
          card.innerHTML = `
            <div class="card-top">
              <div class="card-title-row">
                ${j.iconDataUrl
                  ? `<img class="jar-icon" src="${j.iconDataUrl}" alt="">`
                  : `<div class="jar-icon-placeholder">J</div>`}
                <span class="card-name" title="${escapeHtml(j.originalName)}">${escapeHtml(j.midletName)}</span>
              </div>
              <span class="muted small">v${escapeHtml(j.midletVersion)}</span>
            </div>
            <div class="card-meta">
              <span>${escapeHtml(j.originalName)}</span>
              <span>${formatBytes(j.size)}</span>
            </div>
            <div class="card-actions">
              <button class="btn btn-sm btn-primary" style="flex:1" data-jar-create="${j.id}">+ Treo file này</button>
              ${canDel
                ? `<button class="btn btn-sm btn-secondary" data-jar-rename="${j.id}" title="Đổi tên hiển thị">✏️</button>
                   <button class="btn btn-sm btn-danger-soft" data-jar-delete="${j.id}" title="Xóa file .JAR này">🗑 Xóa</button>`
                : `<span class="usage-badge" title="Game có sẵn do Admin cung cấp">Admin</span>`}
            </div>
          `;
          card.querySelector('[data-jar-create]').addEventListener('click', () => openSessionModal(j.id));
          const renameBtn = card.querySelector('[data-jar-rename]');
          if (renameBtn) {
            renameBtn.addEventListener('click', () => renameJar(j));
          }
          const delBtn = card.querySelector('[data-jar-delete]');
          if (delBtn) {
            delBtn.addEventListener('click', () => deleteJar(j.id));
          }
          els.jarList.appendChild(card);
        }
      };

      const sharedJars = state.jars.filter((j) => j.shared || !j.ownerId);
      const privateJars = state.jars.filter((j) => !j.shared && j.ownerId);
      const privateTitle = state.user && state.user.role === 'admin'
        ? '📁 Bản riêng / Khách tải lên'
        : '📁 Bản riêng của bạn';
      renderJarGroup('⭐ Bản có sẵn (Admin)', sharedJars);
      renderJarGroup(privateTitle, privateJars);
    }
  }

  async function handleQuickSessionAction(action, id) {
    try {
      if (action === 'start') {
        await api(`/api/sessions/${id}/start`, { method: 'POST' });
        toast('Đang khởi động phiên treo...', 'success');
      } else if (action === 'stop') {
        await api(`/api/sessions/${id}/stop`, { method: 'POST' });
        toast('Đã đóng phiên đang treo');
      } else if (action === 'delete') {
        const target = state.sessions.find((s) => s.id === id);
        const label = target ? target.name : id;
        if (!confirm(`Xóa hẳn phiên "${label}" và dữ liệu RMS riêng?`)) return;
        await api(`/api/sessions/${id}`, { method: 'DELETE' });
        if (state.selectedSessionId === id) {
          disconnectWebSocket();
          state.selectedSessionId = null;
          localStorage.removeItem('j2me_selected_session');
        }
        toast(`Đã xóa phiên "${label}"`);
        await loadAllData();
        return;
      }
      await loadAllData();
      if (id === state.selectedSessionId) {
        connectWebSocket(id);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function stopAllSessionsAction() {
    try {
      await api('/api/sessions/stop-all', { method: 'POST' });
      toast('Đã đóng toàn bộ các phiên đang treo');
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function startAllSessionsAction() {
    try {
      await api('/api/sessions/start-all', { method: 'POST' });
      toast('Đang khởi chạy tất cả các phiên...', 'success');
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function selectSession(id) {
    state.selectedSessionId = id;
    state.displayInfo = null;
    if (id) {
      localStorage.setItem('j2me_selected_session', id);
    } else {
      localStorage.removeItem('j2me_selected_session');
    }
    renderSidebar();
    renderStage();
  }

  function getSelectedSession() {
    return state.sessions.find((s) => s.id === state.selectedSessionId) || null;
  }

  function renderStage() {
    const s = getSelectedSession();
    if (!s) {
      els.noSessionPlaceholder.classList.remove('hidden');
      els.activeSessionStage.classList.add('hidden');
      disconnectWebSocket();
      return;
    }

    els.noSessionPlaceholder.classList.add('hidden');
    els.activeSessionStage.classList.remove('hidden');
    state.logs = [];
    els.logsContent.textContent = '';

    updateStageHeader();
    applyCanvasDimensions(s.width, s.height);
    connectWebSocket(s.id);
  }

  function updateStageHeader() {
    const s = getSelectedSession();
    if (!s) return;

    els.stageSessionName.textContent = s.name;
    els.stageStatusBadge.className = statusBadgeClass(s.status);
    els.stageStatusBadge.textContent = statusLabel(s.status);

    const fpsShown = state.displayInfo && state.displayInfo.fps ? `${state.displayInfo.fps} FPS` : `${s.activeFps}/${s.idleFps} FPS`;
    const uptimeText = s.status === 'running' ? ` · Treo ${formatUptime(s.uptimeMs)}` : '';
    els.stageMetaBadge.textContent = `${s.jarName} · ${s.width}×${s.height} · ${fpsShown}${uptimeText}`;

    const isStopped = s.status === 'stopped';
    els.btnStart.classList.toggle('hidden', !isStopped);
    els.btnStop.classList.toggle('hidden', isStopped);

    if (s.status === 'running') {
      const snapTxt = s.lastFrameAt ? ` · Ảnh nền: ${formatClock(s.lastFrameAt)}` : '';
      els.afkNoticeText.textContent = `✓ Đang treo liên tục ${formatUptime(s.uptimeMs)} (từ ${formatClock(s.startedAt)} · PID ${s.pid || '--'}${snapTxt}) — Tắt web vẫn chạy ngầm ${s.idleFps} FPS (xem 📜 Logs để kiểm chứng)`;
    } else {
      els.afkNoticeText.textContent = `✓ Đóng tab trình duyệt game vẫn treo ngầm 24/24 (tự hạ xuống ${s.idleFps} FPS khi không xem)`;
    }

    const info = state.displayInfo || s.displayInfo;
    const ramLabel = formatSessionRam(s, info);
    if (s.status === 'running' && info) {
      const rFps = info.realFps !== undefined ? info.realFps : '--';
      const sFps = info.sentFps !== undefined ? info.sentFps : '--';
      const encMs = info.encodeUs !== undefined ? `${(info.encodeUs / 1000).toFixed(1)}ms` : '--';
      els.telemetryPill.textContent = `${ramLabel} · Game ${rFps} FPS · Stream ${sFps} FPS · PNG ${encMs}`;
    } else {
      els.telemetryPill.textContent = `${ramLabel} · ${isStopped ? 'Chưa chạy' : 'Đang khởi động'}`;
    }

    const resKey = `${s.width}x${s.height}`;
    if (Array.from(els.selectResolution.options).some((o) => o.value === resKey)) {
      els.selectResolution.value = resKey;
    }
    if (!state.allowCustomPerf) {
      els.selectFpsProfile.value = '24/4';
    } else {
      const fpsKey = `${s.activeFps}/${s.idleFps}`;
      if (Array.from(els.selectFpsProfile.options).some((o) => o.value === fpsKey)) {
        els.selectFpsProfile.value = fpsKey;
      }
    }
    populateProxySelect(els.selectSessionProxy, s.proxyId);
    els.chkAutoRestart.checked = Boolean(s.autoRestart);

    if (isStopped) {
      els.canvasOverlayMsg.textContent = 'Phiên đang dừng — Bấm "▶ Chạy treo" để khởi động';
      els.canvasOverlayMsg.classList.remove('hidden');
    } else if (s.status === 'starting') {
      els.canvasOverlayMsg.textContent = 'Đang khởi động máy ảo J2ME...';
      els.canvasOverlayMsg.classList.remove('hidden');
    } else {
      els.canvasOverlayMsg.classList.add('hidden');
    }

    const paused = Boolean(state.displayInfo && state.displayInfo.paused);
    els.btnPause.textContent = paused ? '▶ Tiếp tục' : '⏸ Tạm dừng';
  }

  function applyCanvasDimensions(w, h) {
    state.nativeWidth = w;
    state.nativeHeight = h;
    if (els.gameCanvas.width !== w) els.gameCanvas.width = w;
    if (els.gameCanvas.height !== h) els.gameCanvas.height = h;

    let scale = 1.5;
    if (state.zoom === 'auto') {
      const availW = Math.max(200, window.innerWidth - (window.innerWidth > 900 ? 640 : 44));
      const availH = Math.max(240, window.innerHeight - 320);
      scale = Math.min(2.2, Math.max(0.8, Math.min(availW / w, availH / h)));
    } else {
      scale = Number(state.zoom) || 1.5;
      if (window.innerWidth <= 900) {
        const maxScale = Math.max(0.5, (window.innerWidth - 36) / w);
        scale = Math.min(scale, maxScale);
      }
    }
    els.gameCanvas.style.width = `${Math.round(w * scale)}px`;
    els.gameCanvas.style.height = `${Math.round(h * scale)}px`;
  }

  function scheduleLatestFrameRender() {
    if (state.isDecodingFrame || !state.pendingFrameBlob) return;
    state.isDecodingFrame = true;
    const blob = state.pendingFrameBlob;
    state.pendingFrameBlob = null;

    const finish = () => {
      state.isDecodingFrame = false;
      if (state.pendingFrameBlob) {
        scheduleLatestFrameRender();
      }
    };

    if (typeof createImageBitmap === 'function') {
      createImageBitmap(blob).then((bmp) => {
        requestAnimationFrame(() => {
          if (bmp.width !== state.nativeWidth || bmp.height !== state.nativeHeight) {
            applyCanvasDimensions(bmp.width, bmp.height);
          }
          ctx.drawImage(bmp, 0, 0);
          bmp.close();
          finish();
        });
      }).catch(finish);
    } else {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        requestAnimationFrame(() => {
          if (img.width !== state.nativeWidth || img.height !== state.nativeHeight) {
            applyCanvasDimensions(img.width, img.height);
          }
          ctx.drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
          finish();
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        finish();
      };
      img.src = url;
    }
  }

  function disconnectWebSocket() {
    state.pendingFrameBlob = null;
    if (state.ws) {
      try { state.ws.close(); } catch (_) {}
      state.ws = null;
      state.wsSessionId = null;
    }
  }

  function connectWebSocket(sessionId) {
    if (state.ws && state.wsSessionId === sessionId && state.ws.readyState <= 1) {
      return;
    }
    disconnectWebSocket();

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/session/${encodeURIComponent(sessionId)}`);
    ws.binaryType = 'arraybuffer';
    state.ws = ws;
    state.wsSessionId = sessionId;

    ws.onmessage = (event) => {
      if (state.ws !== ws) return;

      if (event.data instanceof ArrayBuffer) {
        els.canvasOverlayMsg.classList.add('hidden');
        state.pendingFrameBlob = new Blob([event.data], { type: 'image/png' });
        scheduleLatestFrameRender();
        return;
      }

      try {
        const msg = JSON.parse(event.data);
        if (msg.t === 'init') {
          if (Array.isArray(msg.logs)) {
            state.logs = msg.logs;
            renderLogs();
          }
        } else if (msg.t === 'log') {
          state.logs.push(msg.line);
          if (state.logs.length > 300) state.logs.shift();
          renderLogs();
        } else if (msg.t === 'meta') {
          state.displayInfo = msg;
          updateDisplayInfoUi(msg);
          updateStageHeader();
        } else if (msg.t === 'status') {
          const s = getSelectedSession();
          if (s) {
            s.status = msg.status;
            renderSidebar();
            updateStageHeader();
          }
        }
      } catch (_) {}
    };

    ws.onclose = () => {
      if (state.ws === ws && state.selectedSessionId === sessionId) {
        setTimeout(() => {
          if (state.selectedSessionId === sessionId && (!state.ws || state.ws.readyState > 1)) {
            connectWebSocket(sessionId);
          }
        }, 2000);
      }
    };
  }

  function sendWs(obj) {
    if (state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify(obj));
    }
  }

  function updateDisplayInfoUi(meta) {
    if (!meta) return;
    if (meta.isTextInput) {
      els.textInputBar.classList.add('highlight');
      els.lcduiPromptBadge.classList.remove('hidden');
      const titlePart = meta.label || meta.title || meta.displayType;
      els.lcduiPromptHint.textContent = `Đang nhập tại: ${titlePart}`;
      if (document.activeElement !== els.textInputField && meta.text && !els.textInputField.value) {
        els.textInputField.value = meta.text;
      }
    } else {
      els.textInputBar.classList.remove('highlight');
      els.lcduiPromptBadge.classList.add('hidden');
      els.lcduiPromptHint.textContent = 'Nhập / dán tiếng Việt, tài khoản, mật khẩu hoặc lệnh chat rồi gửi vào game:';
    }
  }

  function renderLogs() {
    if (!state.showLogs) return;
    els.logsContent.textContent = state.logs.join('\n');
    els.logsContent.scrollTop = els.logsContent.scrollHeight;
  }

  // Canvas pointer / touch mapping
  function getCanvasCoords(ev) {
    const rect = els.gameCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(state.nativeWidth - 1, Math.round(((ev.clientX - rect.left) / rect.width) * state.nativeWidth)));
    const y = Math.max(0, Math.min(state.nativeHeight - 1, Math.round(((ev.clientY - rect.top) / rect.height) * state.nativeHeight)));
    return { x, y };
  }

  els.gameCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    els.canvasWrapper.focus();
    state.pointerDown = true;
    els.gameCanvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e);
    sendWs({ t: 'ptr', act: 'down', x, y });
  });

  els.gameCanvas.addEventListener('pointermove', (e) => {
    if (!state.pointerDown) return;
    const { x, y } = getCanvasCoords(e);
    sendWs({ t: 'ptr', act: 'move', x, y });
  });

  function endPointer(e) {
    if (!state.pointerDown) return;
    state.pointerDown = false;
    const { x, y } = getCanvasCoords(e);
    sendWs({ t: 'ptr', act: 'up', x, y });
  }
  els.gameCanvas.addEventListener('pointerup', endPointer);
  els.gameCanvas.addEventListener('pointercancel', endPointer);

  // Virtual keypad
  document.querySelectorAll('.kp-btn[data-key]').forEach((btn) => {
    const code = Number(btn.dataset.key);
    let active = false;
    const press = (e) => {
      e.preventDefault();
      if (active) return;
      active = true;
      btn.classList.add('pressed');
      sendWs({ t: 'key', code, down: true });
    };
    const release = (e) => {
      if (!active) return;
      e.preventDefault();
      active = false;
      btn.classList.remove('pressed');
      sendWs({ t: 'key', code, down: false });
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });

  // Physical Keyboard -> J2ME
  function mapPhysicalKey(e) {
    switch (e.key) {
      case 'ArrowUp': return -1;
      case 'ArrowDown': return -2;
      case 'ArrowLeft': return -3;
      case 'ArrowRight': return -4;
      case 'Enter': return -5;
      case ' ': return state.qwertyMode ? 32 : -5;
      case 'F1': return -6;
      case 'F2': return -7;
      case 'Backspace': return -8;
      case 'q':
      case 'Q': return state.qwertyMode ? e.key.charCodeAt(0) : -6;
      case 'e':
      case 'E': return state.qwertyMode ? e.key.charCodeAt(0) : -7;
      default:
        if (/^[0-9*#]$/.test(e.key)) {
          return e.key.charCodeAt(0);
        }
        if (state.qwertyMode && e.key.length === 1) {
          return e.key.charCodeAt(0);
        }
        return null;
    }
  }

  window.addEventListener('keydown', (e) => {
    if (state.view !== 'focus' || !getSelectedSession()) return;
    const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const code = mapPhysicalKey(e);
    if (code !== null) {
      e.preventDefault();
      if (!e.repeat) {
        sendWs({ t: 'key', code, down: true });
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (state.view !== 'focus' || !getSelectedSession()) return;
    const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const code = mapPhysicalKey(e);
    if (code !== null) {
      e.preventDefault();
      sendWs({ t: 'key', code, down: false });
    }
  });

  // Text bar actions
  function sendTextFromBar(submit) {
    const val = els.textInputField.value;
    const mode = els.selectTextMode.value;
    sendWs({ t: 'text', value: val, submit, mode });
    toast(submit ? 'Đã gửi chữ + OK vào game' : 'Đã gửi chữ vào game', 'success');
  }
  els.btnSendText.addEventListener('click', () => sendTextFromBar(false));
  els.btnSendTextSubmit.addEventListener('click', () => sendTextFromBar(true));
  els.textInputField.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendTextFromBar(true);
    }
  });

  // Toolbar bindings
  els.btnStopAllSidebar.addEventListener('click', stopAllSessionsAction);
  els.btnGridStopAll.addEventListener('click', stopAllSessionsAction);
  els.btnGridStartAll.addEventListener('click', startAllSessionsAction);

  els.btnStart.addEventListener('click', () => {
    const s = getSelectedSession();
    if (s) handleQuickSessionAction('start', s.id);
  });
  els.btnStop.addEventListener('click', () => {
    const s = getSelectedSession();
    if (s) handleQuickSessionAction('stop', s.id);
  });
  els.btnRestart.addEventListener('click', async () => {
    const s = getSelectedSession();
    if (!s) return;
    try {
      await api(`/api/sessions/${s.id}/restart`, { method: 'POST' });
      toast('Đang khởi động lại phiên...', 'success');
      await loadAllData();
      connectWebSocket(s.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  els.btnPause.addEventListener('click', () => {
    const paused = Boolean(state.displayInfo && state.displayInfo.paused);
    sendWs({ t: 'pause', paused: !paused });
  });

  els.selectOptPreset.addEventListener('change', async () => {
    const key = els.selectOptPreset.value;
    const preset = OPT_PRESETS[key];
    els.selectOptPreset.value = '';
    const s = getSelectedSession();
    if (!preset || !s) return;

    const ramChanged = preset.maxMemMb !== s.maxMemMb;
    try {
      await api(`/api/sessions/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify(preset),
      });
      applyCanvasDimensions(preset.width, preset.height);
      await loadAllData();
      toast(
        ramChanged && s.status !== 'stopped'
          ? `Đã áp dụng ${preset.width}×${preset.height} · ${preset.activeFps}/${preset.idleFps} FPS (bấm Khởi động lại để áp dụng RAM ${preset.maxMemMb}MB)`
          : `Đã áp dụng preset: ${preset.width}×${preset.height} · ${preset.maxMemMb}MB · ${preset.activeFps}/${preset.idleFps} FPS`,
        'success'
      );
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  els.selectResolution.addEventListener('change', () => {
    const [w, h] = els.selectResolution.value.split('x').map(Number);
    sendWs({ t: 'resize', w, h });
    applyCanvasDimensions(w, h);
  });
  els.selectFpsProfile.addEventListener('change', () => {
    const [active, idle] = els.selectFpsProfile.value.split('/').map(Number);
    sendWs({ t: 'fps', active, idle });
  });
  els.selectZoom.addEventListener('change', () => {
    state.zoom = els.selectZoom.value;
    applyCanvasDimensions(state.nativeWidth, state.nativeHeight);
  });
  els.selectSessionProxy.addEventListener('change', async () => {
    const s = getSelectedSession();
    if (!s) return;
    const proxyId = els.selectSessionProxy.value || null;
    if (!proxyId && state.requireProxy) {
      toast('Bắt buộc chọn 1 Proxy riêng (IP gốc máy chủ đã tắt)', 'error');
      populateProxySelect(els.selectSessionProxy, s.proxyId);
      return;
    }
    try {
      await api(`/api/sessions/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ proxyId }),
      });
      if (s.status !== 'stopped') {
        if (confirm('Đã gán Proxy mới cho phiên. Bạn có muốn khởi động lại phiên để dùng IP mới ngay không?')) {
          await api(`/api/sessions/${s.id}/restart`, { method: 'POST' });
          toast('Đang khởi động lại với Proxy mới...', 'success');
        } else {
          toast('Đã lưu Proxy mới (sẽ áp dụng ở lần chạy tiếp theo)');
        }
      } else {
        toast('Đã cập nhật Proxy cho phiên', 'success');
      }
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
      populateProxySelect(els.selectSessionProxy, s.proxyId);
    }
  });
  els.chkAutoRestart.addEventListener('change', async () => {
    const s = getSelectedSession();
    if (!s) return;
    try {
      await api(`/api/sessions/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ autoRestart: els.chkAutoRestart.checked }),
      });
      toast('Đã cập nhật Auto-Restart');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  els.btnToggleQwerty.addEventListener('click', () => {
    state.qwertyMode = !state.qwertyMode;
    els.btnToggleQwerty.classList.toggle('active', state.qwertyMode);
    els.btnToggleQwerty.textContent = state.qwertyMode ? '⌨ QWERTY: Bật' : '⌨ QWERTY: Tắt';
  });
  els.btnToggleKeypad.addEventListener('click', () => {
    state.showKeypad = !state.showKeypad;
    els.btnToggleKeypad.classList.toggle('active', state.showKeypad);
    els.keypadPanel.classList.toggle('hidden', !state.showKeypad);
  });
  els.btnToggleLogs.addEventListener('click', () => {
    state.showLogs = !state.showLogs;
    els.btnToggleLogs.classList.toggle('active', state.showLogs);
    els.logsDrawer.classList.toggle('hidden', !state.showLogs);
    renderLogs();
  });
  els.btnClearLogsView.addEventListener('click', () => {
    state.showLogs = false;
    els.btnToggleLogs.classList.remove('active');
    els.logsDrawer.classList.add('hidden');
  });
  els.btnScreenshot.addEventListener('click', () => {
    const s = getSelectedSession();
    if (!s) return;
    const link = document.createElement('a');
    link.href = `/api/sessions/${s.id}/screenshot?t=${Date.now()}`;
    link.download = `${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    link.click();
  });
  els.btnResetRms.addEventListener('click', async () => {
    const s = getSelectedSession();
    if (!s) return;
    if (!confirm(`Xóa toàn bộ dữ liệu RMS (tài khoản đã lưu, cài đặt) của phiên "${s.name}"?`)) return;
    try {
      await api(`/api/sessions/${s.id}/reset-rms`, { method: 'POST' });
      toast('Đã xóa RMS của phiên', 'success');
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  els.btnDeleteSession.addEventListener('click', async () => {
    const s = getSelectedSession();
    if (!s) return;
    if (!confirm(`Xóa hẳn phiên "${s.name}" và dữ liệu RMS riêng?`)) return;
    try {
      await api(`/api/sessions/${s.id}`, { method: 'DELETE' });
      toast('Đã xóa phiên');
      state.selectedSessionId = null;
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // View Switcher & Grid
  function setView(view) {
    state.view = view;
    els.btnViewFocus.classList.toggle('active', view === 'focus');
    els.btnViewGrid.classList.toggle('active', view === 'grid');
    els.focusView.classList.toggle('hidden', view !== 'focus');
    els.gridView.classList.toggle('hidden', view !== 'grid');
    if (view === 'grid') {
      renderGrid();
    }
  }
  els.btnViewFocus.addEventListener('click', () => setView('focus'));
  els.btnViewGrid.addEventListener('click', () => setView('grid'));
  els.btnGridRefresh.addEventListener('click', () => loadAllData());

  function renderGrid() {
    els.sessionGrid.innerHTML = '';
    if (state.sessions.length === 0) {
      els.sessionGrid.innerHTML = '<div class="muted">Chưa có phiên nào.</div>';
      return;
    }
    const ts = Date.now();
    for (const s of state.sessions) {
      const card = document.createElement('div');
      card.className = 'grid-card';
      const ramStr = s.rssMb ? `${s.rssMb}MB` : `${s.maxMemMb}MB`;
      card.innerHTML = `
        <div class="grid-thumb-box">
          ${s.hasFrame
            ? `<img src="/api/sessions/${s.id}/screenshot?t=${ts}" alt="${escapeHtml(s.name)}">`
            : `<span class="muted small">${s.status === 'running' ? 'Đang lấy ảnh...' : 'Phiên đang dừng'}</span>`}
        </div>
        <div class="grid-card-body">
          <div class="card-top">
            <strong class="card-name">${escapeHtml(s.name)}</strong>
            <span class="${statusBadgeClass(s.status)}">${statusLabel(s.status)}</span>
          </div>
          <div class="card-meta">
            <span>${escapeHtml(s.jarName)}</span>
            <span>${s.status === 'running' ? `${formatUptime(s.uptimeMs)} · ${ramStr}` : `${s.width}×${s.height} · ${s.maxMemMb}MB`}</span>
          </div>
          <div class="proxy-chip">🌐 ${escapeHtml((s.proxyLabel || '⚠ Chưa gán Proxy') + (s.proxyExitIp ? ` → ${s.proxyExitIp}` : ''))}</div>
          <div class="card-actions">
            ${s.status === 'stopped'
              ? `<button class="btn btn-sm btn-success" style="flex:1" data-grid-act="start">▶ Chạy</button>`
              : `<button class="btn btn-sm btn-danger" style="flex:1" data-grid-act="stop">✕ Đóng phiên</button>`}
            <button class="btn btn-sm btn-secondary" data-grid-act="open">Điều khiển</button>
            <button class="btn btn-sm btn-ghost danger-text" data-grid-act="delete" title="Xóa hẳn phiên này">🗑</button>
          </div>
        </div>
      `;
      card.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-grid-act]');
        if (btn) {
          e.stopPropagation();
          const act = btn.dataset.gridAct;
          if (act === 'start' || act === 'stop' || act === 'delete') {
            handleQuickSessionAction(act, s.id);
            return;
          }
        }
        selectSession(s.id);
        setView('focus');
      });
      els.sessionGrid.appendChild(card);
    }
  }

  // Modals
  function applyModalPreset(key) {
    const p = OPT_PRESETS[key];
    if (!p) return;
    els.sessWidth.value = p.width;
    els.sessHeight.value = p.height;
    els.sessMaxMem.value = p.maxMemMb;
    els.sessActiveFps.value = p.activeFps;
    els.sessIdleFps.value = p.idleFps;
    const resKey = `${p.width}x${p.height}`;
    if (Array.from(els.sessResPreset.options).some((o) => o.value === resKey)) {
      els.sessResPreset.value = resKey;
      els.customResRow.classList.add('hidden');
    }
  }

  function openSessionModal(preselectJarId = null) {
    if (state.serverRam && state.serverRam.isFull) {
      toast(state.serverRam.reason || 'Máy chủ hiện đang quá tải, tạm khóa tạo phiên mới. Vui lòng liên hệ Admin!', 'error');
      return;
    }
    els.sessionModalError.classList.add('hidden');
    els.sessJarId.innerHTML = '';
    if (state.jars.length === 0) {
      toast('Hãy Upload hoặc chọn ít nhất 1 file .JAR trước', 'error');
      openJarModal();
      return;
    }

    const sharedJars = state.jars.filter((j) => j.shared || !j.ownerId);
    const privateJars = state.jars.filter((j) => !j.shared && j.ownerId);
    const appendGroup = (label, items) => {
      if (!items.length) return;
      const grp = document.createElement('optgroup');
      grp.label = label;
      for (const j of items) {
        const opt = document.createElement('option');
        opt.value = j.id;
        opt.textContent = `${j.midletName} (${j.originalName})`;
        grp.appendChild(opt);
      }
      els.sessJarId.appendChild(grp);
    };
    appendGroup('⭐ Bản có sẵn (Admin)', sharedJars);
    appendGroup('📁 Bản riêng của bạn', privateJars);

    if (preselectJarId) {
      els.sessJarId.value = preselectJarId;
    }
    const selectedJar = state.jars.find((j) => j.id === els.sessJarId.value);
    const nextNum = state.sessions.length + 1;
    els.sessName.value = `${selectedJar ? selectedJar.midletName : 'Acc'} #${nextNum}`;
    populateProxySelect(els.sessProxyId, '');
    els.sessOptPreset.value = 'eco';
    applyModalPreset('eco');
    applyPerfUi();
    els.sessionModal.classList.remove('hidden');
  }

  function renderModalJarGroup(container, items, emptyText) {
    if (!container) return;
    container.innerHTML = '';
    if (items.length === 0) {
      container.innerHTML = `<div class="muted small">${escapeHtml(emptyText)}</div>`;
      return;
    }
    for (const j of items) {
      const canDel = state.user && (state.user.role === 'admin' || (j.ownerId && j.ownerId === state.user.id));
      const card = document.createElement('div');
      card.className = 'active-row';
      card.innerHTML = `
        <div class="active-row-info">
          <span class="active-row-name">${escapeHtml(j.midletName)} <span class="muted small">v${escapeHtml(j.midletVersion)}</span></span>
          <span class="active-row-sub">${escapeHtml(j.originalName)} · ${formatBytes(j.size)}</span>
        </div>
        <div class="admin-user-actions">
          <button type="button" class="btn btn-xs btn-primary" data-modal-jar-use="${j.id}">+ Treo ngay</button>
          ${canDel ? `<button type="button" class="btn btn-xs btn-secondary" data-modal-jar-rename="${j.id}">✏️ Đổi tên</button>` : ''}
          ${canDel ? `<button type="button" class="btn btn-xs btn-danger-soft" data-modal-jar-del="${j.id}">🗑 Xóa</button>` : ''}
        </div>
      `;
      card.querySelector('[data-modal-jar-use]').addEventListener('click', () => {
        els.jarModal.classList.add('hidden');
        openSessionModal(j.id);
      });
      const renameBtn = card.querySelector('[data-modal-jar-rename]');
      if (renameBtn) {
        renameBtn.addEventListener('click', () => renameJar(j));
      }
      const delBtn = card.querySelector('[data-modal-jar-del]');
      if (delBtn) {
        delBtn.addEventListener('click', () => deleteJar(j.id));
      }
      container.appendChild(card);
    }
  }

  function renderSharedModalJars() {
    const sharedJars = state.jars.filter((j) => j.shared || !j.ownerId);
    const privateJars = state.jars.filter((j) => !j.shared && j.ownerId);
    renderModalJarGroup(
      els.modalSharedJarList,
      sharedJars,
      'Chưa có bản .JAR dùng chung nào từ Admin.'
    );
    renderModalJarGroup(
      els.modalPrivateJarList,
      privateJars,
      'Chưa có file .JAR riêng nào đã tải lên.'
    );
  }

  function openJarModal() {
    els.jarModalError.classList.add('hidden');
    if (els.chkUploadJarShared) {
      els.chkUploadJarShared.checked = Boolean(state.user && state.user.role === 'admin');
    }
    if (els.jarCustomName) {
      els.jarCustomName.value = '';
    }
    renderSharedModalJars();
    els.jarModal.classList.remove('hidden');
  }

  function openProxyModal(showGuide = false) {
    els.proxyModalError.classList.add('hidden');
    const shouldShow = showGuide === true;
    els.proxyGuideBox.classList.toggle('hidden', !shouldShow);
    els.btnToggleProxyGuide.classList.toggle('active', shouldShow);
    renderProxyList();
    els.proxyModal.classList.remove('hidden');
  }

  function renderProxyList() {
    els.proxyList.innerHTML = '';
    if (state.proxies.length === 0) {
      els.proxyList.innerHTML = '<div class="muted small">Kho proxy đang trống. Hãy dán danh sách proxy ở trên rồi bấm "+ Thêm Proxy".</div>';
      return;
    }

    for (const p of state.proxies) {
      const card = document.createElement('div');
      card.className = 'proxy-item';
      const protoClass = p.type === 'http' ? 'proto-http' : (p.type === 'socks4' ? 'proto-socks4' : '');
      const usageWarn = p.usedByCount > 2 ? 'warn' : '';
      let checkHtml = '<span class="muted">Chưa kiểm tra</span>';
      if (p.lastCheck) {
        const c = p.lastCheck;
        const ipTxt = c.exitIp ? `IP: <strong>${escapeHtml(c.exitIp)}</strong> (${c.latencyMs}ms)` : 'Không lấy được IP';
        const portTxt = c.gamePortOk
          ? `<span style="color:#4ade80">✅ Cổng 19128 OK (${c.gamePortMs}ms)</span>`
          : `<span style="color:#f87171">❌ Chặn/Lỗi cổng 19128${c.error ? `: ${escapeHtml(c.error)}` : ''}</span>`;
        checkHtml = `${ipTxt} · ${portTxt}`;
      }

      card.innerHTML = `
        <div class="proxy-item-main">
          <div class="proxy-item-top">
            <span class="proto-badge ${protoClass}">${escapeHtml(p.type)}</span>
            <strong>${escapeHtml(p.host)}:${p.port}</strong>
            ${p.hasAuth ? `<span class="muted small" title="Username">🔒 ${escapeHtml(p.username)}</span>` : ''}
            ${p.label ? `<span class="muted small">#${escapeHtml(p.label)}</span>` : ''}
            <span class="usage-badge ${usageWarn}">${p.usedByCount}/2 acc${p.activeByCount ? ` (${p.activeByCount} đang treo)` : ''}</span>
          </div>
          <div class="proxy-item-sub">${checkHtml}</div>
        </div>
        <div class="proxy-item-actions">
          <button class="btn btn-sm btn-secondary" data-px-check="${p.id}">🔍 Test</button>
          <button class="btn btn-sm btn-ghost danger-text" data-px-del="${p.id}" title="Xóa proxy">🗑</button>
        </div>
      `;

      const btnCheck = card.querySelector('[data-px-check]');
      btnCheck.addEventListener('click', async () => {
        btnCheck.disabled = true;
        btnCheck.textContent = '⏳...';
        try {
          await api(`/api/proxies/${p.id}/check`, { method: 'POST', body: '{}' });
          await loadAllData();
          renderProxyList();
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          btnCheck.disabled = false;
          btnCheck.textContent = '🔍 Test';
        }
      });

      card.querySelector('[data-px-del]').addEventListener('click', async () => {
        if (!confirm(`Xóa proxy ${p.host}:${p.port}? (Các phiên đang dùng proxy này sẽ bị dừng để không lộ IP gốc)`)) return;
        try {
          await api(`/api/proxies/${p.id}`, { method: 'DELETE' });
          toast('Đã xóa proxy');
          await loadAllData();
          renderProxyList();
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      els.proxyList.appendChild(card);
    }
  }

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  els.btnOpenSessionModal.addEventListener('click', () => openSessionModal());
  els.btnNewSessionMini.addEventListener('click', () => openSessionModal());
  els.btnEmptyCreateSession.addEventListener('click', () => openSessionModal());
  els.btnOpenJarModal.addEventListener('click', openJarModal);
  els.btnNewJarMini.addEventListener('click', openJarModal);
  els.btnEmptyUploadJar.addEventListener('click', openJarModal);
  els.btnOpenProxyModal.addEventListener('click', () => openProxyModal(false));
  els.btnOpenProxyGuideFromSession.addEventListener('click', () => openProxyModal(true));

  els.btnToggleProxyGuide.addEventListener('click', () => {
    const isHidden = els.proxyGuideBox.classList.toggle('hidden');
    els.btnToggleProxyGuide.classList.toggle('active', !isHidden);
  });

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) {
      throw new Error('Trình duyệt chặn tự động copy');
    }
  }

  els.proxyGuideBox.querySelectorAll('.guide-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.guideTab;
      els.proxyGuideBox.querySelectorAll('.guide-tab').forEach((t) => {
        t.classList.toggle('active', t === tab);
      });
      els.proxyGuideBox.querySelectorAll('.guide-pane').forEach((pane) => {
        pane.classList.toggle('hidden', pane.dataset.guidePane !== target);
      });
    });
  });

  els.proxyGuideBox.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await copyToClipboard(btn.dataset.copy);
        toast('Đã sao chép vào clipboard', 'success');
      } catch (err) {
        toast(err.message || 'Không sao chép được', 'error');
      }
    });
  });

  els.proxyGuideBox.querySelectorAll('[data-fill-proxy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = btn.dataset.fillProxy;
      const cur = els.proxyBulkInput.value.trim();
      els.proxyBulkInput.value = cur ? `${cur}\n${tpl}` : tpl;
      els.proxyBulkInput.focus();
      els.proxyBulkInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Đã điền mẫu — hãy thay user:pass và IP của bạn', 'info');
    });
  });

  els.addProxyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.proxyModalError.classList.add('hidden');
    const text = els.proxyBulkInput.value.trim();
    if (!text) return;
    try {
      const res = await api('/api/proxies', {
        method: 'POST',
        body: JSON.stringify({
          text,
          defaultType: els.proxyDefaultType.value,
        }),
      });
      els.proxyBulkInput.value = '';
      await loadAllData();
      renderProxyList();
      const warn = res.errors && res.errors.length ? ` (${res.errors.length} dòng lỗi)` : '';
      toast(`Đã thêm ${res.added.length}, cập nhật ${res.updated.length} proxy${warn}`, 'success');
      if (res.errors && res.errors.length) {
        els.proxyModalError.textContent = res.errors.join(' | ');
        els.proxyModalError.classList.remove('hidden');
      }
    } catch (err) {
      els.proxyModalError.textContent = err.message;
      els.proxyModalError.classList.remove('hidden');
    }
  });

  els.btnCheckAllProxies.addEventListener('click', async () => {
    els.proxyModalError.classList.add('hidden');
    els.btnCheckAllProxies.disabled = true;
    els.btnCheckAllProxies.textContent = '⏳ Đang kiểm tra...';
    try {
      const pendingText = els.proxyBulkInput.value.trim();
      if (pendingText) {
        const res = await api('/api/proxies', {
          method: 'POST',
          body: JSON.stringify({
            text: pendingText,
            defaultType: els.proxyDefaultType.value,
          }),
        });
        els.proxyBulkInput.value = '';
        await loadAllData();
        renderProxyList();
        if (res.errors && res.errors.length) {
          els.proxyModalError.textContent = res.errors.join(' | ');
          els.proxyModalError.classList.remove('hidden');
        }
      }
      if (state.proxies.length === 0) {
        toast('Kho proxy đang trống — hãy dán proxy vào ô rồi bấm "+ Thêm Proxy" trước!', 'error');
        return;
      }
      await api('/api/proxies/check-all', { method: 'POST', body: '{}' });
      await loadAllData();
      renderProxyList();
      const okPort = state.proxies.filter((p) => p.lastCheck && p.lastCheck.gamePortOk).length;
      toast(
        `Đã kiểm tra ${state.proxies.length} proxy (${okPort} vào được cổng 19128)`,
        okPort > 0 ? 'success' : 'error'
      );
    } catch (err) {
      els.proxyModalError.textContent = err.message;
      els.proxyModalError.classList.remove('hidden');
      toast(err.message, 'error');
    } finally {
      els.btnCheckAllProxies.disabled = false;
      els.btnCheckAllProxies.textContent = '🔍 Kiểm tra tất cả';
    }
  });

  els.sessOptPreset.addEventListener('change', () => {
    applyModalPreset(els.sessOptPreset.value);
  });

  els.sessResPreset.addEventListener('change', () => {
    const val = els.sessResPreset.value;
    if (val === 'custom') {
      els.customResRow.classList.remove('hidden');
    } else {
      els.customResRow.classList.add('hidden');
      const [w, h] = val.split('x').map(Number);
      els.sessWidth.value = w;
      els.sessHeight.value = h;
    }
  });

  els.createSessionForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.sessionModalError.classList.add('hidden');
    if (state.requireProxy && !els.sessProxyId.value) {
      els.sessionModalError.textContent = 'Bắt buộc chọn 1 Proxy riêng trước khi tạo phiên (IP gốc máy chủ đã tắt).';
      els.sessionModalError.classList.remove('hidden');
      return;
    }
    try {
      const created = await api('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          name: els.sessName.value,
          jarId: els.sessJarId.value,
          proxyId: els.sessProxyId.value || null,
          width: Number(els.sessWidth.value),
          height: Number(els.sessHeight.value),
          maxMemMb: Number(els.sessMaxMem.value),
          activeFps: Number(els.sessActiveFps.value),
          idleFps: Number(els.sessIdleFps.value),
          autoRestart: els.sessAutoRestart.checked,
        }),
      });
      els.sessionModal.classList.add('hidden');
      const id = created.session.id;
      if (els.sessStartImmediately.checked) {
        await api(`/api/sessions/${id}/start`, { method: 'POST' });
      }
      state.selectedSessionId = id;
      localStorage.setItem('j2me_selected_session', id);
      await loadAllData();
      setView('focus');
      toast('Đã tạo phiên treo thành công', 'success');
    } catch (err) {
      els.sessionModalError.textContent = err.message;
      els.sessionModalError.classList.remove('hidden');
    }
  });

  // Upload & Import JAR
  async function uploadJarFile(file) {
    if (!file) return;
    els.jarModalError.classList.add('hidden');
    const fd = new FormData();
    if (state.user && state.user.role === 'admin' && els.chkUploadJarShared) {
      fd.append('shared', els.chkUploadJarShared.checked ? 'true' : 'false');
    }
    const customName = els.jarCustomName ? els.jarCustomName.value.trim() : '';
    if (customName) {
      fd.append('customName', customName);
    }
    fd.append('jar', file);
    try {
      const data = await api('/api/jars/upload', { method: 'POST', body: fd });
      if (els.jarCustomName) {
        els.jarCustomName.value = '';
      }
      els.jarModal.classList.add('hidden');
      toast(`Đã thêm ${data.jar.midletName} (${data.jar.originalName})`, 'success');
      await loadAllData();
    } catch (err) {
      els.jarModalError.textContent = err.message;
      els.jarModalError.classList.remove('hidden');
      toast(err.message, 'error');
    }
  }

  function wireDropZone(zone) {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) uploadJarFile(file);
    });
  }
  wireDropZone(els.sidebarDropZone);
  wireDropZone(els.modalDropZone);

  els.btnPickJarFile.addEventListener('click', () => els.jarFileInput.click());
  els.jarFileInput.addEventListener('change', () => {
    if (els.jarFileInput.files[0]) {
      uploadJarFile(els.jarFileInput.files[0]);
      els.jarFileInput.value = '';
    }
  });

  els.importLocalJarForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.jarModalError.classList.add('hidden');
    try {
      const data = await api('/api/jars/import', {
        method: 'POST',
        body: JSON.stringify({ filePath: els.localJarPath.value }),
      });
      els.jarModal.classList.add('hidden');
      els.localJarPath.value = '';
      toast(`Đã import ${data.jar.midletName}`, 'success');
      await loadAllData();
    } catch (err) {
      els.jarModalError.textContent = err.message;
      els.jarModalError.classList.remove('hidden');
    }
  });

  async function renameJar(jar) {
    if (!jar) return;
    const nextName = prompt('Nhập tên hiển thị mới cho file .JAR:', jar.midletName || '');
    if (nextName === null) return;
    try {
      const data = await api(`/api/jars/${jar.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: nextName }),
      });
      toast(`Đã đổi tên file .JAR thành "${data.jar.midletName}"`, 'success');
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function deleteJar(id) {
    if (!confirm('Xóa file .JAR này khỏi kho? (Các phiên đã tạo dùng file này sẽ không chạy được nữa)')) return;
    try {
      await api(`/api/jars/${id}`, { method: 'DELETE' });
      toast('Đã xóa file .JAR');
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // Auth & Register & Password & Admin Panel
  els.authTabLogin.addEventListener('click', () => switchAuthTab('login'));
  els.authTabRegister.addEventListener('click', () => switchAuthTab('register'));

  els.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.classList.add('hidden');
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: els.authUsername.value.trim(),
          password: els.authPassword.value,
        }),
      });
      els.authOverlay.classList.add('hidden');
      els.authPassword.value = '';
      state.selectedSessionId = null;
      setClientIp(res.clientIp);
      applyUserUi(res.user);
      await loadAllData();
      startPolling();
    } catch (err) {
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    }
  });

  els.registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.regError.classList.add('hidden');
    const pwErr = validatePasswordClient(els.regPassword.value, 'Mật khẩu');
    if (pwErr) {
      els.regError.textContent = pwErr;
      els.regError.classList.remove('hidden');
      return;
    }
    if (els.regPassword.value !== els.regPasswordConfirm.value) {
      els.regError.textContent = 'Mật khẩu nhập lại không khớp';
      els.regError.classList.remove('hidden');
      return;
    }
    try {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: els.regUsername.value.trim(),
          password: els.regPassword.value,
        }),
      });
      els.authOverlay.classList.add('hidden');
      els.regPassword.value = '';
      els.regPasswordConfirm.value = '';
      state.selectedSessionId = null;
      setClientIp(res.clientIp);
      applyUserUi(res.user);
      await loadAllData();
      startPolling();
      toast('Đăng ký & đăng nhập thành công', 'success');
    } catch (err) {
      els.regError.textContent = err.message;
      els.regError.classList.remove('hidden');
    }
  });

  if (els.userPill) {
    els.userPill.addEventListener('click', async () => {
      if (!state.clientIp) return;
      try {
        await copyToClipboard(state.clientIp);
        toast(`Đã sao chép IP của bạn: ${state.clientIp}`, 'success');
      } catch (err) {
        toast(err.message || 'Không sao chép được', 'error');
      }
    });
  }

  els.btnLogout.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (_) {}
    stopPolling();
    disconnectWebSocket();
    location.reload();
  });

  els.btnChangePassword.addEventListener('click', () => {
    els.passwordModalError.classList.add('hidden');
    els.oldPass.value = '';
    els.newPass.value = '';
    els.confirmNewPass.value = '';
    if (els.renameError) els.renameError.classList.add('hidden');
    if (els.renameNewUsername) {
      els.renameNewUsername.value = state.hideAdminName ? '' : (state.user ? state.user.username : '');
    }
    if (els.renameCurPass) els.renameCurPass.value = '';
    els.passwordModal.classList.remove('hidden');
  });

  if (els.btnOpenContactModal) {
    els.btnOpenContactModal.addEventListener('click', () => {
      renderContactUi(state.contact);
      els.contactModal.classList.remove('hidden');
    });
  }

  if (els.adminRenameForm) {
    els.adminRenameForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.renameError.classList.add('hidden');
      try {
        const res = await api('/api/auth/change-username', {
          method: 'POST',
          body: JSON.stringify({
            newUsername: els.renameNewUsername.value.trim(),
            password: els.renameCurPass.value,
          }),
        });
        els.passwordModal.classList.add('hidden');
        applyUserUi(res.user);
        toast(`Đã đổi username Admin thành "${res.user.username}"`, 'success');
      } catch (err) {
        els.renameError.textContent = err.message;
        els.renameError.classList.remove('hidden');
      }
    });
  }

  els.changePasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.passwordModalError.classList.add('hidden');
    const pwErr = validatePasswordClient(els.newPass.value, 'Mật khẩu mới');
    if (pwErr) {
      els.passwordModalError.textContent = pwErr;
      els.passwordModalError.classList.remove('hidden');
      return;
    }
    if (els.newPass.value !== els.confirmNewPass.value) {
      els.passwordModalError.textContent = 'Mật khẩu mới nhập lại không khớp';
      els.passwordModalError.classList.remove('hidden');
      return;
    }
    try {
      const res = await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          oldPassword: els.oldPass.value,
          newPassword: els.newPass.value,
        }),
      });
      els.passwordModal.classList.add('hidden');
      applyUserUi(res.user);
      toast('Đã đổi mật khẩu thành công', 'success');
    } catch (err) {
      els.passwordModalError.textContent = err.message;
      els.passwordModalError.classList.remove('hidden');
    }
  });

  async function loadAdminOverview() {
    const data = await api('/api/admin/overview');
    const sys = data.system;
    const ram = sys.ramStatus || {};
    const limitTxt = ram.maxTotalSessionRamMb > 0 ? `${ram.maxTotalSessionRamMb} MB` : 'KGH';
    const usedRam = ram.usedSessionRamMb ?? sys.totalSessionRssMb ?? 0;
    const fullBadge = ram.isFull ? ' · ⚠️ ĐÃ ĐẦY RAM' : '';

    if (els.adminKpiRam) {
      els.adminKpiRam.textContent = `${usedRam} / ${limitTxt}${ram.usedPct ? ` (${ram.usedPct}%)` : ''}`;
    }
    if (els.adminKpiTabs) {
      els.adminKpiTabs.textContent = `${sys.totalRunning} đang chạy / ${sys.totalSessions} tab`;
    }
    if (els.adminKpiUsers) {
      els.adminKpiUsers.textContent = `${(data.users || []).length} TK · ${sys.totalProxies} proxy`;
    }
    if (els.adminTabUserCount) {
      els.adminTabUserCount.textContent = String((data.users || []).length);
    }
    if (els.adminTabIpCount) {
      els.adminTabIpCount.textContent = String((data.trackedIps || []).length);
    }

    els.adminStatsBar.textContent =
      `Máy chủ: Trống ${sys.freeMb}/${sys.totalMb} MB · Node RSS ${sys.nodeRssMb} MB${fullBadge}`;
    els.chkAdminAllowRegister.checked = Boolean(data.settings.allowPublicRegister);
    els.inpAdminDefaultMaxSessions.value = data.settings.defaultMaxSessions || 4;
    if (els.inpAdminMaxAccountsPerIp) {
      els.inpAdminMaxAccountsPerIp.value = data.settings.maxAccountsPerIp !== undefined ? data.settings.maxAccountsPerIp : 2;
    }
    if (els.inpAdminMaxSessionRamMb) {
      els.inpAdminMaxSessionRamMb.value = data.settings.maxTotalSessionRamMb !== undefined ? data.settings.maxTotalSessionRamMb : 2048;
    }

    const ann = data.settings.announcement || { enabled: false, title: '', message: '', level: 'info' };
    if (els.chkAnnouncementEnabled) els.chkAnnouncementEnabled.checked = Boolean(ann.enabled);
    if (els.selAnnouncementLevel) els.selAnnouncementLevel.value = ann.level || 'info';
    if (els.inpAnnouncementTitle) els.inpAnnouncementTitle.value = ann.title || '';
    if (els.txtAnnouncementMessage) els.txtAnnouncementMessage.value = ann.message || '';
    renderAnnouncementUi(ann);

    const c = data.settings.contact || {};
    if (els.inpContactFb) els.inpContactFb.value = c.facebook || '';
    if (els.inpContactZalo) els.inpContactZalo.value = c.zalo || '';
    if (els.inpContactTele) els.inpContactTele.value = c.telegram || '';
    if (els.inpContactNote) els.inpContactNote.value = c.note || '';
    renderContactUi(c);

    const blocked = (data.security && Array.isArray(data.security.blockedIps)) ? data.security.blockedIps : [];
    if (els.adminSecurityText && els.btnAdminUnblockAll) {
      if (blocked.length === 0) {
        els.adminSecurityText.textContent = '🛡 Bảo mật: Đang bật chống dò quét & chống DoS (0 IP bị khóa).';
        els.btnAdminUnblockAll.classList.add('hidden');
      } else {
        const preview = blocked.slice(0, 3).map((b) => `${b.key} (${b.retryAfterSec}s)`).join(', ');
        els.adminSecurityText.textContent = `🛡 Đang khóa ${blocked.length} IP/mục do spam hoặc dò sai MK: ${preview}`;
        els.btnAdminUnblockAll.classList.remove('hidden');
      }
    }
    state.adminUsernames = new Set(
      (data.users || []).filter((u) => u.role === 'admin').map((u) => u.username)
    );
    syncHideAdminNameUi();
    renderAdminVisits(data.visits || null);
    state.adminUsersCache = data.users || [];
    renderAdminUsers(state.adminUsersCache);
    renderAdminIps(data.trackedIps || [], data.settings.maxAccountsPerIp !== undefined ? data.settings.maxAccountsPerIp : 2);
  }

  function renderAdminVisits(visits) {
    const v = visits || { totalViews: 0, todayViews: 0, todayUnique: 0, totalUnique: 0, onlineNow: 0, daily: [] };
    if (els.visitOnlineNow) els.visitOnlineNow.textContent = String(v.onlineNow || 0);
    if (els.visitTodayViews) els.visitTodayViews.textContent = `${v.todayViews || 0} (${v.todayUnique || 0} IP)`;
    if (els.visitTotalViews) els.visitTotalViews.textContent = String(v.totalViews || 0);
    if (els.visitTotalUnique) els.visitTotalUnique.textContent = String(v.totalUnique || 0);
    if (els.adminKpiOnline) {
      els.adminKpiOnline.textContent = `${v.onlineNow || 0} online · ${v.todayViews || 0} hôm nay`;
    }
    renderVisitWidget({
      onlineNow: v.onlineNow || 0,
      todayViews: v.todayViews || 0,
      totalViews: v.totalViews || 0,
    });
    if (els.adminVisitDailyList) {
      els.adminVisitDailyList.innerHTML = '';
      const list = Array.isArray(v.daily) ? v.daily : [];
      if (list.length === 0) {
        els.adminVisitDailyList.innerHTML = '<span class="muted small">Chưa có dữ liệu theo ngày.</span>';
      } else {
        for (const d of list) {
          const chip = document.createElement('span');
          chip.className = 'visit-day-chip';
          chip.textContent = `${String(d.date || '').slice(5)}: ${d.views} lượt (${d.unique} IP)`;
          els.adminVisitDailyList.appendChild(chip);
        }
      }
    }
  }

  function getFilteredAdminUsers(users) {
    const q = String(state.adminUserSearch || '').trim().toLowerCase();
    const filter = state.adminUserFilter || 'all';
    return (users || []).filter((u) => {
      if (filter === 'running' && !(u.runningCount > 0)) return false;
      if (filter === 'disabled' && !u.disabled) return false;
      if (q) {
        const hay = [u.username, u.registeredIp, u.lastLoginIp].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderAdminUsers(users) {
    const source = Array.isArray(users) ? users : state.adminUsersCache;
    const filtered = getFilteredAdminUsers(source);
    if (els.adminUserFilterInfo) {
      els.adminUserFilterInfo.textContent = `Hiển thị ${filtered.length} / ${source.length} tài khoản`;
    }
    els.adminUserList.innerHTML = '';
    if (source.length === 0) {
      els.adminUserList.innerHTML = '<div class="muted small">Chưa có tài khoản nào.</div>';
      return;
    }
    if (filtered.length === 0) {
      els.adminUserList.innerHTML = '<div class="muted small">Không có tài khoản nào khớp bộ lọc / từ khóa tìm kiếm.</div>';
      return;
    }
    for (const u of filtered) {
      const row = document.createElement('div');
      row.className = `admin-user-card ${u.disabled ? 'disabled' : (u.runningCount > 0 ? 'is-running' : '')}`;
      const isMainAdmin = u.id === 'usr_admin';
      const isSelf = state.user && state.user.id === u.id;
      const displayName = (state.hideAdminName && u.role === 'admin') ? '••••••' : u.username;
      const roleBadge = u.role === 'admin' ? '<span class="proto-badge">ADMIN</span>' : '<span class="proto-badge proto-http">KHÁCH</span>';
      const statusTxt = u.disabled ? '<span class="badge badge-stopped">🚫 Đã chặn</span>' : '';
      const perfBadge = u.role === 'admin' || u.allowCustomPerf
        ? '<span class="usage-badge" style="color:#86efac;border-color:rgba(34,197,94,0.35)">🎛 Tự chỉnh FPS/RAM</span>'
        : '<span class="usage-badge">⚡ Khóa 24/4 · 128MB</span>';
      const lastLogin = u.lastLoginAt ? formatClock(u.lastLoginAt) : 'Chưa từng';
      const isExpanded = state.expandedAdminUsers.has(u.id);
      const isProxyExpanded = state.expandedAdminProxyUsers.has(u.id);
      const userTabs = Array.isArray(u.sessions) ? u.sessions : [];
      const userProxies = Array.isArray(u.proxies) ? u.proxies : [];
      const regIpTxt = u.registeredIp ? `<span>IP ĐK: <code>${escapeHtml(u.registeredIp)}</code></span>` : '';
      const lastIpTxt = u.lastLoginIp && u.lastLoginIp !== u.registeredIp
        ? `<span>IP gần nhất: <code>${escapeHtml(u.lastLoginIp)}</code></span>`
        : '';

      row.innerHTML = `
        <div class="admin-user-head">
          <div class="admin-user-ident">
            ${roleBadge}
            <strong style="font-size:14px">${escapeHtml(displayName)}</strong>
            ${statusTxt}
          </div>
          <div class="admin-user-metrics">
            <span class="usage-badge">${u.runningCount}/${u.sessionCount} tab (max ${u.maxSessions})</span>
            <span class="usage-badge">💾 ${u.totalRssMb} MB</span>
            <span class="usage-badge">🌐 ${u.proxyCount} proxy</span>
            ${perfBadge}
          </div>
        </div>
        <div class="admin-user-meta">
          <span>🕒 Đăng nhập: ${escapeHtml(lastLogin)}</span>
          ${regIpTxt}
          ${lastIpTxt}
        </div>
        <div class="admin-user-footer">
          <div class="admin-action-group">
            <input type="number" min="1" max="200" value="${u.maxSessions}" data-usr-max="${u.id}" style="width:58px;padding:4px 6px;font-size:12px" title="Giới hạn tab/acc" />
            <button type="button" class="btn btn-xs btn-secondary" data-usr-save="${u.id}">Lưu max</button>
            <button type="button" class="btn btn-xs ${isExpanded ? 'btn-primary' : 'btn-secondary'}" data-usr-tabs="${u.id}">📺 Tab (${u.sessionCount})</button>
            <button type="button" class="btn btn-xs ${isProxyExpanded ? 'btn-primary' : 'btn-secondary'}" data-usr-proxies="${u.id}">🌐 Proxy (${u.proxyCount})</button>
            ${u.runningCount > 0 ? `<button type="button" class="btn btn-xs btn-danger" data-usr-stopall="${u.id}">■ Dừng hết</button>` : ''}
          </div>
          <div class="admin-action-group">
            ${u.role !== 'admin'
              ? `<button type="button" class="btn btn-xs ${u.allowCustomPerf ? 'btn-secondary' : 'btn-primary'}" data-usr-perf="${u.id}">${u.allowCustomPerf ? 'Khóa FPS/RAM' : 'Mở FPS/RAM'}</button>`
              : ''}
            <button type="button" class="btn btn-xs btn-secondary" data-usr-pass="${u.id}">🔑 Đổi MK</button>
            ${!isMainAdmin && !isSelf
              ? `<button type="button" class="btn btn-xs ${u.disabled ? 'btn-success' : 'btn-danger'}" data-usr-lock="${u.id}">${u.disabled ? '✅ Mở chặn' : '🚫 Chặn'}</button>
                 <button type="button" class="btn btn-xs btn-ghost danger-text" data-usr-del="${u.id}" title="Xóa tài khoản và toàn bộ tab/proxy">🗑 Xóa</button>`
              : ''}
          </div>
        </div>
        <div class="admin-tabs-drawer drawer-tabs ${isExpanded ? '' : 'hidden'}" data-usr-drawer="${u.id}"></div>
        <div class="admin-tabs-drawer drawer-proxies ${isProxyExpanded ? '' : 'hidden'}" data-usr-proxy-drawer="${u.id}"></div>
      `;

      const drawer = row.querySelector(`[data-usr-drawer="${u.id}"]`);
      const renderDrawer = () => {
        drawer.innerHTML = `<div class="drawer-header">📺 Danh sách phiên treo của ${escapeHtml(displayName)} (${userTabs.length})</div>`;
        if (userTabs.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'muted small';
          empty.textContent = 'Khách này chưa tạo tab treo nào.';
          drawer.appendChild(empty);
          return;
        }
        for (const tab of userTabs) {
          const tRow = document.createElement('div');
          tRow.className = 'admin-tab-item';
          const memTxt = tab.rssMb ? `~${tab.rssMb}MB` : `${tab.maxMemMb}MB`;
          const upTxt = tab.status === 'running' ? ` · ${formatUptime(tab.uptimeMs)}` : '';
          tRow.innerHTML = `
            <div class="admin-tab-info">
              <div><span class="${statusBadgeClass(tab.status)}">${statusLabel(tab.status)}</span> <strong>${escapeHtml(tab.name)}</strong> <span class="muted">(${escapeHtml(tab.jarName)})</span></div>
              <div class="muted">${tab.width}×${tab.height} · ${tab.activeFps}/${tab.idleFps} FPS · ${memTxt}${upTxt} · 🌐 ${escapeHtml((tab.proxyLabel || '') + (tab.proxyExitIp ? ` → ${tab.proxyExitIp}` : ''))}</div>
            </div>
            <div class="admin-user-actions">
              ${tab.status !== 'stopped' ? `<button type="button" class="btn btn-xs btn-danger" data-tab-stop="${tab.id}">■ Dừng</button>` : ''}
              <button type="button" class="btn btn-xs btn-ghost danger-text" data-tab-del="${tab.id}">🗑 Xóa</button>
            </div>
          `;
          const stopTabBtn = tRow.querySelector('[data-tab-stop]');
          if (stopTabBtn) {
            stopTabBtn.addEventListener('click', async () => {
              try {
                await api(`/api/sessions/${tab.id}/stop`, { method: 'POST' });
                toast(`Đã dừng tab "${tab.name}"`);
                await loadAdminOverview();
                await loadAllData();
              } catch (err) {
                toast(err.message, 'error');
              }
            });
          }
          tRow.querySelector('[data-tab-del]').addEventListener('click', async () => {
            if (!confirm(`Xóa hẳn tab "${tab.name}" của khách "${u.username}"?`)) return;
            try {
              await api(`/api/sessions/${tab.id}`, { method: 'DELETE' });
              toast(`Đã xóa tab "${tab.name}"`);
              await loadAdminOverview();
              await loadAllData();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
          drawer.appendChild(tRow);
        }
      };
      if (isExpanded) {
        renderDrawer();
      }

      const tabsBtn = row.querySelector('[data-usr-tabs]');
      tabsBtn.addEventListener('click', () => {
        if (state.expandedAdminUsers.has(u.id)) {
          state.expandedAdminUsers.delete(u.id);
          drawer.classList.add('hidden');
          tabsBtn.classList.remove('btn-primary');
          tabsBtn.classList.add('btn-secondary');
        } else {
          state.expandedAdminUsers.add(u.id);
          renderDrawer();
          drawer.classList.remove('hidden');
          tabsBtn.classList.remove('btn-secondary');
          tabsBtn.classList.add('btn-primary');
        }
      });

      const proxyDrawer = row.querySelector(`[data-usr-proxy-drawer="${u.id}"]`);
      const renderProxyDrawer = () => {
        proxyDrawer.innerHTML = `<div class="drawer-header">🌐 Kho Proxy của ${escapeHtml(displayName)} (${userProxies.length})</div>`;

        const addRow = document.createElement('div');
        addRow.className = 'admin-proxy-add-row';
        addRow.innerHTML = `
          <input type="text" data-adm-px-inp="${u.id}" placeholder="Gán proxy cho ${escapeHtml(displayName)} (ip:port:user:pass hoặc socks5://...)" />
          <select data-adm-px-type="${u.id}">
            <option value="socks5" selected>SOCKS5</option>
            <option value="http">HTTP</option>
            <option value="socks4">SOCKS4</option>
          </select>
          <button type="button" class="btn btn-xs btn-primary" data-adm-px-add="${u.id}">+ Gán proxy</button>
          ${userProxies.length > 0 ? `<button type="button" class="btn btn-xs btn-secondary" data-adm-px-chkall="${u.id}">🔍 Test hết</button>` : ''}
          ${userProxies.length > 0 ? `<button type="button" class="btn btn-xs btn-danger" data-adm-px-delall="${u.id}">🗑 Xóa hết proxy</button>` : ''}
        `;

        addRow.querySelector(`[data-adm-px-add="${u.id}"]`).addEventListener('click', async () => {
          const inp = addRow.querySelector(`[data-adm-px-inp="${u.id}"]`);
          const sel = addRow.querySelector(`[data-adm-px-type="${u.id}"]`);
          const text = inp.value.trim();
          if (!text) return;
          try {
            const res = await api(`/api/admin/users/${u.id}/proxies`, {
              method: 'POST',
              body: JSON.stringify({ text, defaultType: sel.value }),
            });
            inp.value = '';
            toast(`Đã thêm ${res.added.length}, cập nhật ${res.updated.length} proxy cho ${u.username}`, 'success');
            await loadAdminOverview();
            await loadAllData();
          } catch (err) {
            toast(err.message, 'error');
          }
        });

        const chkAllBtn = addRow.querySelector(`[data-adm-px-chkall="${u.id}"]`);
        if (chkAllBtn) {
          chkAllBtn.addEventListener('click', async () => {
            chkAllBtn.disabled = true;
            chkAllBtn.textContent = '⏳...';
            try {
              await api(`/api/admin/users/${u.id}/proxies/check-all`, { method: 'POST', body: '{}' });
              toast(`Đã kiểm tra xong proxy của ${u.username}`, 'success');
              await loadAdminOverview();
            } catch (err) {
              toast(err.message, 'error');
            } finally {
              chkAllBtn.disabled = false;
              chkAllBtn.textContent = '🔍 Test hết';
            }
          });
        }

        const delAllBtn = addRow.querySelector(`[data-adm-px-delall="${u.id}"]`);
        if (delAllBtn) {
          delAllBtn.addEventListener('click', async () => {
            if (!confirm(`Xóa toàn bộ ${userProxies.length} proxy của "${u.username}"? (Các tab đang dùng proxy này sẽ dừng ngay)`)) return;
            try {
              await api(`/api/admin/users/${u.id}/proxies`, { method: 'DELETE' });
              toast(`Đã xóa toàn bộ proxy của ${u.username}`);
              await loadAdminOverview();
              await loadAllData();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        }

        proxyDrawer.appendChild(addRow);

        if (userProxies.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'muted small';
          empty.textContent = 'Khách này chưa thêm proxy nào.';
          proxyDrawer.appendChild(empty);
          return;
        }

        for (const p of userProxies) {
          const pRow = document.createElement('div');
          pRow.className = 'admin-tab-item';
          const protoClass = p.type === 'http' ? 'proto-http' : (p.type === 'socks4' ? 'proto-socks4' : '');
          let chkTxt = '<span class="muted">Chưa kiểm tra</span>';
          if (p.lastCheck) {
            const c = p.lastCheck;
            const ipTxt = c.exitIp ? `Exit: <strong>${escapeHtml(c.exitIp)}</strong> (${c.latencyMs}ms)` : 'Không lấy được IP';
            const portTxt = c.gamePortOk
              ? `<span style="color:#4ade80">✅ 19128 (${c.gamePortMs}ms)</span>`
              : `<span style="color:#f87171">❌ Lỗi cổng 19128</span>`;
            chkTxt = `${ipTxt} · ${portTxt}`;
          }
          pRow.innerHTML = `
            <div class="admin-tab-info">
              <div>
                <span class="proto-badge ${protoClass}">${escapeHtml(p.type)}</span>
                <strong>${escapeHtml(p.host)}:${p.port}</strong>
                ${p.hasAuth ? `<span class="muted">🔒 ${escapeHtml(p.username)}</span>` : ''}
                ${p.label ? `<span class="muted">#${escapeHtml(p.label)}</span>` : ''}
                <span class="usage-badge">${p.usedByCount}/2 acc${p.activeByCount ? ` (${p.activeByCount} chạy)` : ''}</span>
              </div>
              <div class="muted">${chkTxt}</div>
            </div>
            <div class="admin-user-actions">
              <button type="button" class="btn btn-xs btn-secondary" data-adm-px-chk="${p.id}">🔍 Test</button>
              <button type="button" class="btn btn-xs btn-ghost danger-text" data-adm-px-del="${p.id}">🗑 Xóa</button>
            </div>
          `;

          const btnOneChk = pRow.querySelector('[data-adm-px-chk]');
          btnOneChk.addEventListener('click', async () => {
            btnOneChk.disabled = true;
            btnOneChk.textContent = '⏳...';
            try {
              await api(`/api/admin/proxies/${p.id}/check`, { method: 'POST', body: '{}' });
              await loadAdminOverview();
            } catch (err) {
              toast(err.message, 'error');
            } finally {
              btnOneChk.disabled = false;
              btnOneChk.textContent = '🔍 Test';
            }
          });

          pRow.querySelector('[data-adm-px-del]').addEventListener('click', async () => {
            if (!confirm(`Xóa proxy ${p.host}:${p.port} của "${u.username}"? (Tab đang chạy proxy này sẽ dừng)`)) return;
            try {
              await api(`/api/admin/proxies/${p.id}`, { method: 'DELETE' });
              toast(`Đã xóa proxy của ${u.username}`);
              await loadAdminOverview();
              await loadAllData();
            } catch (err) {
              toast(err.message, 'error');
            }
          });

          proxyDrawer.appendChild(pRow);
        }
      };
      if (isProxyExpanded) {
        renderProxyDrawer();
      }

      const proxiesBtn = row.querySelector('[data-usr-proxies]');
      proxiesBtn.addEventListener('click', () => {
        if (state.expandedAdminProxyUsers.has(u.id)) {
          state.expandedAdminProxyUsers.delete(u.id);
          proxyDrawer.classList.add('hidden');
          proxiesBtn.classList.remove('btn-primary');
          proxiesBtn.classList.add('btn-secondary');
        } else {
          state.expandedAdminProxyUsers.add(u.id);
          renderProxyDrawer();
          proxyDrawer.classList.remove('hidden');
          proxiesBtn.classList.remove('btn-secondary');
          proxiesBtn.classList.add('btn-primary');
        }
      });

      const stopAllUserBtn = row.querySelector('[data-usr-stopall]');
      if (stopAllUserBtn) {
        stopAllUserBtn.addEventListener('click', async () => {
          if (!confirm(`Dừng toàn bộ tab đang treo của "${u.username}"?`)) return;
          try {
            await api(`/api/admin/users/${u.id}/stop-all`, { method: 'POST' });
            toast(`Đã dừng hết tab của ${u.username}`);
            await loadAdminOverview();
            await loadAllData();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      const perfBtn = row.querySelector('[data-usr-perf]');
      if (perfBtn) {
        perfBtn.addEventListener('click', async () => {
          try {
            const nextPerf = !u.allowCustomPerf;
            await api(`/api/admin/users/${u.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ allowCustomPerf: nextPerf }),
            });
            toast(
              nextPerf
                ? `Đã mở quyền chỉnh FPS/RAM cho ${u.username}`
                : `Đã khóa ${u.username} về chế độ tối ưu 24/4 FPS · 128MB`,
              'success'
            );
            await loadAdminOverview();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      row.querySelector('[data-usr-save]').addEventListener('click', async () => {
        const val = Number(row.querySelector('[data-usr-max]').value);
        try {
          await api(`/api/admin/users/${u.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ maxSessions: val }),
          });
          toast(`Đã cập nhật giới hạn acc cho ${u.username}`, 'success');
          await loadAdminOverview();
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      row.querySelector('[data-usr-pass]').addEventListener('click', async () => {
        const nextPass = prompt(`Nhập mật khẩu mới cho "${u.username}" (≥ 6 ký tự, gồm cả chữ và số):`);
        if (nextPass === null) return;
        try {
          await api(`/api/admin/users/${u.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ password: nextPass }),
          });
          toast(`Đã đặt lại mật khẩu cho ${u.username}`, 'success');
          await loadAdminOverview();
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      const lockBtn = row.querySelector('[data-usr-lock]');
      if (lockBtn) {
        lockBtn.addEventListener('click', async () => {
          try {
            await api(`/api/admin/users/${u.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ disabled: !u.disabled }),
            });
            toast(!u.disabled ? `Đã chặn & dừng toàn bộ tab của ${u.username}` : `Đã mở chặn ${u.username}`, 'success');
            await loadAdminOverview();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      const delBtn = row.querySelector('[data-usr-del]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (!confirm(`Xóa hẳn tài khoản "${u.username}" cùng toàn bộ Proxy và ${u.sessionCount} tab treo của khách này?`)) return;
          try {
            await api(`/api/admin/users/${u.id}`, { method: 'DELETE' });
            toast(`Đã xóa tài khoản ${u.username}`);
            await loadAdminOverview();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      els.adminUserList.appendChild(row);
    }
  }

  function renderAdminIps(trackedIps, defaultLimit = 2) {
    if (!els.adminIpList) return;
    els.adminIpList.innerHTML = '';
    if (!trackedIps || trackedIps.length === 0) {
      els.adminIpList.innerHTML = `<div class="muted small">Chưa ghi nhận IP nào. Giới hạn mặc định hiện tại: ${defaultLimit === 0 ? 'Không giới hạn' : `${defaultLimit} TK / IP`}.</div>`;
      return;
    }

    for (const item of trackedIps) {
      const row = document.createElement('div');
      row.className = `admin-ip-row ${item.banned ? 'banned' : ''}`;
      const limitLabel = item.effectiveLimit === 0 ? '∞' : String(item.effectiveLimit);
      const isFull = item.effectiveLimit > 0 && item.registeredCount >= item.effectiveLimit;
      const customBadge = item.customLimit !== null
        ? '<span class="usage-badge" style="color:#86efac;border-color:rgba(34,197,94,0.35)">Mở riêng</span>'
        : '';
      const banBadge = item.banned ? '<span class="badge badge-stopped">🚫 Đã chặn</span>' : '';
      const regUsersTxt = item.registeredUsers && item.registeredUsers.length
        ? item.registeredUsers.map((n) => escapeHtml(n)).join(', ')
        : 'Chưa có';
      const loginUsersTxt = item.lastLoginUsers && item.lastLoginUsers.length
        ? item.lastLoginUsers.map((n) => (
            state.hideAdminName && state.adminUsernames && state.adminUsernames.has(n)
              ? '••••••'
              : escapeHtml(n)
          )).join(', ')
        : '';

      row.innerHTML = `
        <div class="proxy-item-main">
          <div class="proxy-item-top">
            <code>${escapeHtml(item.ip)}</code>
            <span class="usage-badge ${isFull ? 'warn' : ''}">Đã ĐK: ${item.registeredCount}/${limitLabel} TK</span>
            ${customBadge}
            ${banBadge}
          </div>
          <div class="proxy-item-sub">
            <span>TK đã ĐK: ${regUsersTxt}</span>
            ${loginUsersTxt ? `<span>Đăng nhập từ IP này: ${loginUsersTxt}</span>` : ''}
          </div>
        </div>
        <div class="admin-user-actions">
          <input type="number" min="0" max="50" value="${item.effectiveLimit}" data-ip-max="${escapeHtml(item.ip)}" style="width:56px;padding:4px 6px;font-size:12px" title="Số TK tối đa (0 = không giới hạn)" />
          ${item.effectiveLimit > 0 ? `<button type="button" class="btn btn-xs btn-primary" data-ip-plus="${escapeHtml(item.ip)}" title="Tăng thêm 1 lượt đăng ký cho IP này">+1 lượt</button>` : ''}
          <button type="button" class="btn btn-xs btn-secondary" data-ip-save="${escapeHtml(item.ip)}">Lưu</button>
          ${item.customLimit !== null ? `<button type="button" class="btn btn-xs btn-ghost" data-ip-reset="${escapeHtml(item.ip)}">Reset mặc định</button>` : ''}
          <button type="button" class="btn btn-xs ${item.banned ? 'btn-success' : 'btn-danger'}" data-ip-ban="${escapeHtml(item.ip)}">${item.banned ? '✅ Mở IP' : '🚫 Chặn IP'}</button>
        </div>
      `;

      const plusBtn = row.querySelector('[data-ip-plus]');
      if (plusBtn) {
        plusBtn.addEventListener('click', async () => {
          try {
            await api('/api/admin/ips', {
              method: 'PATCH',
              body: JSON.stringify({ ip: item.ip, maxAccounts: item.effectiveLimit + 1 }),
            });
            toast(`Đã mở hạn mức IP ${item.ip} lên ${item.effectiveLimit + 1} tài khoản`, 'success');
            await loadAdminOverview();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      row.querySelector('[data-ip-save]').addEventListener('click', async () => {
        const val = Number(row.querySelector('[data-ip-max]').value);
        try {
          await api('/api/admin/ips', {
            method: 'PATCH',
            body: JSON.stringify({ ip: item.ip, maxAccounts: val }),
          });
          toast(`Đã lưu giới hạn IP ${item.ip}: ${val === 0 ? 'Không giới hạn' : `${val} TK`}`, 'success');
          await loadAdminOverview();
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      const resetBtn = row.querySelector('[data-ip-reset]');
      if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
          try {
            await api('/api/admin/ips', {
              method: 'PATCH',
              body: JSON.stringify({ ip: item.ip, resetCustom: true }),
            });
            toast(`Đã đưa IP ${item.ip} về mặc định (${defaultLimit} TK)`);
            await loadAdminOverview();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      row.querySelector('[data-ip-ban]').addEventListener('click', async () => {
        try {
          await api('/api/admin/ips', {
            method: 'PATCH',
            body: JSON.stringify({ ip: item.ip, banned: !item.banned }),
          });
          toast(!item.banned ? `Đã chặn IP ${item.ip}` : `Đã mở chặn IP ${item.ip}`);
          await loadAdminOverview();
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      els.adminIpList.appendChild(row);
    }
  }

  els.btnOpenAdminModal.addEventListener('click', () => {
    openAdminModal(state.adminActiveTab || 'users');
  });

  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  if (els.inpAdminUserSearch) {
    els.inpAdminUserSearch.addEventListener('input', () => {
      state.adminUserSearch = els.inpAdminUserSearch.value || '';
      renderAdminUsers(state.adminUsersCache);
    });
  }

  document.querySelectorAll('[data-user-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminUserFilter = btn.dataset.userFilter || 'all';
      document.querySelectorAll('[data-user-filter]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderAdminUsers(state.adminUsersCache);
    });
  });

  if (els.floatingVisitWidget) {
    els.floatingVisitWidget.addEventListener('click', () => {
      if (state.user && state.user.role === 'admin') {
        openAdminModal('system');
      }
    });
  }

  if (els.btnAdminSaveAnnouncement) {
    els.btnAdminSaveAnnouncement.addEventListener('click', async () => {
      if (els.adminAnnouncementError) els.adminAnnouncementError.classList.add('hidden');
      const enabled = els.chkAnnouncementEnabled ? els.chkAnnouncementEnabled.checked : true;
      const level = els.selAnnouncementLevel ? els.selAnnouncementLevel.value : 'info';
      const title = els.inpAnnouncementTitle ? els.inpAnnouncementTitle.value.trim() : '';
      const message = els.txtAnnouncementMessage ? els.txtAnnouncementMessage.value.trim() : '';
      if (enabled && !message) {
        if (els.adminAnnouncementError) {
          els.adminAnnouncementError.textContent = 'Vui lòng nhập nội dung thông báo trước khi bật hiển thị.';
          els.adminAnnouncementError.classList.remove('hidden');
        }
        return;
      }
      try {
        const res = await api('/api/admin/settings', {
          method: 'PATCH',
          body: JSON.stringify({
            announcement: { enabled, level, title, message },
          }),
        });
        state.dismissedAnnouncementAt = '';
        localStorage.removeItem('j2me_dismissed_announcement');
        renderAnnouncementUi(res.settings.announcement || null);
        toast(enabled ? 'Đã đăng thông báo ra trang chủ' : 'Đã lưu thông báo (đang tắt)', 'success');
      } catch (err) {
        if (els.adminAnnouncementError) {
          els.adminAnnouncementError.textContent = err.message;
          els.adminAnnouncementError.classList.remove('hidden');
        }
      }
    });
  }

  if (els.btnAdminClearAnnouncement) {
    els.btnAdminClearAnnouncement.addEventListener('click', async () => {
      if (els.adminAnnouncementError) els.adminAnnouncementError.classList.add('hidden');
      try {
        const res = await api('/api/admin/settings', {
          method: 'PATCH',
          body: JSON.stringify({
            announcement: { enabled: false, level: 'info', title: '', message: '' },
          }),
        });
        if (els.chkAnnouncementEnabled) els.chkAnnouncementEnabled.checked = false;
        if (els.inpAnnouncementTitle) els.inpAnnouncementTitle.value = '';
        if (els.txtAnnouncementMessage) els.txtAnnouncementMessage.value = '';
        if (els.selAnnouncementLevel) els.selAnnouncementLevel.value = 'info';
        renderAnnouncementUi(res.settings.announcement || null);
        toast('Đã tắt & xóa thông báo trang chủ', 'success');
      } catch (err) {
        if (els.adminAnnouncementError) {
          els.adminAnnouncementError.textContent = err.message;
          els.adminAnnouncementError.classList.remove('hidden');
        }
      }
    });
  }

  async function saveAdminSettings() {
    try {
      const res = await api('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          allowPublicRegister: els.chkAdminAllowRegister.checked,
          defaultMaxSessions: Number(els.inpAdminDefaultMaxSessions.value),
          maxAccountsPerIp: els.inpAdminMaxAccountsPerIp ? Number(els.inpAdminMaxAccountsPerIp.value) : 2,
          maxTotalSessionRamMb: els.inpAdminMaxSessionRamMb ? Number(els.inpAdminMaxSessionRamMb.value) : 2048,
        }),
      });
      state.allowPublicRegister = res.settings.allowPublicRegister;
      toast('Đã lưu cài đặt hệ thống & ngưỡng RAM', 'success');
      await loadAdminOverview();
      await loadAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  els.chkAdminAllowRegister.addEventListener('change', saveAdminSettings);
  els.btnAdminSaveSettings.addEventListener('click', saveAdminSettings);
  if (els.btnToggleHideAdminName) {
    els.btnToggleHideAdminName.addEventListener('click', () => setHideAdminName(!state.hideAdminName, true));
  }
  if (els.chkHideAdminName) {
    els.chkHideAdminName.addEventListener('change', () => setHideAdminName(els.chkHideAdminName.checked, true));
  }
  if (els.btnAdminResetVisits) {
    els.btnAdminResetVisits.addEventListener('click', async () => {
      if (!confirm('Đặt lại toàn bộ thống kê lượt truy cập về 0?')) return;
      try {
        const res = await api('/api/admin/visits/reset', { method: 'POST' });
        renderAdminVisits(res.visits);
        toast('Đã đặt lại thống kê lượt truy cập về 0', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  if (els.adminAddIpPolicyForm) {
    els.adminAddIpPolicyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.adminIpError.classList.add('hidden');
      try {
        const ip = els.inpAdminIpAddr.value.trim();
        const maxAccounts = Number(els.inpAdminIpMax.value);
        await api('/api/admin/ips', {
          method: 'PATCH',
          body: JSON.stringify({ ip, maxAccounts }),
        });
        els.inpAdminIpAddr.value = '';
        toast(`Đã cấp hạn mức cho IP ${ip}: ${maxAccounts === 0 ? 'Không giới hạn' : `${maxAccounts} TK`}`, 'success');
        await loadAdminOverview();
      } catch (err) {
        els.adminIpError.textContent = err.message;
        els.adminIpError.classList.remove('hidden');
      }
    });
  }

  if (els.btnAdminUnblockAll) {
    els.btnAdminUnblockAll.addEventListener('click', async () => {
      try {
        await api('/api/admin/security/unblock', {
          method: 'POST',
          body: JSON.stringify({ all: true }),
        });
        toast('Đã mở khóa toàn bộ IP bị tạm chặn', 'success');
        await loadAdminOverview();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  if (els.btnAdminSaveContact) {
    els.btnAdminSaveContact.addEventListener('click', async () => {
      els.adminContactError.classList.add('hidden');
      try {
        const res = await api('/api/admin/settings', {
          method: 'PATCH',
          body: JSON.stringify({
            contact: {
              facebook: els.inpContactFb ? els.inpContactFb.value.trim() : '',
              zalo: els.inpContactZalo ? els.inpContactZalo.value.trim() : '',
              telegram: els.inpContactTele ? els.inpContactTele.value.trim() : '',
              note: els.inpContactNote ? els.inpContactNote.value.trim() : '',
            },
          }),
        });
        renderContactUi(res.settings.contact || {});
        toast('Đã lưu thông tin liên hệ (FB / Zalo)', 'success');
      } catch (err) {
        els.adminContactError.textContent = err.message;
        els.adminContactError.classList.remove('hidden');
      }
    });
  }

  els.adminCreateUserForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.adminModalError.classList.add('hidden');
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: els.newClientUsername.value.trim(),
          password: els.newClientPassword.value,
          maxSessions: Number(els.newClientMaxSessions.value),
        }),
      });
      els.newClientUsername.value = '';
      els.newClientPassword.value = '';
      toast('Đã tạo tài khoản khách mới', 'success');
      await loadAdminOverview();
    } catch (err) {
      els.adminModalError.textContent = err.message;
      els.adminModalError.classList.remove('hidden');
    }
  });

  window.addEventListener('resize', () => {
    if (state.zoom === 'auto' && getSelectedSession()) {
      applyCanvasDimensions(state.nativeWidth, state.nativeHeight);
    }
  });

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/>/g, '&gt;')
      .replace(/</g, '&lt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
