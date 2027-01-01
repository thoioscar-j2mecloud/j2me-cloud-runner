# Changelog

All notable changes to **J2ME Cloud Runner** are documented in this file.
Published releases below cover `v0.1.0` through `v0.2.0` (7 release(s)).

## [v0.2.0] - 2027-01-01 — Multi-User Isolation, Per-Session Proxy Routing & Cloud Launchers

- **Refine server/index (renderVisitWidget, renderAnnouncementInto)**
  - JS functions: renderVisitWidget, renderAnnouncementInto, renderAnnouncementUi, switchAdminTab, openAdminModal (+2 more)
  - UI elements: #authAnnouncementBanner, #homeAnnouncementBanner, #adminKpiRam, #adminKpiTabs, #adminKpiUsers (+55 more)
  - CSS rules: .admin-stats-sub, .admin-kpi-strip, .admin-kpi-card, .admin-nav-tabs (+32 more)
  - Diff stats: +950 / -133 lines across 5 file(s)
- **Update Java bridge MethodAdapter, preserveMinimumMaxs handling**
  - Java bridge symbols: MethodAdapter, preserveMinimumMaxs, visitAnnotationDefault, visitAnnotation, visitParameterAnnotation (+21 more)
  - Diff stats: +171 / -0 lines across 1 file(s)
- **Update API endpoints (POST /api/admin/visits/reset)**
  - API routes: POST /api/admin/visits/reset
  - JS functions: renderAuthVisitStats, renderAdminVisits, getVnDateString, hashIp, VisitTracker
  - UI elements: #authVisitStats, #adminVisitBox, #btnAdminResetVisits, #visitOnlineNow, #visitTodayViews (+3 more)
  - CSS rules: .admin-visit-box, .admin-visit-header, .admin-visit-grid, .visit-stat-card (+2 more)
  - Diff stats: +366 / -3 lines across 5 file(s)
- **Multi-user auth, per-session proxy routing & Windows Cloud scripts**
  - JS functions: cleanJarDisplayName, SessionManager, formatShortDuration, clampInt
  - UI elements: #authTabLogin, #authTabRegister, #authUsername, #registerForm, #regUsername (+79 more)
  - Diff stats: +2561 / -933 lines across 19 file(s)

## [v0.1.5] - 2027-01-01 — Refine CHAY_WIN365.bat, DUNG_WIN365.bat and related modules

- **Update web client controls (syncHideAdminNameUi, setHideAdminName)**
  - JS functions: syncHideAdminNameUi, setHideAdminName
  - Diff stats: +65 / -6 lines across 1 file(s)
- **Fix the overflowing/clipped topbar on desktop**
  - JS functions: isLocalAccessHost
  - CSS rules: .brand, .brand-sub, .topbar-center, .topbar-actions (+18 more)
  - Diff stats: +151 / -20 lines across 2 file(s)
- **Refine server/index (normalizeHost)**
  - JS functions: normalizeHost
  - Diff stats: +347 / -124 lines across 8 file(s)
- **Refine CHAY_WIN365.bat, DUNG_WIN365.bat and related modules**
  - Diff stats: +405 / -106 lines across 10 file(s)

## [v0.1.4] - 2026-12-31 — Add custom naming during `.jar` upload and renaming anytime

- **Add custom naming during `.jar` upload and renaming anytime**
  - API routes: PATCH /api/jars/:id
  - JS functions: renameJar
  - Diff stats: +58 / -2 lines across 2 file(s)
- **Update web client controls (renderModalJarGroup, renderSharedModalJars)**
  - JS functions: renderModalJarGroup, renderSharedModalJars
  - CSS rules: .btn-danger-soft
  - Diff stats: +49 / -13 lines across 2 file(s)
- **Enforce default resolution/FPS limits and add direct JAR deletion**
  - Diff stats: +25 / -3 lines across 1 file(s)

## [v0.1.3] - 2026-12-30 — Implement anti-DoS rate limiting, anti-enumeration & account hardening

- **Refine server/index (renderUserPill, setClientIp)**
  - JS functions: renderUserPill, setClientIp
  - Diff stats: +47 / -5 lines across 3 file(s)
- **Update API endpoints (PATCH /api/admin/ips)**
  - API routes: PATCH /api/admin/ips, POST /api/admin/proxies/:id/check, DELETE /api/admin/proxies/:id, POST /api/admin/users/:id/proxies, POST /api/admin/users/:id/proxies/check-all (+1 more)
  - JS functions: validatePasswordClient, renderAdminIps, validatePasswordStrength, normalizeIp
  - CSS rules: .admin-proxy-add-row, .admin-ip-box, .admin-ip-form, .admin-ip-row
  - Diff stats: +1489 / -818 lines across 5 file(s)
- **Implement anti-DoS rate limiting, anti-enumeration & account hardening**
  - API routes: GET /api/contact, POST /api/auth/change-username, POST /api/admin/security/unblock
  - JS functions: renderContactInto, renderContactUi, isSecureRequest, setAuthCookie, clearAuthCookie (+7 more)
  - CSS rules: .auth-contact-box, .contact-links-row, .contact-btn, .contact-fb (+5 more)
  - Diff stats: +814 / -31 lines across 5 file(s)
- **Replace the confusing host-OS RAM guard (`minFreeRamMb` / `maxRamUsagePercent`)**
  - Diff stats: +34 / -30 lines across 3 file(s)

## [v0.1.2] - 2026-12-29 — Update API endpoints (POST /api/auth/register)

- **Update API endpoints (POST /api/admin/users/:id/stop-all)**
  - API routes: POST /api/admin/users/:id/stop-all
  - JS functions: applyPerfUi, applyServerRamUi, renderSharedModalJars
  - CSS rules: .ram-full-banner, .locked-perf-box, .modal-xl, .jar-group-title (+3 more)
  - Diff stats: +474 / -65 lines across 4 file(s)
- **Update API endpoints (POST /api/auth/register)**
  - API routes: POST /api/auth/register, POST /api/auth/change-password, GET /api/admin/overview, PATCH /api/admin/settings, POST /api/admin/users (+4 more)
  - JS functions: formatClock, switchAuthTab, applyUserUi, stopPolling, loadAdminOverview (+9 more)
  - CSS rules: .auth-tabs, .auth-tab, .pill-user, .proxy-required-hint (+7 more)
  - Diff stats: +1140 / -109 lines across 4 file(s)
- **Refine public/app.js**
  - Diff stats: +33 / -3 lines across 1 file(s)

## [v0.1.1] - 2026-12-28 — Implement full Multi-Protocol Proxy Support (SOCKS5 + HTTP CONNECT + SOCKS4)

- **Update web client controls (openProxyModal, copyToClipboard)**
  - JS functions: openProxyModal, copyToClipboard
  - CSS rules: .field-label-row, .link-btn, .proxy-guide-box, .guide-tabs (+6 more)
  - Diff stats: +185 / -3 lines across 2 file(s)
- **Implement full Multi-Protocol Proxy Support (SOCKS5 + HTTP CONNECT + SOCKS4)**
  - API routes: GET /api/proxies, POST /api/proxies, DELETE /api/proxies/:id, POST /api/proxies/check-all, POST /api/proxies/:id/check
  - Java bridge symbols: getPasswordAuthentication, ProxyConfig, isEnabled, getType, describe (+10 more)
  - JS functions: populateProxySelect, openProxyModal, renderProxyList, ProxyManager, splitHostPort (+1 more)
  - UI elements: #btnOpenProxyModal, #proxyCountLabel, #selectSessionProxy, #sessProxyId, #proxyModal (+6 more)
  - CSS rules: .modal-wide, .proxy-form, .proxy-form-row, .proxy-form-btns (+11 more)
  - Diff stats: +1488 / -15 lines across 11 file(s)
- **Update Java bridge Graphics, drawImage handling**
  - Java bridge symbols: Graphics, drawImage, drawRegion, syncSize
  - Diff stats: +103 / -5 lines across 4 file(s)
- **Update API endpoints (POST /api/sessions/stop-all)**
  - API routes: POST /api/sessions/stop-all, POST /api/sessions/start-all
  - Java bridge symbols: encodeRgb, writeChunk, writeIntBE, writeIntBEStream, markDirty (+1 more)
  - JS functions: formatSessionRam, updateHealthHeader, stopAllSessionsAction, startAllSessionsAction, scheduleLatestFrameRender (+1 more)
  - UI elements: #activeSessionsPanel, #activeCountLabel, #btnStopAllSidebar, #activeSessionList, #btnStart (+13 more)
  - CSS rules: .btn-xs, .active-row, .active-row-info, .active-row-name (+5 more)
  - Diff stats: +967 / -138 lines across 12 file(s)

## [v0.1.0] - 2026-12-28 — Initial Headless J2ME Cloud Runner Prototype

- **Initial headless J2ME cloud runner prototype**
  - Express + WebSocket control plane and session manager
  - Headless FreeJ2ME-Plus Java bridge with Socket/HTTP connection shims
  - Web canvas/keypad frontend and Docker setup scripts
  - API routes: GET /api/auth/status, POST /api/auth/login, POST /api/auth/logout, GET /api/health, GET /api/jars (+13 more)
  - Java bridge symbols: Connector, open, openInputStream, openDataInputStream, openOutputStream (+63 more)
  - JS functions: toast, api, formatUptime, formatBytes, statusLabel (+36 more)
