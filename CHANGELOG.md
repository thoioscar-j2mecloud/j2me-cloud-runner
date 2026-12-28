# Changelog

All notable changes to **J2ME Cloud Runner** are documented in this file.
Published releases below cover `v0.1.0` through `v0.1.0` (1 release(s)).

## [v0.1.0] - 2026-12-28 — Initial Headless J2ME Cloud Runner Prototype

- **Initial headless J2ME cloud runner prototype**
  - Express + WebSocket control plane and session manager
  - Headless FreeJ2ME-Plus Java bridge with Socket/HTTP connection shims
  - Web canvas/keypad frontend and Docker setup scripts
  - API routes: GET /api/auth/status, POST /api/auth/login, POST /api/auth/logout, GET /api/health, GET /api/jars (+13 more)
  - Java bridge symbols: Connector, open, openInputStream, openDataInputStream, openOutputStream (+63 more)
  - JS functions: toast, api, formatUptime, formatBytes, statusLabel (+36 more)
