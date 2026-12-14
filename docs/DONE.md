<div align="right">
  <a href="DONE.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="DONE.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="DONE.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell) — Đã xong

> Việc đã hoàn thành và kiểm thử, chuyển từ `ROADMAP.md` sang (cùng cấu trúc). Không cần đọc khi làm việc mới;
> nhật ký từng việc nằm trong file `docs/X.Y-*.md` của nó. Việc chưa xong: `../ROADMAP.md`.

---

## 1. Kiến trúc lõi & Cài đặt (Shell / Installer)

- [x] `1.1` Khung shell, Theme, Config, I18n → `docs/1.1-core.md`
- [x] `1.2` Ghi cấu hình người dùng an toàn → `docs/1.2-safe-writes.md`
- [x] `1.3` Cài phụ thuộc & liên kết shell → `docs/1.3-install-link.md`

## 2. Niri & Wayland Session

- [x] `2.1` Đồng bộ niri IPC (workspace, cửa sổ, output) → `docs/2.1-niri-ipc.md`
- [x] `2.2` Fragment niri & các trang Cài đặt niri → `docs/2.2-niri-config.md`
- [x] `2.3` Màn khoá, idle, phiên, polkit → `docs/2.3-lock-session.md`
- [x] `2.4` App mở từ shell nhận môi trường login shell (PATH dotnetup, `DOTNET_ROOT`) (2026-12-08) → `docs/2.4-login-env.md`
- [x] `2.4.1` Dock mở app qua `Apps.exec` (2026-12-08) → `docs/2.4.1-dock-login-env.md`

## 3. Giao diện Quickshell (Shell UI & Modules)

- [x] `3.1` Bar & module → `docs/3.1-bar.md`
- [x] `3.2` Dock & ứng dụng ghim → `docs/3.2-dock.md`
- [x] `3.3` Dashboard: tổng quan/thời tiết, media + EQ, hiệu năng → `docs/3.3-dashboard.md`
- [x] `3.4` Panel quỹ đạo: Wi-Fi, Bluetooth, Âm thanh → `docs/3.4-orbit-panels.md`
- [x] `3.5` Thông báo & OSD → `docs/3.5-notifications-osd.md`
- [x] `3.6` Launcher, switcher, quick actions, AI → `docs/3.6-launcher-ai.md`
- [x] `3.7` Desktop widgets & hình nền → `docs/3.7-desktop-wallpaper.md`
- [x] `3.8` Cài đặt (Settings) → `docs/3.8-settings.md`
- [x] `3.9` SDDM & Plymouth → `docs/3.9-login-boot.md`
- [x] `3.10` Đồng hồ ở tâm thời tiết theo kiểu đồng hồ widget → `docs/3.10-weather-clock.md`
- [x] `3.11.1` Wi-Fi/Bluetooth hai vòng như âm thanh, vòng chấm → `docs/3.11.1-orbit-rings.md`
- [x] `3.11.2` Mạng: LAN là vệ tinh, tâm là mạng đang ra Internet → `docs/3.11.2-orbit-network.md`
- [x] `3.11.3` Dây sóng có chớp điện nối tâm với thiết bị đã kết nối → `docs/3.11.3-orbit-links.md`
- [x] `3.11.4` Nhập mật khẩu: tâm phóng to → `docs/3.11.4-orbit-password.md`
- [x] `3.12` Âm thanh: bấm icon thanh trượt để tắt/bật tiếng, icon theo loa/mic → `docs/3.12-audio-mute-icon.md`
- [x] `3.13` Module sóng nhạc: không có nguồn vẫn hiện như đang dừng → `docs/3.13-visualiser-idle.md`
- [x] `3.14` Media: tab mặc định là Equalizer → `docs/3.14-media-default-eq.md`
- [x] `3.15` Tuỳ chọn pin chỉ hiện trên laptop → `docs/3.15-battery-laptop-only.md`
- [x] `3.16` Ô chat tab AI theo kiểu Claude Code (VS Code) → `docs/3.16-ai-chat-input.md`
- [x] `3.17` Panel chớp nền khi vừa mở xong → `docs/3.17-panel-flash.md`

## 4. Tối ưu & Kiểm định trước Release

- [x] `4.1` Tách cấu hình lõi và tuỳ biến cá nhân → `docs/4.1-local-overrides.md`
- [x] `4.2` README: yêu cầu, phím tắt, cập nhật, gỡ, xử lý sự cố → `docs/4.2-docs-onboarding.md`
- [x] `4.3` Pre-release Audit — 5 reviewer độc lập → `docs/4.3-pre-release-audit.md`
- [x] `4.4.1.1` Process chạy dài chết theo shell: helper + màn khoá → `docs/4.4.1.1-pdeathsig-lock.md`
- [x] `4.4.1.2` Process chạy dài chết theo shell: watcher → `docs/4.4.1.2-pdeathsig-watchers.md`
- [x] `4.4.1.3` Process chạy dài chết theo shell: còn lại → `docs/4.4.1.3-pdeathsig-rest.md`
- [x] `4.4.2` Caps/Num Lock không fork → `docs/4.4.2-locks-poll.md`
- [x] `4.4.3` SysInfo theo nhu cầu, GPU AMD/Intel, không đánh thức dGPU → `docs/4.4.3-sysinfo-demand.md`
- [x] `4.4.4` Chi phí Visualiser → `docs/4.4.4-visualiser-cost.md`
- [x] `4.4.5` Không ghi config.json mỗi bước kéo slider → `docs/4.4.5-config-debounce.md`
- [x] `4.4.6` Khởi động không ghi lại file cấu hình không đổi → `docs/4.4.6-startup-writes.md`
- [x] `4.4.7` Clipboard: chỉ làm khi mở, dọn cache ảnh → `docs/4.4.7-clipboard-cache.md`
- [x] `4.4.8` Bớt poll nền: nguồn, mạng → `docs/4.4.8-polling.md`
- [x] `4.4.9` Component chung chọn màn cho panel; sửa binding loop `screen` → `docs/4.4.9-focused-panel-window.md`
- [x] `4.4.10` Trình ghi cấu hình: khoá, một hàng đợi, nội dung qua stdin → `docs/4.4.10-cfg-writer-lock.md`
- [x] `4.4.11` Ghi chú: một nguồn dữ liệu → `docs/4.4.11-notes-singleton.md`
- [x] `4.4.12` pkexec chỉ chạy helper của root; stage SDDM không symlink → `docs/4.4.12-pkexec-helpers.md`
- [x] `4.4.13` Bỏ dự phòng /tmp khi thiếu XDG_RUNTIME_DIR → `docs/4.4.13-runtime-dir.md`
- [x] `4.4.14` config.json lỗi cú pháp phải báo → `docs/4.4.14-config-parse-error.md`
- [x] `4.4.15.1` install.sh: gói conflict & gói phiên còn thiếu → `docs/4.4.15.1-install-packages.md`
- [x] `4.4.15.2` install.sh: chưa có config niri, gỡ đủ, không chạy trùng → `docs/4.4.15.2-install-niri.md`
- [x] `4.4.15.3` install.sh: hỏi trước khi bật dịch vụ, kiểm tra phiên bản → `docs/4.4.15.3-install-services.md`
- [x] `4.4.16.1` Laptop: module pin & cảnh báo pin yếu → `docs/4.4.16.1-battery.md`
- [x] `4.4.16.2` Laptop: đèn nền là màn hình thật → `docs/4.4.16.2-backlight.md`
- [x] `4.4.16.3` Tự tiết kiệm khi chạy pin → `docs/4.4.16.3-battery-saver.md`
- [x] `4.4.17` Đa màn hình: dự phòng, tên ổn định, widget trong màn → `docs/4.4.17-multi-monitor.md`
- [x] `4.4.18` Bớt chi phí GPU/RAM của panel và nền → `docs/4.4.18-render-cost.md`
- [x] `4.4.19` Lỗi nhỏ còn lại (sell) → `docs/4.4.19-low-fixes.md`
- [x] `4.4.20` Plymouth/SDDM: rollback và kiểm tra điều kiện → `docs/4.4.20-boot-login-checks.md`
- [x] `4.5` Kiểm thử bằng chuột thật: Cài đặt, 4.13, Lotus, Áp dụng SDDM, giọng nói (laptop: cần người dùng) → `docs/4.5-manual-checks.md`
- [x] `4.6` CONTRIBUTING / SECURITY / README ba thứ tiếng → `docs/4.6-contributing-security.md`
- [x] `4.8` Commit đứng tên người dùng, cả trên máy đám mây (git-guard) → `docs/4.8-git-guard.md`
- [x] `3.18.1` Cài đặt bar riêng từng màn: lõi + bar → `docs/3.18.1-screen-cfg-bar.md`
- [x] `3.18.2` Cài đặt dock riêng từng màn → `docs/3.18.2-screen-cfg-dock.md`
- [x] `3.18.3` Trang Cài đặt Bar/Dock: chọn Chung hoặc từng màn → `docs/3.18.3-screen-cfg-settings.md`
- [x] `4.10` Bớt tải nền lúc rảnh: GPU hiển thị mượt, không tạo tiến trình mỗi 2 s, quỹ đạo dashboard → `docs/4.10-idle-cost.md`
- [x] `4.11` Không giải mã video không ai thấy: xem trước màn khoá ẩn, trình phát Qt trước khi dò mpvpaper → `docs/4.11-hidden-video.md`
- [x] `4.11` Panel hình nền: nút Chỉnh widget (commit 8ce3752)
- [x] `3.19` Widget Tài nguyên: nhiệt độ CPU hiện ngay → `docs/3.19-usage-cpu-temp.md`
- [x] `3.20` Vòng vệ tinh âm thanh: không vẽ vòng trống → `docs/3.20-empty-sound-ring.md`
- [x] `3.21` Khay hệ thống: hiện thông tin hover (tooltip) của ứng dụng trên menu, và riêng khi không có menu → `docs/3.21-tray-tooltip.md`
- [x] `4.13` qs tốn CPU khi màn hình đứng yên: render loop basic (13,65% → 0,55%) → `docs/4.13-static-screen-spin.md`
- [x] `4.9` Công tắc niri hiện đúng trạng thái thật (cả cfg người dùng), tắt được (gỡ dòng có hỏi) → `docs/4.9-niri-flags-state.md`
- [x] `4.14` IPC `config set`: kiểm giá trị trước khi ghi, báo cách truyền JSON một đối số → `docs/4.14-ipc-config-args.md`
- [x] `4.12.1` Video nền: tuỳ chọn 30 / 24 fps (niri + mpvpaper ~23% → ~16,5% CPU) → `docs/4.12.1-video-fps.md`
- [x] `4.12.2` Video nền dừng sau N phút không input (GPU P8, 23% → 0,5% CPU) → `docs/4.12.2-video-idle-pause.md`
- [x] `4.7.1` Video dừng khi màn mờ/tắt; IdleWatch: idle.* có tác dụng (qs giữ timeout lúc tạo) → `docs/4.7.1-idle-dim-video.md`
- [x] `4.7.2` niri-cfg-write.sh: khoá trước validate, --expect; NiriCfg thử lại khi xung đột → `docs/4.7.2-niri-cfg-write-lock.md`
- [x] `4.7.3` sddm-install: kiểm lại trên bản sao của root (TOCTOU) → `docs/4.7.3-sddm-toctou.md`
- [x] `4.7.4` AI: gắn tệp/web mỗi lần một Process → `docs/4.7.4-ai-attach-race.md`
- [x] `4.7.5` Claude Code Tự sửa/Tự động cần thư mục làm việc → `docs/4.7.5-claude-workdir.md`
- [x] `4.7.6` nmcli: externally / modem / VPN → `docs/4.7.6-nmcli-devices.md`
- [x] `4.7.7` SysInfo AMD: dGPU + runtime_status → `docs/4.7.7-sysinfo-amd.md`
- [x] `4.7.9.1` bar.clock.dateStyle fallback `MEDIUM` → `docs/4.7.9.1-clock-datestyle.md`
- [x] `4.7.9.2` Gộp general.terminal / launcher.terminal `MEDIUM` → `docs/4.7.9.2-terminal-key.md`
- [x] `4.7.9.3` appearance.export.*: tắt gỡ, bật áp ngay `MEDIUM` → `docs/4.7.9.3-theme-export-toggle.md`
- [x] `4.7.9.4` Dock chừa chỗ khi bar.screens loại màn `MEDIUM` → `docs/4.7.9.4-dock-reserve.md`
- [x] `3.18.4.1` Lõi: vị trí/độ dày bar, vị trí dock theo màn → `docs/3.18.4.1-geometry-core.md`
- [x] `3.18.4.2` Bar, chừa chỗ, góc bo theo màn → `docs/3.18.4.2-geometry-bar.md`
- [x] `3.18.4.3` Module bar theo màn (dọc/ngang, cỡ icon) → `docs/3.18.4.3-geometry-modules.md`
- [x] `3.18.4.4` Panel/popup canh theo bar của màn đang mở → `docs/3.18.4.4-geometry-panels.md`
- [x] `3.18.4.5` Dock theo màn + Cài đặt cho phép sửa riêng từng màn → `docs/3.18.4.5-geometry-dock-settings.md`
- [x] `4.7.8.1` Đo mốc RSS + chi phí mỗi cửa sổ lớp nền `MEDIUM` → `docs/4.7.8.1-rss-baseline.md`
- [x] `4.7.8.2` Thử gộp widget desktop vào một cửa sổ mỗi màn `MEDIUM` → `docs/4.7.8.2-merge-widgets.md`
- [x] `3.19` Hẹn giờ tắt máy / khởi động lại / khoá / ngủ → `docs/3.19-power-timer.md`
- [x] `4.12` Bớt đánh thức lúc rảnh: df một lệnh, số cửa sổ lớp nền, CPU tụt bậc sau 14 phút `LOW` → `docs/4.12-idle-wakeups.md`
- [x] `4.7.8.3` Theo dõi rò rỉ RSS dài hạn: không rò rỉ khi rảnh, tăng theo bậc khi có sự kiện `MEDIUM` → `docs/4.7.8.3-rss-leak.md`
- [x] `4.7.10` Định danh màn hình (make model serial; trùng → cổng; đọc khoá cổng cũ) `LOW` → `docs/4.7.10-screen-identity.md`
- [x] `4.7` Độ bền, bảo mật & hiệu năng: phần LOW (R1–R5, giám sát A/C) `LOW` → `docs/4.7-hardening.md`
- [x] `4.7.11` `/web`: chỉ nối tới địa chỉ đã kiểm (DNS rebinding) `LOW` → `docs/4.7.11-web-dns-rebinding.md`
- [x] `4.15` Cài đặt → Giới thiệu: Bảo trì + cửa sổ bo góc mặc định → `docs/4.15-about-maintenance.md`
- [x] `5.1` Bảng phím tắt dạng lớp phủ, có ô tìm (2026-12-03) → `docs/5.1-cheatsheet.md`
- [x] `5.2` Chỉ báo mic / camera / chia sẻ màn hình (2026-12-03) → `docs/5.2-privacy-indicator.md`
- [x] `5.3` Đếm gói chờ cập nhật (2026-12-03) → `docs/5.3-package-updates.md`
- [x] `5.4` Công tắc VPN (2026-12-03) → `docs/5.4-vpn-toggle.md`
- [x] `5.5` Pin thiết bị ngoại vi (2026-12-03; thiết bị thật chưa kiểm chứng) → `docs/5.5-peripheral-battery.md`
- [x] `5.6` Vuốt để dọn thông báo popup (2026-12-03) → `docs/5.6-swipe-notifications.md`
- [x] `5.7` Cuộn chuột có quán tính (2026-12-03) → `docs/5.7-smooth-wheel.md`
- [x] `5.8` Luật thông báo + tự Không làm phiền (2026-12-03) → `docs/5.8-notification-rules.md`
- [x] `5.9` Chế độ chơi game bật tay (2026-12-03) → `docs/5.9-game-mode.md`
- [x] `5.10` Chip giữ màn hình sáng trên bar (2026-12-03) → `docs/5.10-caffeine-chip.md`
- [x] `5.11` Chào lần đầu + Có gì mới sau cập nhật (2026-12-03) → `docs/5.11-welcome-whats-new.md`
- [x] `5.12` Chọn màu gốc trong các màu nổi của hình nền (2026-12-03) → `docs/5.12-wallpaper-source-colour.md`
- [x] `5.13` Đổi đơn vị trong launcher + sửa dấu thập phân theo locale (2026-12-03) → `docs/5.13-unit-conversion.md`
- [x] `5.14` Danh sách tiến trình + dừng có hỏi lại (2026-12-03) → `docs/5.14-process-list.md`
- [x] `5.8.1` Sửa luật thông báo trong Cài đặt (2026-12-03) → `docs/5.8.1-notification-rules-ui.md`
- [x] `5.8.2` Tắt tiếng app 1 giờ ngay trong lịch sử thông báo (2026-12-03) → `docs/5.8.2-mute-app-from-history.md`
- [x] `5.15` WallColors nhớ yêu cầu lúc đang chạy (2026-12-03) → `docs/5.15-wallcolors-rerun.md`
- [x] `5.16` Chế độ máy bay (2026-12-03) → `docs/5.16-airplane-mode.md`
- [x] `5.17` Danh sách bản ghi màn hình (2026-12-03) → `docs/5.17-recordings-list.md`
- [x] `5.18` Quét QR / OCR vùng màn hình (2026-12-03) → `docs/5.18-qr-ocr.md`
- [x] `5.19.1` Đổi đầu ra âm thanh nhanh + OSD báo thiết bị (2026-12-03) → `docs/5.19.1-output-switch-osd.md`
- [x] `5.19.2` Chọn profile card âm thanh (BT A2DP/HFP…) trong popup (2026-12-03) → `docs/5.19.2-card-profiles.md`
- [x] `5.20` Màn mờ dần trước khi tự khoá (2026-12-03) → `docs/5.20-dim-before-lock.md`
- [x] `5.21` Launcher: tệp gần đây (tiền tố `*`) (2026-12-03) → `docs/5.21-recent-files.md`
- [x] `5.23` Điểm phát Wi-Fi (hotspot) (2026-12-03) → `docs/5.23-hotspot.md`
- [x] `5.24.1` Đọc lịch `.ics` cục bộ (logic thuần) (2026-12-03) → `docs/5.24.1-ics-parser.md`
- [x] `5.24.2` Sự kiện lịch `.ics` trên lịch tháng (2026-12-03) → `docs/5.24.2-calendar-events.md`
- [x] `5.24.3` Cài đặt thư mục lịch `.ics` (2026-12-03) → `docs/5.24.3-calendar-settings.md`
- [x] `5.25` Thống kê thời gian dùng ứng dụng (2026-12-03) → `docs/5.25-app-usage.md`
- [x] `5.26` Tạo mã QR / mã vạch (Công cụ nhanh) (2026-12-03) → `docs/5.26-qr-barcode.md`
- [x] `5.27` Cài đặt: thu gọn / mở rộng nhóm thanh bên và mục trong trang (2026-12-03) → `docs/5.27-settings-collapse.md`
- [x] `5.22.1` Ổ USB / thẻ nhớ trong Bảng hệ thống (2026-12-04) → `docs/5.22.1-removable-drives.md`
- [x] `5.22.2` Thông báo khi cắm ổ (2026-12-04) → `docs/5.22.2-drive-notice.md`
- [x] `4.13.1` Vòng render basic: "tụt nửa khung" là do cách đo; người dùng xác nhận không giật (2026-12-04) → `docs/4.13.1-basic-loop-frame-drops.md`
- [x] `5.38` Lịch tự sang ngày mới + thêm sự kiện khi bấm ngày (2026-12-04) → `docs/5.38-calendar-today.md`
- [x] `5.34` Bấm ra ngoài ở màn khác cũng đóng Cài đặt / panel (2026-12-04) → `docs/5.34-settings-click-outside.md`
- [x] `5.29` Bảng âm thanh lỗi hiển thị (2026-12-04) → `docs/5.29-audio-panel-layout.md`
- [x] `5.39` Visualiser không về 0 khi hết nguồn phát (2026-12-04) → `docs/5.39-eq-idle-zero.md`
- [x] `5.36` Bảng hệ thống nối vào mép dưới khi chạm đáy (2026-12-04) → `docs/5.36-syspanel-bottom-edge.md`
- [x] `5.31.1` Khớp hình nền với màn khác tỉ lệ (2026-12-04) → `docs/5.31.1-wallpaper-fit.md`
- [x] `5.31.2` Cài đặt chọn cách khớp hình nền (2026-12-04) → `docs/5.31.2-wallpaper-fit-settings.md`
- [x] `5.33` Vòng chờ khi đổi hình nền (2026-12-04) → `docs/5.33-wallpaper-loading.md`
- [x] `5.40` GPU luôn ≥ 30 %: video nền mặc định 30 fps, visualiser giới hạn 30 lần vẽ/s (2026-12-04) → `docs/5.40-gpu-idle.md`
- [x] `5.28` Hiệu năng: chọn nguồn, đồ thị nhiều nguồn, tiến trình rõ cột (2026-12-04) → `docs/5.28-perf-sources.md`
- [x] `5.30` Gộp hẹn giờ nguồn vào tab Hẹn giờ + hẹn vào giờ cụ thể (2026-12-04) → `docs/5.30-timer-merge.md`
- [x] `5.32` Tooltip cho nút biểu tượng (2026-12-04) → `docs/5.32-tooltips.md`
- [x] `5.35` Panel AI: nạp/giải phóng model Ollama, kéo thả ảnh/tệp (2026-12-04) → `docs/5.35-ai-models-drop.md`
- [x] `5.37` Chế độ sáng: tương phản WCAG AA, kính đục, widget desktop (2026-12-04) → `docs/5.37-light-mode.md`
- [x] `4.16` Sửa lỗi audit lần 3 (shell) — HIGH, MEDIUM, LOW xong 2026-12-05 (+ crash GTK khi tắt/bật màn, CPU rảnh 3 % → 1 %) → `docs/4.16-audit3-fixes.md`, `docs/4.16.2-audit3-low.md`
- [x] `4.17` Cảnh báo QML lúc shell tắt — 0 dòng sau 12 lần `qs kill` (2026-12-05) → `docs/4.17-teardown-warnings.md`
- [x] `5.0` Tính năng mới + yêu cầu 2026-12-04 (xong 2026-12-05) → `docs/5.0-feature-ideas.md`
- [x] `5.41` Kiểu hiệu ứng mở/đóng cửa sổ (bật từ đáy, mờ dần, phóng, trượt, nảy, rèm) qua custom-shader niri (2026-12-05) → `docs/5.41-window-open-close-effects.md`
- [x] `4.18` Lỗi sau cài sạch: cửa sổ mở từ Cài đặt nằm dưới Cài đặt (2026-12-05) → `docs/4.18-clean-install-fixes.md`
- [x] `4.19.1` Audit lần 4 — shell MEDIUM (2026-12-05) → `docs/4.19.1-audit4-medium.md`
- [x] `4.19.2` Audit lần 4 — shell LOW (2026-12-05; 3 việc sang `4.20`) → `docs/4.19.2-audit4-low.md`
- [x] `4.19` Sửa lỗi audit lần 4 — shell CRITICAL/HIGH + việc chung (git-guard, định danh) (2026-12-05; lịch sử git → `4.3.1`) → `docs/4.19-audit4-fixes.md`
- [x] `4.20` `LOW` Tái cấu trúc sau audit 4: Process lệnh thiếu vẫn kết thúc, gom trùng lặp, ô Settings cho mọi khoá đọc (2026-12-06) → `docs/4.20-audit4-refactors.md`
- [x] `4.21` `MEDIUM` CI hằng tuần chạy shell với Quickshell master (cage headless) — lần đầu trên GitHub xanh (2026-12-06) → `docs/4.21-ci-quickshell-git.md`
- [x] `4.22` `HIGH` Sửa lỗi từ đợt khảo sát 2026-12-05: web-read giữ chặn DNS rebinding khi có proxy, preset danh sách cho phép, lệnh test Node 22, helper root chỉ chép tệp thường (2026-12-06) → `docs/4.22-survey-fixes.md`
- [x] `5.42` Ghi lại liên tục (replay buffer gpu-screen-recorder) — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.42-replay-buffer.md`
- [x] `5.43` Mô-đun bar tuỳ biến (icon + kết quả lệnh, không vào preset) — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.43-custom-bar-modules.md`
- [x] `5.44` Dịch nhanh trong launcher qua AI (`!`, không dùng agent CLI, tin nhắn untrusted) — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.44-quick-translate.md`
- [x] `5.45` Ô tick trong Ghi chú + Pomodoro trên bộ hẹn giờ — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.45-todos-pomodoro.md`
- [x] `5.46` Giờ yên lặng: Không làm phiền theo khung giờ mỗi ngày, một timer tới mốc kế tiếp — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.46-quiet-hours.md`
- [x] `5.47` Đèn nền bàn phím laptop: phím + OSD qua brightnessctl — mã + test, laptop thật chưa kiểm chứng (2026-12-06) → `docs/5.47-kbd-backlight.md`
- [x] `5.48` Giới hạn sạc pin laptop qua UPower EnableChargeThreshold (không helper root) — mã + test, laptop thật chưa kiểm chứng (2026-12-06) → `docs/5.48-charge-limit.md`
- [x] `5.49` Đồng hồ thế giới: tooltip đồng hồ bar, múi giờ hỏi tzdata lúc rê chuột — mã + test, chạy thật chưa kiểm chứng (2026-12-06) → `docs/5.49-world-clock.md`
- [x] `4.23` Rule trả lời theo ngôn ngữ tin nhắn + tài liệu ba bản đồng bộ (test `translations`), cả hai repo (2026-12-06) → `docs/4.23-three-languages.md`
- [x] `4.24` Shell tự báo khi Quickshell không phải bản 0.3 (Cài đặt → Giới thiệu + thông báo) (2026-12-06) → `docs/4.24-quickshell-version.md`
- [x] `4.25` `HIGH` Sửa lỗi audit lần 5 — shell + việc chung (helper root, màn hình, cài từ gói, git-guard/email/PR) → `docs/4.25-audit5-fixes.md`
- [x] `4.25.1` `MEDIUM` Sửa lỗi audit lần 5 — shell MEDIUM/LOW: git-guard `reference-transaction`, hồ sơ màn hình hai màn giống hệt, ảnh README không lộ ứng dụng/số đo, nhật ký 4.3 tách riêng (2026-12-07) → `docs/4.25.1-audit5-medium-low.md`
- [x] `4.30` `HIGH` Sửa lỗi audit lần 6 — shell + việc chung (lọc markdown AI, setting/hình nền theo màn khi rút màn, email trong lịch sử) (2026-12-10: test fail trước; `dev/md-remote-check.sh`; shell thật log 0 cảnh báo) → `docs/4.30-audit6-fixes.md`
- [x] `4.26` `LOW` Cảnh báo `qt.svg.draw` khi mở launcher: `IconImage` có kích thước ngay lúc tạo, không còn vẽ SVG ≥4096 px (2026-12-07) → `docs/4.26-svg-buffer-warning.md`
- [x] `4.27` `LOW` Thông báo của `scripts/install.sh` (+ `link.sh`, `niri-include.sh`) theo ngôn ngữ giao diện: `scripts/i18n.sh` + bảng `install-i18n.tsv`, bộ cài dot tiếng Anh/Trung → log tiếng Anh/Trung (2026-12-07) → `docs/4.27-install-sh-i18n.md`
- [x] `5.53` Bật/tắt nguyên tính năng lớn (AI, Bảng điều khiển, Công cụ nhanh, Bảng phím tắt): tắt = không tạo — số đo chờ audit 5 (2026-12-06) → `docs/5.53-feature-toggles.md`
- [x] `5.54` Chế độ Tập trung: Không làm phiền + ẩn bar/dock + Pomodoro, trả lại khi tắt, nhường nhau với chế độ game (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.54-focus-mode.md`
- [x] `5.55` Tự bật chế độ game (toàn màn hình / danh sách app), chỉ tắt cái nó bật, không bật lại khi người dùng vừa tắt (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.55-auto-game-mode.md`
- [x] `5.56` Bảng lệnh trong launcher `>`: 15 hành động niri (danh sách trắng, kèm phím) + mọi mục Cài đặt (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.56-command-palette.md`
- [x] `5.57` Clipboard: watcher bỏ qua mục trình quản lý mật khẩu đánh dấu (`CLIPBOARD_STATE=sensitive`) + ghim văn bản (`Ctrl+P`, tệp 0600) (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.57-clipboard-secrets-pin.md`
- [x] `5.58` Thông báo: trả lời ngay trên popup (inline reply), popup giữ nguyên khi đang gõ (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.58-notif-inline-reply.md`
- [x] `5.59` Trợ năng: giảm chuyển động (hiệu ứng tức thì, dừng chuyển động trang trí + hiệu ứng niri) + tương phản cao (chữ 7:1, bỏ kính mờ) (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.59-reduce-motion-contrast.md`
- [x] `5.60` Bản đồ cột workspace cuộn trên bar: kiểu chỉ báo **Cột** (cột thật theo tỉ lệ, cột focus sáng, bấm/cuộn đổi cột; dữ liệu từ event stream, không poll) (2026-12-09, kiểm thật trên máy 2026-12-09) → `docs/5.60-niri-column-map.md`
- [x] `5.59.1` Thời lượng hiệu ứng cố định → theo `Theme.animScale` / `Theme.calm`; test cấm số trần và tên trần (2026-12-09) → `docs/5.59.1-fixed-anim-durations.md`
- [x] `5.61` Bộ icon mặc định Tela-circle-dark + Tela-circle-dracula (gói bắt buộc; áp một lần, không đè lựa chọn có sẵn) (2026-12-09) → `docs/5.61-default-icons.md`
- [x] `5.62` Kho emoji đầy đủ: 3944 emoji Unicode 17.0 (cờ, màu da, keycap, ZWJ) (2026-12-09) → `docs/5.62-full-emoji.md`
- [x] `5.63` Tab AI hết nhấp nháy khi trả lời dài: khối giữ nguyên khi đổ chữ (1656 → 29 khối) (2026-12-09) → `docs/5.63-ai-stream-flicker.md`
- [x] `5.64` Logo fastfetch: khoá thư mục + tệp tạm theo PID — hai lần tạo cùng lúc từng làm `magick` hỏng (2026-12-09) → `docs/5.64-orbit-logo-magick.md`
- [x] `5.65` Một trình chỉnh widget chung cho desktop và màn khoá (`EditSurface` + `lib/widgetedit.js`; màn khoá có lưới, bắt lưới, Esc/Delete, bảng thêm theo nhóm) (2026-12-09) → `docs/5.65-shared-widget-editor.md`
- [x] `5.66` Lỗi tìm thấy khi rà logic trùng: `đ` trong tìm theme, theo dõi ổ đĩa không còn tắt hẳn, tệp tạm theo PID (usage, ics, autostart), clipboard chạy lại giãn dần (2026-12-09) → `docs/5.66-dup-audit-bugs.md`
- [x] `5.67` Gom cửa sổ drawer / hộp thoại (`DrawerWindow`), ô nhập (`InputPill`), dòng menu (`MenuRow`) dùng chung — 12 cửa sổ, 3 ô nhập, 4 menu (2026-12-09) → `docs/5.67-shared-windows.md`
- [x] `5.68` Gom điều khiển Settings (`CfgSwitch`/`CfgSlider`, `KindRow`, `OptionField`) và mẫu tiến trình service (`Hold`, `restartPlan`, `RerunProcess`) — NightLight hết tắt hẳn sau 5 lần sập (2026-12-09) → `docs/5.68-shared-settings-services.md`
- [x] `5.69` Gom hàm tiện ích: một tên app cho mọi thông báo (`Proc.notifyArgv`), `scripts/lib.sh` (khung video có đường lui ffmpeg, ghi tệp 0644), `Proc.haveArgv` (2026-12-09) → `docs/5.69-shared-helpers.md`
- [x] `5.70` Helper chạy root: giữ hai bản `copy_as_caller` độc lập, test buộc giống từng byte — không cài thêm tệp root (2026-12-09) → `docs/5.70-root-helper-lib.md`
- [x] `5.71` Mép xiên răng cưa ở thẻ hình nền: `components/SkewClip.qml` (`CurveRenderer` + `fillItem`, không cắt stencil), test chặn `clip` + xiên, `dev/aa-measure.sh` (6 % → 31–35 %) (2026-12-09) → `docs/5.71-skewed-card-aa.md`
- [x] `5.72` Game HUD thay MangoHud: Vulkan layer đo FPS (`native/fps-layer`), bảng của sell trên lớp Overlay, trang Settings; khớp MangoHud (AVG / 1 % / 0.1 % low lệch < 1 FPS), chạy với Proton; repo dot bỏ MangoHud + goverlay (2026-12-10) → `docs/5.72-game-hud.md`
- [x] `5.73` Game HUD — các điểm nhỏ sau rà cuối 5.72: bảng của layer tự lớn, tra hàm đúng instance, nhịp nhanh của HUD đọc riêng, một bộ nghe mỗi socket, không cảnh báo khi nạp lại (2026-12-10) → `docs/5.73-game-hud-followups.md`
- [x] `5.74` AI: Codex CLI chạy đúng với Codex 0.177 — chế độ → hộp cát, ảnh `--image`, model từ cache của Codex, mức low…max, lỗi API rõ; repo dot thêm module Codex (nhóm AI) (2026-12-12) → `docs/5.74-ai-codex.md`
- [x] `5.75` Quay màn hình: tạm dừng / quay tiếp (gpu-screen-recorder, SIGUSR2), huỷ bản ghi; bảng hệ thống, nút trên bar, IPC, phím `Mod+Ctrl+Shift+R` (2026-12-14, chưa kiểm chứng trên máy thật) → `docs/5.75-record-pause.md`
- [x] `5.76` Chia sẻ màn hình: menu từ chip riêng tư trên bar đổi nguồn screencast động của niri (cửa sổ đang chọn / cửa sổ khác / màn / tạm ẩn), dừng cast PipeWire (2026-12-14, chưa kiểm chứng trên máy thật) → `docs/5.76-dynamic-cast.md`
- [x] `5.77` Thông báo: nút "Chép mã" khi có mã 2FA / OTP (Anh / Việt / Trung), chép kèm cờ nhạy cảm để lịch sử clipboard bỏ qua; có cả trong lịch sử thông báo (2026-12-14, chưa kiểm chứng trên máy thật) → `docs/5.77-notif-otp-copy.md`
- [x] `5.78` Nhạc: chọn trình phát khi có nhiều MPRIS (trước / sau, bấm "qua …" trên thẻ), ghim trình ưu tiên `media.pinnedPlayer`, IPC `media nextPlayer|prevPlayer|pinPlayer` (2026-12-14, chưa kiểm chứng trên máy thật) → `docs/5.78-media-player-pick.md`
- [x] `5.50` Hồ sơ màn hình theo bộ màn đang cắm, tự áp khi cắm/rút (niri IPC, luôn còn một màn bật) — phiên thật OK, dock thật chưa kiểm chứng (2026-12-06) → `docs/5.50-display-profiles.md`
- [x] `5.51` Theo Quickshell mới: cùng mã chạy trên 0.3.2 và `quickshell-git` (bọc `//@ if hasVersion`), CI hai bản xanh, chạy thật trên `master` (2026-12-06) → `docs/5.51-quickshell-compat.md`
- [x] `5.52` Gói AUR `hoangducdt-sell-git` (PKGBUILD sinh từ danh sách gói, namcap 0 lỗi, chạy thật từ `/usr/share`) + README "Chỉ cài shell" (2026-12-06) → `docs/5.52-aur-package.md`
- [x] `4.30.1` Sửa lỗi audit lần 6 — shell MEDIUM/LOW (git-guard, KDL, niri lồng, Game HUD, mpvpaper…) (2026-12-10) → `docs/4.30.1-audit6-medium-low.md`
- [x] `4.3` Audit trước release (cả hai repo, quy tắc) — lần 6 (2026-12-10) `NEEDS FIXES` → sửa ở `4.30*`, dot `4.31*` (cả phần R4: 24 module dot, `--repair` thật) → `docs/4.3-pre-release-audit.md` (nhật ký các đợt: `docs/4.3.2-audit-log.md`)
- [x] `4.3.1` Audit lần 5 (sau dot `4.15` + `4.21` + `4.20`; gồm cả đợt cộng đồng: dot `4.18`–`4.21`, shell `4.24`) (lịch sử đã reset, `v1.0.0`, 2026-12-06) → `docs/4.3.1-audit5-and-history-reset.md`
