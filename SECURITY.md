# Security Policy

## Supported Versions

Security updates are provided for the latest `1.0.x` release line on `main`.

## Security Architecture

- **JVM Multi-Tenant Sandbox (`WebJ2meSandbox`)**: Untrusted `.jar` MIDlets execute under ASM bytecode instrumentation and a custom Java `SecurityManager` that blocks filesystem reads/writes outside the isolated RMS store, prevents arbitrary reflection/process execution, and routes network connections strictly through the configured session proxy.
- **Data & Credential Protection**: Passwords use PBKDF2-HMAC-SHA256 with timing-safe comparison; sensitive stored credentials and tokens are encrypted at rest with AES-256-GCM using machine-local runtime keys excluded from source control (`/data/*.key`).
- **Web Hardening**: Enforces dynamic per-origin Content Security Policy (`connect-src 'self'`), CSRF Origin checks, `HttpOnly`/`SameSite` signed tokens, IP/account rate limiting, and reverse-proxy HTTPS forwarding guards.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Instead, report vulnerabilities privately via **GitHub Security Advisories** (**Security → Advisories → Report a vulnerability**) on this repository, including reproduction steps and affected endpoints.
