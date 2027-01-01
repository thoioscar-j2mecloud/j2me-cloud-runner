# J2ME Cloud Runner

> **Non-profit, open-source web-based Java ME (J2ME) cloud emulator & retro mobile software preservation platform.**  
> Run legacy `.jar` MIDlets 24/7 in headless sandboxed JVMs and interact seamlessly from any desktop or mobile browser.

## Key Features (English Overview)

- **24/7 Headless Execution**: Keeps Java ME sessions running on the server using FreeJ2ME-Plus with real TCP Socket & HTTP connection shims.
- **Low-Overhead Streaming**: Downscales FPS automatically when idle (`0` active viewers) and streams live canvas frames over WebSockets.
- **Full Web Controls**: Mouse/touch input, keyboard mapping, virtual J2ME D-pad/numpad, and multi-session grid controls.
- **Quick Start**: Install Java 17/21+ and Node.js 18+, run `npm install && npm start` (or `docker compose up -d --build`).
- **License & Security**: Licensed under GNU GPL v3.0 ([LICENSE](LICENSE)) — see [SECURITY.md](SECURITY.md) for deployment security notes.

---
# Hướng dẫn Tiếng Việt — Treo Game JAR trên Web 24/24

Chạy các file game Java ME (`.jar` như các ứng dụng và game Java ME cổ điển) trực tiếp trên máy chủ ở chế độ **Headless JVM** (dựa trên FreeJ2ME-Plus v1.53 + cầu nối TCP Socket/HTTP thật + bộ mã hóa `FastPngEncoder` không cấp phát rác) và điều khiển, treo nhiều tài khoản song song qua giao diện Web trên máy tính hoặc điện thoại.

## Tính năng chính
- **Treo 24/24 thực sự trên Server / Windows 365**: Đóng tab trình duyệt, tắt điện thoại, hoặc ngắt kết nối Remote Desktop (RDP) thì game vẫn chạy ngầm bình thường.
- **Đa tài khoản khách độc lập + Bảo mật**: Hỗ trợ đăng nhập / đăng ký (mật khẩu gồm cả chữ và số), giới hạn số tài khoản mỗi IP, chống dò mật khẩu / chống DoS, chia sẵn **Bản .JAR Admin cung cấp** và cho phép khách upload / đổi tên / xóa bản `.jar` riêng.
- **Khóa cấu hình tối ưu mặc định (`240×320 · 24/4 FPS · 128 MB`)**: Tự hạ về `4 FPS` khi không xem (`0 viewer`), hỗ trợ giới hạn **tổng RAM các acc đang chạy** trên toàn server do Admin thiết lập (ẩn toàn bộ thông tin RAM server đối với khách).
- **Kho Proxy đa giao thức riêng cho từng tài khoản**: Khóa hoàn toàn IP gốc máy chủ cho khách; hỗ trợ **SOCKS5**, **HTTP (`CONNECT`)**, **SOCKS4/4a**, kiểm tra IP đầu ra và cổng game `19128`, kèm hướng dẫn lấy 10 proxy miễn phí trên `webshare.io`.
- **Tự động khôi phục phiên treo (`Auto-Resume`)**: Nếu Windows 365 khởi động lại và server tự mở lại, toàn bộ các acc đang treo trước đó sẽ tự chạy lại lần lượt.

---

## Chạy nhanh 1-click trên Windows 365 Cloud PC (3 bước)

1. **Copy & Giải nén** file gói `j2me-web-runner-win365.zip` lên máy Windows 365 (ví dụ `C:\j2me-web-runner`).
2. **Bấm đúp `CHAY_WIN365.bat`** *(khuyên dùng: chuột phải → **Run as administrator** lần đầu để bật tự khởi động ngay cả trước khi đăng nhập RDP)*:
   - Tự kiểm tra và cài **Node.js LTS** / **Java 21 JDK** (qua `winget`) nếu máy mới chưa có. *(Java bridge đã biên dịch sẵn cho Java 11+ nên chạy được trên cả Java 11, 17, 21, 24).*
   - Tự phát hiện RAM máy Win365 và gợi ý / cập nhật an toàn `maxTotalSessionRamMb` trong `data/settings.json`.
   - Bật Web Server chạy ngầm (`HOST=0.0.0.0`, `PORT=3080`) và cài **Scheduled Task tự khởi động khi Windows 365 reboot**.
   - Cho chọn chế độ mở Web ra Internet:
     - **`[1]` Tên miền riêng qua Cloudflare Tunnel Token** *(khuyên dùng — HTTPS tự động, không cần mở port Windows Firewall, không đổi link khi reboot)*.
     - **`[2]` Link công khai miễn phí tạm thời** (`https://xxx.trycloudflare.com` qua Cloudflare Quick Tunnel).
     - **`[3]` Chỉ chạy nội bộ** `http://localhost:3080` (hoặc tự trỏ Reverse Proxy riêng như Caddy/Nginx).
3. **Quản lý hằng ngày bằng 2 file bấm đúp**:
   - `LAY_LINK_WEB.bat` — kiểm tra server đang bật hay tắt và xem lại tên miền / link công khai.
   - `DUNG_WIN365.bat` — tắt hẳn server nền, Cloudflare Tunnel và các JVM game thuộc workspace này.

---

## Gắn tên miền riêng của bạn vào Windows 365 qua Cloudflare Tunnel (5 bước)

Nếu bạn đã có tên miền riêng (ví dụ `tenmiencuaban.com` đang quản lý DNS trên Cloudflare) và muốn khách truy cập tại `https://treo.tenmiencuaban.com`:

1. Đăng nhập **[Cloudflare Zero Trust](https://one.dash.cloudflare.com/)** → chọn **Networks → Tunnels → Create a tunnel → Cloudflared**.
2. Đặt tên tunnel (ví dụ `win365-j2me`) → ở trang **Install connector** chọn **Windows**, copy nguyên lệnh hoặc đoạn **Token** (`eyJ...`).
3. Tại mục **Public Hostname** (tab Route Traffic), cấu hình:
   - **Subdomain / Domain**: ví dụ `treo` + `tenmiencuaban.com`
   - **Service Type**: **`HTTP`**
   - **URL**: **`localhost:3080`** *(chọn `HTTP` vì Web app chạy nội bộ trên cổng `3080`, Cloudflare tự cấp SSL `HTTPS` ở ngoài)*
4. Quay lại Windows 365, chạy **`CHAY_WIN365.bat`** → chọn **`[1]`** → dán nguyên lệnh hoặc chuỗi `eyJ...` vừa copy → nhập `https://treo.tenmiencuaban.com` để lưu vào `data/public-url.txt`.
5. Trong **Cloudflare Dashboard** của tên miền đó kiểm tra:
   - **Network → WebSockets**: phải bật **ON** *(mặc định đã bật — cần thiết để điều khiển màn hình game realtime)*.
   - **Speed → Optimization → Content Optimization → Rocket Loader**: nên để **OFF** nếu bật để tránh can thiệp JS.

*(Lưu ý: Web cũng tự động hỗ trợ `X-Forwarded-Host`, `X-Forwarded-Proto`, `CF-Visitor` nên nếu bạn dùng Nginx/Caddy/IIS hoặc Cloudflare Tunnel thì Cookie đăng nhập HTTPS `Secure`, CSRF Origin và WebSocket ping giữ kết nối 25 giây đều hoạt động chuẩn).*

---

## Cấu hình giới hạn tổng RAM đề xuất cho Windows 365

Mở **👥 Quản lý khách** bằng tài khoản Admin và đặt ô **Giới hạn tổng RAM treo (MB)** theo RAM thực của máy Windows 365 (mặc định mỗi acc khách dùng cấu hình cố định `240×320 · 24/4 FPS · 128MB`, thực tế chiếm khoảng `95–125 MB` RAM/acc):

| Cấu hình Windows 365 | Giới hạn tổng RAM treo gợi ý | Số acc treo ổn định |
| :--- | :---: | :---: |
| **Win365 2 vCPU / 4 GB RAM** | `2200 – 2500 MB` | **12 – 18 acc** |
| **Win365 4 vCPU / 8 GB RAM** | `5000 – 5500 MB` | **35 – 45 acc** |
| **Win365 4–8 vCPU / 16 GB RAM** | `11000 – 12000 MB` | **80+ acc** |

> **Lưu ý bảo mật ngay lần đầu mở Web:** Đăng nhập Admin, bấm **🔑 Đổi MK** để đổi cả **mật khẩu Admin** lẫn **username `admin`** nhằm chống dò quét tài khoản quản trị.

---

## Các script nâng cao trong `scripts/`

- `scripts/setup.ps1` — Tải FreeJ2ME-Plus v1.53, biên dịch `java-bridge` (`--release 11`), cài `npm install`.
- `scripts/start-background.ps1 -Port 3080` — Khởi chạy Web server ẩn hoàn toàn trong nền (`data/server.pid`).
- `scripts/start-tunnel.ps1 -Port 3080` — Tải `cloudflared` (nếu chưa có) vào `tools/` và bật Quick Tunnel hoặc Named Tunnel.
- `scripts/install-win365-autostart.ps1` / `scripts/uninstall-win365-autostart.ps1` — Đăng ký / gỡ Scheduled Task tự chạy `J2MECloudRunner` & `J2MECloudRunnerTunnel`.
- `scripts/stop-background.ps1` — Dừng toàn bộ server nền, Cloudflare Tunnel và JVM con.

*(Với VPS Linux Docker: chạy `docker compose up -d --build`.)*
