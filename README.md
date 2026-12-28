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

Chạy các file game Java ME (`.jar` như các ứng dụng và game Java ME cổ điển) trực tiếp trên máy chủ ở chế độ **Headless JVM** (dựa trên FreeJ2ME-Plus v1.53 + cầu nối TCP Socket/HTTP thật + bộ mã hóa `FastPngEncoder` không cấp phát rác) và điều khiển, treo nhiều tài khoản song song qua giao diện Web trên máy tính hoặc điện thoại.

## Tính năng chính
- **Treo 24/7 thực sự trên Server / Windows 365**: Đóng tab trình duyệt hoặc tắt điện thoại, ngắt kết nối RDP thì game vẫn chạy ngầm bình thường.
- **Tự động khôi phục phiên treo (`Auto-Resume`)**: Mỗi phiên đang chạy được lưu trạng thái `wantedRunning`. Nếu Windows 365 khởi động lại và server tự mở lại, toàn bộ các acc đang treo trước đó sẽ tự chạy lại lần lượt.
- **Đóng phiên đang treo nhanh chóng**: Có bảng **"🟢 Đang treo"** riêng trên sidebar, nút **"✕ Đóng phiên đang treo"** trong màn điều khiển/thẻ lưới, và **"■ Đóng tất cả"** khi cần giải phóng RAM ngay.
- **Tối ưu RAM & Độ mượt tối đa**:
  - JVM dùng `-Xms24m -XX:+UseSerialGC -XX:MaxMetaspaceSize=64m -XX:ReservedCodeCacheSize=32m -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=25` giảm đáng kể RAM mỗi acc.
  - Bộ mã hóa `FastPngEncoder` trực tiếp trên buffer RGB + so sánh pixel (`Arrays.equals`) bỏ qua frame tĩnh + thức dậy ngay khi game vẽ frame mới (`wait/notifyAll`).
  - Khi không có ai mở tab xem (`0 viewer`), tự hạ về `idleFps` (mặc định `4 FPS`) và ngừng encode PNG.
- **Mạng TCP Socket & HTTP thật + Kho Proxy đa giao thức**: Ghi đè `javax.microedition.io.Connector`, `SocketConnectionImpl`, `HttpConnectionImpl` với `ProxyConfig` hỗ trợ **SOCKS5**, **HTTP/HTTPS (`CONNECT`)**, và **SOCKS4/4a** riêng cho từng acc.
- **Treo nhiều Acc độc lập**: Mỗi phiên chạy trên 1 tiến trình JVM riêng với thư mục `data/sessions/<sessionId>/` riêng — tách biệt hoàn toàn dữ liệu đăng nhập (`rms/`) và cài đặt.

---

## 0.5. Dùng Proxy đa giao thức để chia mỗi 1–2 acc / IP
Khi máy Windows 365 chỉ có 1 IP gốc nhưng bạn cần treo nhiều acc trên các IP khác nhau:
1. Bấm **🌐 Kho Proxy** trên thanh trên cùng để dán hàng loạt proxy theo nhiều định dạng:
   - `socks5://user:pass@ip:port` hoặc `socks5://ip:port` *(khuyên dùng — ổn định nhất cho TCP Socket)*
   - `http://user:pass@ip:port` hoặc `https://ip:port` *(tự động dùng đường hầm `HTTP CONNECT` nếu proxy mở cổng game)*
   - `socks4://ip:port` / `socks4a://ip:port`
   - Dạng rút gọn: `ip:port` hoặc `ip:port:user:pass` (thêm `#Tên` ở cuối để đặt nhãn).
2. Bấm **🔍 Test** / **🔍 Kiểm tra tất cả** để kiểm tra **IP đầu ra thực tế**, độ trễ (ping), và xác nhận proxy **có mở cổng `19128`** của game Avatar hay bị chặn.
3. Gán Proxy trực tiếp khi **+ Tạo phiên treo** hoặc đổi ngay trên thanh điều khiển của phiên (Web sẽ hiển thị bộ đếm `X/2 acc` cho từng proxy).

---

## 1. Cấu hình tối ưu đề xuất (RAM + Độ phân giải + FPS)

| Cấu hình máy / Win365 | Preset gợi ý | Độ phân giải | RAM `-Xmx` | Active / Idle FPS | Số acc treo ổn định |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Win365 2 vCPU / 4 GB RAM** | **Siêu nhẹ** *(Mặc định)* | `240×320` | `128 MB` | `24 / 4 FPS` | **6 – 10 acc** |
| **Win365 4 vCPU / 8 GB RAM** | **Mượt chuẩn** | `240×320` | `160 MB` | `30 / 5 FPS` | **12 – 18 acc** |
| **Win365 4 vCPU / 16 GB RAM** | **Rộng mượt / Cảm ứng** | `240×400` / `360×640` | `192–256 MB` | `30 / 5 FPS` | **20+ acc** |

> **Mẹo mượt nhất cho Avatar / game J2ME:** `240×320` + `24–30 FPS` khi xem + `4 FPS` khi treo ngầm là cân bằng tốt nhất (vừa nét, vừa tốn ít CPU hơn gấp ~2.6 lần so với `360×640`).

---

## 2. Hướng dẫn chạy 24/7 trên Windows 365 Cloud PC

Yêu cầu: **Java 17/21+** (`java`, `javac`) và **Node.js 18+**.

### Bước 1: Cài đặt lần đầu
```powershell
cd /app
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
```

### Bước 2: Chạy ngầm không cần giữ cửa sổ PowerShell (khuyên dùng trên Win365)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-background.ps1 -Port 3080 -Password "mat_khau_cua_ban"
```
- Sau khi chạy xong, bạn có thể **đóng PowerShell**, **đóng tab trình duyệt**, thậm chí **ngắt kết nối Remote Desktop (Windows 365)** — web và mọi phiên game vẫn tiếp tục chạy ngầm.
- Để dừng hẳn server nền:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/stop-background.ps1
```

### Bước 3: Tự khởi động Web & tự treo lại Acc khi Windows 365 Reboot
Chạy PowerShell (tốt nhất là **Run as Administrator** để tự chạy ngay cả trước khi đăng nhập RDP):
```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-win365-autostart.ps1 -Port 3080 -Password "mat_khau_cua_ban"
```
*(Để gỡ bỏ tự khởi động: chạy `scripts/uninstall-win365-autostart.ps1`.)*

### Bước 4: Điều khiển từ điện thoại / máy khác qua Internet
Khi dùng trên Windows 365 và muốn mở Web từ điện thoại ở ngoài:
```powershell
cloudflared tunnel --url http://localhost:3080
```
*(Luôn đặt `-Password` / `WEB_PASSWORD` khi mở link ra Internet.)*

---

## 3. Chạy trực tiếp hoặc đưa lên VPS Linux bằng Docker

### Chạy trực tiếp trên Windows (cửa sổ thường)
```powershell
$env:WEB_PASSWORD="mat_khau_cua_ban"
npm start
```
Mở `http://localhost:3080` (hoặc `http://<LAN_IP>:3080` trên điện thoại cùng Wi-Fi).

### Đưa lên VPS Linux 24/7 bằng Docker
```bash
export WEB_PASSWORD="mat_khau_manh_cua_ban"
docker compose up -d --build
```
Toàn bộ `.jar`, `sessions.json` và dữ liệu RMS từng acc được lưu bền vững trong `./data`.
