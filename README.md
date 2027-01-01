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
2. **Bấm đúp `CHAY_WIN365.bat`**:
   - Tự kiểm tra và cài **Node.js LTS** / **Java 21 JDK** (qua `winget`) nếu máy mới chưa có.
   - Tự chạy `setup.ps1` nếu thiếu thư viện.
   - Bật Web Server chạy ngầm (`HOST=0.0.0.0`, `PORT=3080`) và cài **Scheduled Task tự khởi động khi Windows 365 reboot**.
   - Cho chọn chế độ mở Web ra Internet:
     - `[1]` **Link công khai miễn phí ngay** (`https://xxx.trycloudflare.com` qua Cloudflare Quick Tunnel — không cần tài khoản).
     - `[2]` **Link tên miền cố định** bằng **Cloudflare Tunnel Token** (không bị đổi link khi reboot Windows 365).
     - `[3]` Chỉ chạy nội bộ `http://localhost:3080`.
3. **Quản lý hằng ngày bằng 2 file bấm đúp**:
   - `LAY_LINK_WEB.bat` — kiểm tra server đang bật hay tắt và xem lại link web công khai.
   - `DUNG_WIN365.bat` — tắt hẳn server nền, Cloudflare Tunnel và các JVM game thuộc workspace này.

### Gắn tên miền cố định không đổi khi Win365 Reboot (tùy chọn)
Nếu muốn có 1 link cố định (vd `https://treo.tenmiencuaban.com`):
1. Vào **Cloudflare Zero Trust** → **Networks → Tunnels → Create a tunnel → Cloudflared**, tạo tunnel trỏ Public Hostname về `http://localhost:3080` và copy chuỗi **Token** (`eyJ...`).
2. Chạy `CHAY_WIN365.bat` chọn mục `[2]` và dán Token đó vào (token được lưu vào `data/tunnel-token.txt` và tự chạy lại mỗi lần máy Win365 khởi động).

---

## Cấu hình giới hạn tổng RAM đề xuất cho Windows 365

Mở **👥 Quản lý khách** bằng tài khoản Admin và đặt ô **Giới hạn tổng RAM treo (MB)** theo RAM thực của máy Windows 365 (mặc định mỗi acc khách dùng cấu hình cố định `240×320 · 24/4 FPS · 128MB`, thực tế chiếm khoảng `95–125 MB` RAM/acc):

| Cấu hình Windows 365 | Giới hạn tổng RAM treo gợi ý | Số acc treo ổn định |
| :--- | :---: | :---: |
| **Win365 2 vCPU / 4 GB RAM** | `2200 – 2500 MB` | **12 – 18 acc** |
| **Win365 4 vCPU / 8 GB RAM** | `5000 – 5500 MB` | **35 – 45 acc** |
| **Win365 4–8 vCPU / 16 GB RAM** | `11000 – 12000 MB` | **80+ acc** |

> **Lưu ý bảo mật ngay lần đầu mở Web:** Đăng nhập mặc định ban đầu (`admin` / `admin123` nếu là bản sạch), sau đó bấm **🔑 Đổi MK** để đổi cả **mật khẩu Admin** lẫn **username `admin`** nhằm chống dò quét tài khoản quản trị.

---

## Các script nâng cao trong `scripts/`

- `scripts/setup.ps1` — Tải FreeJ2ME-Plus v1.53, biên dịch `java-bridge`, cài `npm install`.
- `scripts/start-background.ps1 -Port 3080` — Khởi chạy Web server ẩn hoàn toàn trong nền (`data/server.pid`).
- `scripts/start-tunnel.ps1 -Port 3080` — Tải `cloudflared` (nếu chưa có) vào `tools/` và bật Quick Tunnel hoặc Named Tunnel.
- `scripts/install-win365-autostart.ps1` / `scripts/uninstall-win365-autostart.ps1` — Đăng ký / gỡ Scheduled Task tự chạy `J2MECloudRunner` & `J2MECloudRunnerTunnel`.
- `scripts/stop-background.ps1` — Dừng toàn bộ server nền, Cloudflare Tunnel và JVM con.

*(Với VPS Linux Docker: chạy `docker compose up -d --build`.)*
