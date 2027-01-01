@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='SilentlyContinue';" ^
  "try { $st = Invoke-RestMethod -Uri 'http://127.0.0.1:3080/api/auth/status' -TimeoutSec 2; Write-Host '[OK] Web Server dang chay tai http://localhost:3080' -ForegroundColor Green } catch { Write-Host '[TAT] Web Server chua chay. Hay mo CHAY_WIN365.bat truoc.' -ForegroundColor Red };" ^
  "if (Test-Path 'data\public-url.txt') { $u = (Get-Content 'data\public-url.txt' -Raw).Trim(); if ($u) { Write-Host ('Link Web cong khai: ' + $u) -ForegroundColor Cyan } }" ^
  "elseif (Test-Path 'data\tunnel-token.txt') { Write-Host 'Dang dung Cloudflare Tunnel Token co dinh (mo ten mien rieng cua ban).' -ForegroundColor Cyan }" ^
  "else { Write-Host 'Chua thay link public-url.txt (dang chay noi bo hoac chua bat Tunnel).' -ForegroundColor Yellow }"
echo.
pause
