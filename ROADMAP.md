<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **QUY TẮC VẬN HÀNH & TIẾT KIỆM TOKEN (BẮT BUỘC CHO AI AGENT):**
>
> 1. **Trạng thái:** `[ ]` = chưa làm / đang làm (ở các mục 1–4). Xong và đã kiểm thử → đánh `[x]` và **chuyển dòng sang `docs/DONE.md`** (không đọc file đó khi làm việc mới); nhật ký trong `docs/X.Y-*.md`.
> 2. **Nguyên tắc chỉ đọc tối thiểu (Strict Context Isolation):** Khi được yêu cầu làm mục `X.Y`, **CHỈ** đọc file spec được liên kết tại mục đó (`docs/X.Y-*.md`) và các file mã nguồn được liệt kê bên trong nó. **TUYỆT ĐỐI KHÔNG** đọc toàn bộ thư mục `docs/` hay các mục không liên quan. Cần tìm file khác: tra `docs/architecture.md` trước.
> 3. **Quy tắc giới hạn kích thước & Chia nhỏ (Atomic Task Rule):**
>    - Mỗi file trong `docs/` chỉ phục vụ **1 mục tiêu duy nhất**, độ dài tối đa **<= 120 dòng và <= 15KB** (hoặc phạm vi tác động **<= 3 file code/config**).
>    - Nếu một mục vượt ngưỡng này khi lập kế hoạch hoặc thực thi, **BẮT BUỘC dừng lại và tách** thành các mục con (`X.Y.1`, `X.Y.2`...) cùng các file `docs/` tương ứng trước khi viết code.
> 4. **Cập nhật sau khi hoàn thành:** Ghi tiến độ/ghi chú kỹ thuật vào file `docs/X.Y-*.md` tương ứng (trạng thái `[x] Đã xong`), đánh `[x]` và chuyển dòng sang `docs/DONE.md`. Mẫu mục mới: `docs/_TEMPLATE.md`.
> 5. **Nhãn `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** cạnh một mục = mức độ theo `docs/4.3-pre-release-audit.md`; làm từ cao xuống thấp.
> 6. **Việc nhiều bước/nhiều phiên:** tệp mục có phần **"▶ LÀM TIẾP TỪ ĐÂY"** (đã xong, đang dở, tiến trình đang chạy, lệnh bước kế) — cập nhật mỗi lần commit và trước khi dừng. Không đánh lại số mục cũ; việc phát sinh ghi vào tệp của chính mục đó. Quy tắc chung đầy đủ: `AGENTS.md`.

---

## 1. Kiến trúc lõi & Cài đặt (Shell / Installer)

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 3. Giao diện Quickshell (Shell UI & Modules)

- *(đã xong: `docs/DONE.md`; đợt 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`–`5.90`, 2026-12-15 `5.91`–`5.95` (kiểm thật 2026-12-15; `5.76`, `5.79`, `5.84`, `5.87`, `5.90`, `5.91` cần phần cứng / niri mới / SDDM, chưa kiểm), kiểm thật trên máy 2026-12-09/10)*

## 4. Tối ưu & Kiểm định trước Release

- *(đã xong: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.md`)*

## 5. Tính năng mới từ khảo sát shell Wayland (2026-12-15)

> 136 mục chọn từ 230 tính năng các shell Wayland khác có mà shell này chưa có; 5 reviewer độc lập (UX · kiến trúc · hiệu năng · bảo mật · sản phẩm) chấm 0–5 mỗi người, tổng tối đa 25. Làm từ hạng A xuống, trong hạng theo thứ tự số. Tệp mục `docs/6.N-*.md` tạo từ `docs/_TEMPLATE.md` khi bắt đầu làm mục đó, rồi thêm liên kết vào dòng.

### Hạng A — nên làm trước (17–22 điểm)

- [ ] `6.1` Tự đổi sáng/tối theo giờ hoặc mặt trời mọc/lặn
- [ ] `6.2` Caffeine hẹn giờ + tự bật theo app + đếm ngược trên chip
- [ ] `6.3` Dock/taskbar làm nổi nút khi cửa sổ cần chú ý (urgent) + thông báo "đã sẵn sàng"
- [ ] `6.4` Chế độ riêng tư: tạm ngưng ghi lịch sử clipboard
- [ ] `6.5` Lịch: số tuần ISO, ngày lễ theo quốc gia, âm lịch, dạng năm
- [ ] `6.6` Taskbar đầy đủ trên bar
- [ ] `6.7` DND đặt trước nhanh: 15 phút / 1 giờ / đến sáng
- [ ] `6.8` Cổng Wi-Fi bắt buộc (captive portal) → thông báo + mở trình duyệt
- [ ] `6.9` QR chia sẻ Wi-Fi mạng đang dùng + xem mật khẩu đã lưu
- [ ] `6.10` Mở app, có rồi thì nhảy tới, lặp thì chu kỳ qua cửa sổ cùng app
- [ ] `6.11` Đổi tiền tệ / tỉ giá trong launcher (`100 usd to vnd`)
- [ ] `6.12` Chế độ dmenu: đưa danh sách từ stdin vào launcher, trả lựa chọn
- [ ] `6.13` Menu nguồn mở rộng: ngủ đông, ngủ lai, khởi động vào firmware UEFI, khởi động lại vào mục boot (BootNext)
- [ ] `6.14` Báo thức theo giờ cụ thể, lặp theo thứ trong tuần, tiếng chuông
- [ ] `6.15` Xuất màu cho thêm app: Firefox/Zen, VSCode, Discord, nvim, WezTerm/Alacritty/Foot/Ghostty, Pywal

### Hạng B — đáng làm (14–16 điểm)

- [ ] `6.16` Chip systemd inhibitor + danh sách app đang chặn ngủ/khoá (nút bỏ chặn)
- [ ] `6.17` Màn khoá: chỉ báo bố cục bàn phím, Caps, pin
- [ ] `6.18` Tooltip mạng chi tiết (SSID, BSSID, tần số, IP, gateway, netmask, cường độ)
- [ ] `6.19` Tray: ignore-list, thứ tự, icon tuỳ chỉnh, ẩn/ghim từng mục, show-passive, overflow
- [ ] `6.20` Chip chuông thông báo trên bar (số thông báo + DND, chuột phải đổi)
- [ ] `6.21` Nhắc nghỉ mắt/vận động (20-20-20, đứng dậy, uống nước) + chế độ nghỉ phủ màn
- [ ] `6.22` Đồng hồ bấm giờ (stopwatch) có vòng (lap)
- [ ] `6.23` Chọn nhiều ứng dụng mặc định: PDF, nhạc, soạn văn bản, MIME tuỳ ý
- [ ] `6.24` Lịch từ xa qua URL `.ics` (Google/Outlook/Nextcloud) đồng bộ định kỳ, tô màu từng nguồn
- [ ] `6.25` Scratchpad / drop-down terminal
- [ ] `6.26` Loại trừ theo app đang focus
- [ ] `6.27` VPN nhiều hồ sơ: nhập WireGuard/OpenVPN, chọn, proxy hệ thống, DNS riêng
- [ ] `6.28` Thùng rác: số mục, mở, đổ, khôi phục, tự đổ sau N ngày
- [ ] `6.29` KDE Connect / GSConnect: trạng thái điện thoại, pin, danh sách thiết bị ghép đôi
- [ ] `6.30` Menu Trợ năng nhanh gộp + chữ lớn toàn hệ thống (text scaling GTK/Qt)
- [ ] `6.31` Mô-đun tuỳ biến trả JSON {text, alt, tooltip, class, percentage}
- [ ] `6.32` Lưu/khôi phục phiên: cửa sổ + workspace + lệnh mở
- [ ] `6.33` Cập nhật hệ thống chạy ngay trong shell (log trực tiếp) + quản lý phần mềm đã cài/Flatpak
- [ ] `6.34` Tìm ký tự Unicode/ký hiệu/mũi tên/toán theo tên
- [ ] `6.35` Todo có hạn ("in 5d at 15:00 > task") + đánh dấu ưu tiên + nhắc
- [ ] `6.36` Tiến trình tác vụ trong thông báo (thanh %, huỷ/tạm dừng)
- [ ] `6.37` Chip dung lượng ổ cho nhiều đường dẫn + cảnh báo ổ đầy
- [ ] `6.38` Cửa sổ dính: cửa sổ đi theo qua các workspace (PiP, chat)
- [ ] `6.39` Tìm gói pacman/AUR/Flatpak trong launcher + cài một cú
- [ ] `6.40` Tự xoá lịch sử clipboard theo lịch/lúc khởi động; xuất/nhập lịch sử
- [ ] `6.41` Cảnh báo áp lực bộ nhớ (PSI)

### Hạng C — làm khi rảnh (10–13 điểm)

- [ ] `6.42` Nhóm module dạng ngăn kéo tổng quát (bấm hoặc rê để mở, mặc định mở)
- [ ] `6.43` Đồ thị nhỏ (sparkline line/bar/gauge) trên bar cho CPU/RAM/swap/mạng/tuỳ biến
- [ ] `6.44` Ngưỡng cảnh báo/nghiêm trọng cho chip
- [ ] `6.45` Tuỳ chọn cuộn cho âm lượng/độ sáng: trần >100 %, scroll-step, ignored-sinks, đảo chiều, hiện dB, min-brightness
- [ ] `6.46` Chip chuyển theme/preset/sáng-tối nhanh
- [ ] `6.47` Bar tự ẩn thông minh theo cửa sổ che
- [ ] `6.48` Lịch/task trong launcher: xem sự kiện, tìm theo tên, đánh dấu task xong
- [ ] `6.49` Launcher: thư mục hay dùng, ổ gắn (`down` → Downloads)
- [ ] `6.50` OSD thêm: touchpad, power profile, DND, workspace, idle inhibit, airplane
- [ ] `6.51` Xem trước theo loại (link, màu, mã tô cú pháp, tệp) + hành động theo mẫu (URL → QR, số điện thoại → gửi)
- [ ] `6.52` Quick Settings: ô bật/tắt tuỳ chọn, sắp xếp được, thêm ô (khoá xoay, định vị, desktop từ xa)
- [ ] `6.53` Trình chỉnh phím tắt niri trong GUI có phát hiện xung đột
- [ ] `6.54` Bàn phím ảo (OSK) trong phiên, chip bật/tắt
- [ ] `6.55` Chọn cổng (port) âm thanh loa/tai nghe + đầu ra riêng từng app
- [ ] `6.56` Hook sự kiện shell chạy lệnh (khởi động, đổi hình nền, khoá, pin, Wi-Fi…) kèm biến môi trường
- [ ] `6.57` Hành động chuột/cuộn/sự kiện cấu hình cho mọi module (bấm trái/phải/giữa, cuộn, khi cập nhật)
- [ ] `6.58` Đổi tên workspace từ bar
- [ ] `6.59` Ảnh bìa nhạc/ảnh trong nội dung thông báo
- [ ] `6.60` Icon/chữ app trong ô workspace
- [ ] `6.61` Cảm biến chi tiết trên bar: quạt RPM, điện áp, nhiệt mainboard/nhiều lõi, chọn cảm biến + ghim
- [ ] `6.62` Menu chuột phải tuỳ biến theo module (danh sách lệnh)
- [ ] `6.63` Bố cục bàn phím theo cửa sổ / theo bàn phím vật lý
- [ ] `6.64` Treo/tiếp tục tiến trình (SIGSTOP/CONT), renice từ menu ngữ cảnh
- [ ] `6.65` Snippets / mở rộng văn bản (chép vào clipboard)
- [ ] `6.66` Bật/tắt và sắp xếp nguồn tìm kiếm (provider); provider do plugin thêm
- [ ] `6.67` Chọn action thứ N bằng bàn phím trên popup
- [ ] `6.68` Quản lý máy in (CUPS): danh sách, hàng đợi, huỷ lệnh, thêm máy in, chip khi có việc in
- [ ] `6.69` Màn khoá: hiệu ứng ô nhập (đổi màu khi sai/Caps/fail-timeout), animation vào/ra, nhãn động
- [ ] `6.70` Giới hạn thời gian dùng app theo ngày + overlay chặn
- [ ] `6.71` Duyệt kho hình nền trực tuyến (Wallhaven, Bing daily, Wikimedia…) + tải
- [ ] `6.72` Picker hình nền lọc theo màu chủ đạo/độ phân giải/yêu thích
- [ ] `6.73` Widget desktop mới: nhãn, nút, sticker, trích dẫn, uptime, RSS, chất lượng không khí (AQI), bản đồ
- [ ] `6.74` Ghim thư mục/tệp + nút lối tắt lệnh tuỳ ý trên dashboard
- [ ] `6.75` Thời tiết: nhiều thành phố, cảnh báo thời tiết, UV, dự báo nhiều ngày
- [ ] `6.76` Hoàn tác toàn cục (undo) cho xoá widget/preset/clipboard/autostart/todo
- [ ] `6.77` Gửi tệp/văn bản/link từ shell sang điện thoại
- [ ] `6.78` Gắn/ngắt ổ mạng & đám mây (SMB/SFTP/WebDAV/rclone) trong bảng hệ thống
- [ ] `6.79` Âm thanh mono (gộp stereo → mono)
- [ ] `6.80` Từ điển / định nghĩa từ (`define`)
- [ ] `6.81` `/kill` theo tên hoặc cổng + `/port`: ai đang nghe cổng nào
- [ ] `6.82` Dung lượng & dọn dẹp: biểu đồ ổ, tệp lớn, dọn cache pacman/journal
- [ ] `6.83` Trang "Giới thiệu máy" gộp + đổi tên máy (hostname)
- [ ] `6.84` Lệnh tuỳ ý theo mốc idle (khi tới mốc, khi trở lại, trước/sau khi ngủ)
- [ ] `6.85` Mật độ giao diện (compact/spacious)
- [ ] `6.86` Dock: thư mục popup, nút thùng rác, nút launcher, nút tràn
- [ ] `6.87` Mô-đun tuỳ biến: làm mới bằng tín hiệu, điều kiện chạy, tự chạy lại, ẩn khi rỗng
- [ ] `6.88` Tuỳ chọn: giới hạn số mục, giữ nội dung khi app nguồn đóng, xác nhận trước khi xoá
- [ ] `6.89` Màn khoá: nền là ảnh chụp màn hình làm mờ
- [ ] `6.90` Gương thông báo điện thoại lên shell (icon thiết bị, gom theo thiết bị)
- [ ] `6.91` Sao lưu/khôi phục cấu hình có phiên bản hoặc tự động bằng lệnh
- [ ] `6.92` Chip số cửa sổ của workspace
- [ ] `6.93` Thanh trượt luôn hiện trên bar (âm lượng, độ sáng, mic, đèn bàn phím)
- [ ] `6.94` Alt-Tab nhiều kiểu (carousel, lưới, compact), MRU, tính cả cửa sổ thu nhỏ
- [ ] `6.95` Nút điều khiển cửa sổ đang focus trên bar (đóng / toàn màn hình / nổi)
- [ ] `6.96` Fuzzy theo Levenshtein khi gõ sai
- [ ] `6.97` Nút hành động cho ảnh clipboard (mở satty/gimp)
- [ ] `6.98` Trang nhật ký lỗi `journalctl` lọc theo mức/dịch vụ
- [ ] `6.99` Điều kiện/playlist đổi hình nền (giờ, bình minh, thời tiết, pin, màn cắm; ANY/ALL) + nền theo giờ trong ngày
- [ ] `6.100` Tìm điện thoại / ping
- [ ] `6.101` Chuyển DNS nhanh (Cloudflare/Google/Quad9/tuỳ ý)
- [ ] `6.102` Bluetooth: chọn codec A2DP (AAC/LDAC/aptX) + gửi tệp OBEX
- [ ] `6.103` Bookmarks trình duyệt (Firefox/Chromium) trong launcher
- [ ] `6.104` Plugin SSH (từ `~/.ssh/config`/known_hosts), keys, chạy trong terminal
- [ ] `6.105` Tìm tệp có xem trước (ảnh/văn bản/PDF), kéo-thả file ra app
- [ ] `6.106` Phím soạn thảo kiểu Emacs trong ô nhập (Ctrl+A/E/W/U/K)
- [ ] `6.107` Thông báo trên màn khoá (hiện/ẩn nội dung, nút trên lock)
- [ ] `6.108` Cập nhật firmware (fwupd)
- [ ] `6.109` Lối tắt nhanh trên desktop (ô app/URL/lệnh)
- [ ] `6.110` Tmux/zellij: liệt kê, nối vào, đổi tên, xoá phiên
- [ ] `6.111` Chạy lệnh shell tự do (`$ cmd`) / chạy trong terminal, nhớ lịch sử
- [ ] `6.112` Dịch vụ định vị (GeoClue) có công tắc + chip khi app dùng vị trí; múi giờ tự động theo vị trí
- [ ] `6.113` Dịch cả màn/vùng bằng OCR, phủ bản dịch lên chỗ cũ (+ tra từ điển/thẻ Anki sau OCR)
- [ ] `6.114` Đo mạng trong game: ping Cloudflare/Google/router, jitter, mất gói
- [ ] `6.115` Bàn công cụ nổi khi chơi (mixer âm lượng, ghi chú, đồng hồ, mute Discord)
- [ ] `6.116` Gom nhóm thông báo theo chủ đề, dismiss-group, cuộn nhóm
- [ ] `6.117` Widget System Monitor tuỳ biến: chọn cảm biến bất kỳ, kiểu hiển thị (đồng hồ/biểu đồ/bảng)
- [ ] `6.118` Ghi chú nhiều tab/tệp, popout thành cửa sổ nổi
- [ ] `6.119` Tay cầm game: ánh xạ nút, hiển thị pin
- [ ] `6.120` Bật/tắt Orca (screen reader) + chỉ báo
- [ ] `6.121` Chip số unit systemd lỗi (system + user)
- [ ] `6.122` In cwd của cửa sổ đang focus (mở terminal tại đây)
- [ ] `6.123` Sửa nội dung + gắn thẻ mục clipboard
- [ ] `6.124` Chuyển người dùng nhanh (switch user) + runner phiên
- [ ] `6.125` Lời bài hát chạy từng dòng trên bar
- [ ] `6.126` Tìm lịch sử lệnh fish/bash/zsh, Enter để chép
- [ ] `6.127` Vùng & định dạng hệ thống (locale: ngày/số/tiền tệ)
- [ ] `6.128` Màn khoá: khoảng ân hạn (grace) không cần mật khẩu ngay sau khi khoá
- [ ] `6.129` Folder View / biểu tượng trên màn hình nền (kéo thả tệp/app/liên kết)
- [ ] `6.130` Cheatsheet có mục tự thêm (section/row tuỳ ý)
- [ ] `6.131` Chia sẻ tệp LAN (tương thích LocalSend)
- [ ] `6.132` Kiểu bar Notch / Dynamic Island
- [ ] `6.133` Mã hoá lịch sử clipboard khi lưu đĩa (Secret Service/gpg)
- [ ] `6.134` Trình chú thích/cắt ảnh chụp tích hợp (mũi tên, hộp, chữ, làm mờ)
- [ ] `6.135` Crosshair overlay (chấm/chữ thập, nhập mã Valorant)
- [ ] `6.136` Xem trước cửa sổ (thumbnail) khi rê icon dock/taskbar/switcher
