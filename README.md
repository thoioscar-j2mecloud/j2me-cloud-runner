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
# Hướng dẫn Tiếng Việt — Treo Game JAR trên Web 24/7

Chạy các file game Java ME (`.jar` như các ứng dụng và game Java ME cổ điển) trực tiếp trên máy chủ ở chế độ **Headless JVM** (dựa trên FreeJ2ME-Plus v1.53 + cầu nối TCP Socket/HTTP thật) và điều khiển, treo nhiều tài khoản song song qua giao diện Web trên máy tính hoặc điện thoại.

## Tính năng chính
- **Treo 24/7 thực sự trên Server**: Đóng tab trình duyệt hoặc tắt điện thoại game vẫn chạy ngầm trên máy chủ / VPS.
- **Mạng TCP Socket & HTTP thật**: Ghi đè lớp `javax.microedition.io.Connector`, `SocketConnectionImpl`, `HttpConnectionImpl` để game online kết nối trực tiếp server game.
- **Treo nhiều Acc độc lập**: Mỗi phiên chạy trên 1 tiến trình JVM riêng với thư mục làm việc `data/sessions/<sessionId>/` riêng — tách biệt hoàn toàn dữ liệu đăng nhập (`rms/`), cài đặt mod, cấu hình màn hình.
- **Tiết kiệm CPU khi treo ngầm (AFK)**: Khi không có ai mở tab xem (`0 viewer`), tự giảm FPS xuống mức `idleFps` (mặc định 6 FPS) và ngừng nén ảnh PNG. Khi mở web xem lại, tự tăng lên `activeFps` (mặc định 20 FPS).
- **Điều khiển đầy đủ**: Chuột/chạm cảm ứng lên màn hình game, bàn phím máy tính, bàn phím ảo J2ME (`Soft Trái/Phải`, `D-Pad`, `0-9`, `*`, `#`), và **thanh gửi chữ tiếng Việt** cho cả `TextBox`/`Form`/`TextField` lẫn `Canvas`.
- **Quản lý kho `.JAR` & Lưới nhiều acc**: Hỗ trợ kéo-thả upload `.jar`, import file `.jar` có sẵn trên máy chủ, xem lưới nhiều acc cùng lúc, tự động khởi động lại (`Auto-Restart`) nếu game crash.

---

## 1. Cài đặt & chạy nhanh trên Windows

Yêu cầu: **Java 17/21+** (`java`, `javac`) và **Node.js 18+**.

```powershell
cd /app
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
npm start
```

Mở trình duyệt tại:
- Trên máy hiện tại: `http://localhost:3080`
- Trên điện thoại cùng Wi-Fi / LAN: dùng địa chỉ `LAN URL` hiển thị trên giao diện hoặc terminal (ví dụ `http://192.168.x.x:3080`).

### Bật mật khẩu bảo vệ Web (tùy chọn)
```powershell
$env:WEB_PASSWORD="mat_khau_cua_ban"
npm start
```

### Mở ra Internet để điều khiển từ xa (Cloudflare Tunnel)
Nếu chạy trên máy Windows ở nhà và muốn vào từ 4G/5G bên ngoài:
```powershell
cloudflared tunnel --url http://localhost:3080
```
*(Khuyên dùng kèm `WEB_PASSWORD` khi mở link công khai.)*

---

## 2. Đưa lên VPS Linux bằng Docker (Treo 24/7)

Copy toàn bộ thư mục `j2me-web-runner` lên VPS Linux có cài Docker & Docker Compose, sau đó chạy:

```bash
# Tùy chọn đặt mật khẩu web
export WEB_PASSWORD="mat_khau_manh_cua_ban"

docker compose up -d --build
```

Truy cập `http://<IP_VPS>:3080`. Toàn bộ file `.jar` đã upload và dữ liệu RMS của từng acc nằm trong thư mục `./data` (được mount bền vững qua restart/rebuild container).

Nếu muốn chạy trực tiếp không qua Docker trên Linux:
```bash
bash scripts/setup.sh
WEB_PASSWORD="mat_khau_cua_ban" npm start
```

---

## 3. Lưu ý tối ưu RAM khi treo nhiều Acc
- Mặc định mỗi phiên dùng `-Xmx192m` (thực tế thường chiếm ~90–160 MB RAM tùy game và độ phân giải).
- Với VPS **2 GB RAM**, nên treo khoảng **6–10 acc** (có thể hạ `RAM tối đa` xuống `128` MB trong modal tạo phiên nếu game nhẹ, và giữ `idleFps` ở `3–6`).
- Với màn hình nhỏ (`240x320`) tiêu tốn ít CPU hơn nhiều so với `360x640`.
