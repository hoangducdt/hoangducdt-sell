<div align="right">
  <a href="README.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="README.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="README.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Hoàng Đức Sell

[![CI](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml)
![License](https://img.shields.io/badge/license-MIT-green)

> Desktop shell cho **niri** (Wayland), viết bằng **Quickshell** (QML thuần, không plugin C++). Bar,
dock, panel trượt ra dính mép màn hình, widget desktop, màn khoá và màn đăng nhập SDDM cùng một
style; mọi thứ chỉnh bằng giao diện trực quan trong Settings. Giao diện tiếng Việt (kèm English,
中文).

Trang web: <https://hoangducdt.github.io/hoangducdt-sell/vi/>

![Desktop](docs/screenshots/desktop.jpg)

![Mở trình mở ứng dụng, bảng điều khiển, bảng hệ thống](docs/screenshots/demo.gif)

| Dashboard — Media | Trung tâm điều khiển |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.jpg) | ![Control centre](docs/screenshots/control-centre.jpg) |
| **Settings — Bar** | **Settings — Dock** |
| ![Bar](docs/screenshots/settings-bar.jpg) | ![Dock](docs/screenshots/settings-dock.jpg) |

## Tính năng

- **Bar**: 6 kiểu (Nổi, Khung, Phẳng, Kính, Gọn, Dính mép), đặt ở 4 cạnh, tự ẩn; module kéo thả
  giữa các nhóm; rê chuột vào module là mở panel; 7 kiểu workspace (pills, pacman, morph…); mô-đun
  tự tạo (icon + kết quả một lệnh); rê lên đồng hồ xem giờ các múi khác.
- **Dock**: 4 cạnh và cùng các kiểu như bar (bar và dock không chung cạnh — chọn cạnh của bên kia là
  hoán đổi), phóng to icon khi rê, kéo thả để sắp xếp app ghim, đếm cửa sổ.
- **Panel**: dashboard (tổng quan, media với đĩa nhạc + vòng equalizer, lời bài hát, equalizer hệ
  thống, hiệu năng, thời tiết), trung tâm điều khiển (độ sáng, âm thanh từng app, Wi-Fi, Bluetooth,
  thông báo), launcher (ứng dụng, máy tính, lệnh, clipboard, emoji, tệp gần đây, tìm tệp toàn thư mục nhà, dịch nhanh với `!`), AI chat
  (Ollama, Claude Code, Codex CLI, Antigravity CLI), công cụ nhanh (ghi chú có ô tick, hẹn giờ + Pomodoro, mã QR), chọn
  hình nền (ảnh và video), menu nguồn.
- **Widget desktop**: đồng hồ (nhiều kiểu), lịch, tài nguyên (CPU/GPU/VRAM/RAM/nhiều ổ đĩa/mạng —
  mỗi ô một kiểu, kéo thả xếp hàng), thời tiết, nhạc, lời bài hát, visualiser, ghi chú, hẹn giờ, ảnh.
- **Màn khoá + màn đăng nhập SDDM**: dùng chung bộ widget với desktop, chỉnh bằng trình chỉnh toàn
  màn hình (kéo thả, đổi cỡ); nền ảnh/video; PAM (mật khẩu, vân tay qua fprintd), tự khoá khi rảnh / trước khi ngủ.
- **Hệ thống**: màn hình (vị trí, tỉ lệ, tần số; hồ sơ màn hình theo tập màn đang cắm — cắm/rút dock thì tự bật/tắt
  và xếp lại màn, tắt được ở Cài đặt → Màn hình → "Tự áp hồ sơ khi cắm/rút màn"), bàn phím/chuột, phím tắt niri (không đè phím của
  bạn), theme GTK/icon (bộ chính + bộ phụ)/con trỏ với ô xem trước thật, phông chữ, Plymouth, OSD,
  hot corner + điểm giữa cạnh, chụp/quay màn hình + ghi lại liên tục (lưu đoạn vừa qua), polkit, agent
  Bluetooth; giờ yên lặng (tự Không làm phiền theo khung giờ); laptop: đèn nền bàn phím, giới hạn sạc pin.
- **Game HUD** (`Mod+Shift+F12`): bảng FPS + GPU/VRAM/CPU/RAM khi chơi game, FPS đo bằng Vulkan layer
  riêng, tự nhận game Steam lẫn không Steam, không cần launch option. Chương trình không muốn đo: thêm vào danh
  sách ở Cài đặt → Gaming → Game HUD, hoặc đặt `SELL_FPS=0`. Game OpenGL cũng đo được.
- **Âm thanh hiệu ứng**: 5 bộ tự tạo (Êm, Pha lê, Gỗ, Retro, Bong bóng) có nghe thử, hoặc tệp riêng cho
  từng sự kiện.
- **Bớt cho gọn**: Cài đặt → Chung → Tính năng tắt nguyên Trợ lý AI, Bảng điều khiển, Công cụ nhanh, Bảng phím
  tắt (phần đã tắt không được tạo, không tốn bộ nhớ); module bar, widget, dock, OSD… vốn bật/tắt từng món.
- **Chuyển máy**: Cài đặt → Chung → Cấu hình đã lưu xuất toàn bộ cấu hình ra một tệp `~/sell-config-<ngày>.json`
  (API key AI không bao giờ đi kèm; mô-đun bar có lệnh chỉ khi chọn "Kèm lệnh"); nhập tệp có lệnh mới thì shell
  hiện từng lệnh và chỉ chạy khi bạn đồng ý.
- **Thông báo & nhạc**: nút "Chép mã" khi thông báo có mã OTP / 2FA; điều khiển lịch sử thông báo bằng
  bàn phím; chọn trình phát khi có nhiều trình MPRIS, ghim trình ưu tiên; tin Arch mới trong Bảng hệ thống
  khi có gói chờ cập nhật; nhắc trước sự kiện lịch (mặc định 10 phút), có nút mở link họp.
- **Cửa sổ & rảnh**: launcher `#` lọc cửa sổ (`ws:2`, `app:firefox`), đóng / thả nổi / chuyển workspace;
  mũi tên ở mép màn khi còn cột niri ngoài màn (cần niri mới hơn 26.04); mốc tắt màn / ngủ / khoá riêng khi chạy pin; chia sẻ màn
  hình đổi nguồn ngay từ chip trên bar; quản lý vân tay trong Cài đặt.
- **Mạng & ổ đĩa**: OneDrive và Google Drive gắn như thư mục, tải khi mở; đếm dữ liệu mạng theo ngày / tháng có giới hạn,
  đánh dấu mạng tính phí, proxy hệ thống, Wi-Fi ẩn, MAC ngẫu nhiên; báo sớm khi ổ đĩa sắp hỏng.
- **Trợ giúp hằng ngày**: đọc chính tả vào ứng dụng đang dùng (`Mod+Alt+V`), kính lúp (`Mod+Alt+Z`), khử ồn micro,
  hẹn giờ dừng nhạc, trình chiếu một màn sang màn khác, báo khi ứng dụng bị sập, kiểm tra bàn phím / chuột / tay cầm.
- **Màu**: từ hình nền (matugen), bảng màu có sẵn hoặc tự chọn; xuất màu cho kitty, GTK, Qt, niri,
  starship; template màu của bạn cho app bất kỳ (`~/.config/hoangducdt/templates`, có mẫu btop, fuzzel, Vesktop, fzf, Alacritty, foot, Ghostty, WezTerm, nvim, pywal).

## Yêu cầu

- **CachyOS hoặc Arch Linux** (bộ cài dùng `pacman`).
- **niri 26.04 trở lên**.
- **Quickshell 0.3.2 bản trong repo** (`sudo pacman -S quickshell`), hoặc `quickshell-git` (AUR, nhánh chính
  của Quickshell): shell kiểm tra trên cả hai bản hằng tuần; bản git có thể đi trước API, gặp lỗi thì quay về
  bản repo (`sudo pacman -Rdd quickshell-git && sudo pacman -S quickshell`). Bộ cài dotfiles cho chọn lúc cài
  (`QS_BUILD`).
- **paru** cho các gói không có trong repo chính thức (AUR, ví dụ bộ gõ Lotus `fcitx5-lotus-bin`).
  CachyOS: `sudo pacman -S paru`. Thiếu paru thì các gói đó được liệt kê là chưa cài.
- Danh sách gói: `packages/required.txt` (bắt buộc) và `packages/optional.txt` (theo nhóm).

## Cài đặt

Trên CachyOS / Arch đã có niri. Muốn dựng **cả hệ thống** từ CachyOS "No Desktop" thì dùng repo
[Hoàng Đức Dot](https://github.com/hoangducdt/hoangducdt-dot) (bộ cài đồ hoạ, cài luôn shell này).

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell ~/.local/share/hoangducdt-sell
~/.local/share/hoangducdt-sell/scripts/install.sh --dry-run   # xem trước, không đổi gì
~/.local/share/hoangducdt-sell/scripts/install.sh
```

`scripts/install.sh` làm lần lượt:

| Bước | Việc làm |
| --- | --- |
| Gói | `packages/required.txt` + các nhóm chọn trong `packages/optional.txt`. Gói có trong repo cài qua `pacman`, còn lại qua `paru` |
| Trợ giúp hệ thống | chỉ với nhóm `login` hoặc `loginmanager`: chép `sddm-install`, `plymouth-video`, `nm-dns` (DNS chung cho mọi kết nối) `lan-name` (tên card mạng dây) `firewall` (tường lửa ufw) `autologin` (tự đăng nhập) `lid` (gập nắp laptop), `drives` (ổ dữ liệu tự gắn), `docker-dir` (thư mục dữ liệu Docker), `printers` (thêm, đổi tên, bỏ máy in) và `login-ctl` (cài, bật, tắt trình đăng nhập của Sell) vào `/usr/lib/hoangducdt/` (thuộc root) và cài polkit action `org.hoangducdt.sell.policy` |
| Dịch vụ đo công suất CPU | máy có bộ đếm RAPL: chép `/usr/lib/hoangducdt/cpu-power` và `hoangducdt-cpu-power.service`, `.socket` (systemd); chỉ chạy khi Game HUD đang đọc, bằng tài khoản tạm không có quyền; `--uninstall` gỡ cả ba |
| Liên kết | `~/.config/quickshell/hoangducdt` → repo; chạy bằng `~/.config/quickshell/hoangducdt/scripts/run.sh` |
| Tự chạy | ghi `~/.config/niri/sell-autostart.kdl`; thêm 6 dòng `include "sell-*.kdl"` vào `~/.config/niri/config.kdl` (sao lưu trước, kiểm tra bằng `niri validate`, lỗi thì không ghi) |
| Dịch vụ | hỏi trước rồi bật NetworkManager, bluetooth, power-profiles-daemon (bỏ qua NetworkManager khi máy dùng iwd / systemd-networkd, bỏ qua power-profiles-daemon khi có tlp / auto-cpufreq) |

Các nhóm tuỳ chọn (`scripts/install.sh --list groups`):

| Nhóm | Nội dung |
| --- | --- |
| `record` | quay màn hình (wf-recorder, gpu-screen-recorder), quay một vùng (slurp) |
| `mirror` | trình chiếu một màn sang màn khác (wl-mirror) |
| `disks` | Định dạng ổ đĩa kiểu NTFS, btrfs, XFS, F2FS |
| `codes` | mã QR / mã vạch: tạo (zint), quét QR và nhận dạng chữ trên ảnh chụp (zbar, tesseract) |
| `login` | màn đăng nhập SDDM + màn khởi động Plymouth theo theme của shell |
| `loginmanager` | trình đăng nhập riêng của Sell (thử nghiệm, biên dịch trên máy: go, gcc, jq) |
| `voice` | nói thành chữ: tab AI và đọc chính tả vào ứng dụng (whisper.cpp chạy trên máy, wtype để gõ) |
| `input` | bộ gõ tiếng Việt fcitx5 + Lotus (AUR, cần paru) |
| `look` | theme GTK / con trỏ dùng chung với shell |
| `files` | tìm tệp trong launcher `@`: plocate (chỉ mục, nhanh; sau khi cài chạy `sudo updatedb` và bật `plocate-updatedb.timer`) hoặc fd |
| `photos` | trình quản lý tệp: ngày chụp ảnh và xoay ảnh JPEG không mất chất lượng (exiv2, jpegtran) |
| `archives` | trình quản lý tệp: nén, giải nén trong hộp cát (bubblewrap), mở 7z / rar có mật khẩu (7zip) |
| `pdf` | trình xem PDF của Sell (poppler-glib, python-gobject, python-cairo), đọc tệp trong hộp cát (bubblewrap) |
| `torrent` | trình tải của Sell: torrent và magnet (libtorrent-rasterbar) |
| `fingerprint` | mở khoá màn hình bằng vân tay, đăng ký / xoá ngón trong Cài đặt (fprintd, python-gobject) |
| `onedrive` | OneDrive: tệp chỉ tải khi mở, luôn giữ trên máy, giải phóng dung lượng, biểu tượng khay, menu trong trình quản lý tệp (go, fuse3) |
| `gdrive` | Google Drive: như OneDrive (cùng chương trình và gói), Docs / Sheets / Slides mở trong trình duyệt; đăng nhập trong Cài đặt |
| `ed2k` | trình tải của Sell: liên kết tệp eD2k (aMule chạy ngầm) |
| `cliphist` | lịch sử clipboard kiểu cũ: chỉ cần khi giữ lịch sử cũ chưa chuyển sang kho clipboard của Sell |

Tuỳ chọn của `scripts/install.sh`:

| Tuỳ chọn | Việc làm |
| --- | --- |
| `--dry-run` | chỉ in ra những gì sẽ làm |
| `--yes` | không hỏi (mọi câu hỏi trả lời "có") |
| `--groups a,b` / `all` / `none` | chọn nhóm tuỳ chọn, không hỏi từng nhóm |
| `--link-only` | không cài gói, chỉ liên kết và cho niri tự chạy shell |
| `--no-services` | không bật dịch vụ hệ thống |
| `--list required` / `groups` / `<nhóm>` | liệt kê gói |
| `--uninstall` | gỡ (xem [Gỡ / khôi phục](#gỡ--khôi-phục)) |

Sau khi cài, đăng nhập vào niri (hoặc chạy `~/.config/quickshell/hoangducdt/scripts/run.sh` trong phiên niri đang mở).

- Không cần thêm include bằng tay: bộ cài đã thêm đủ 6 fragment `sell-colors.kdl`,
  `sell-outputs.kdl`, `sell-input.kdl`, `sell-layout.kdl`, `sell-binds.kdl`, `sell-autostart.kdl`.
  Nếu thiếu, trang Settings tương ứng hiện nút "Tự thêm include".
- Màu: shell tự tạo `sell-theme.conf` (kitty), `sell.css` (GTK), `sell-colors.kdl` (niri), bảng màu
  Qt, và **thêm một dòng** `include sell-theme.conf` vào `kitty.conf`, `@import url("sell.css");` vào
  `gtk.css`, dòng `STARSHIP_CONFIG` vào `config.fish` (chỉ khi dòng đó chưa có). Mọi lần ghi đi qua
  `scripts/app-cfg-write.sh`, có bản sao lưu. Tắt từng mục ở Settings (khoá `appearance.export.*`).
- Màn đăng nhập / khởi động: cài nhóm `login` (`scripts/install.sh --groups login`), rồi Settings →
  Đăng nhập → Chỉnh widget / Áp dụng. Bước cần quyền root chạy helper trong `/usr/lib/hoangducdt`
  qua `pkexec` (hỏi mật khẩu).

### Ghép vào cấu hình niri có sẵn

Bộ cài không sửa phần cấu hình của bạn: nó chỉ thêm 6 dòng `include "sell-*.kdl"` ở **cuối** `~/.config/niri/config.kdl`
(sao lưu trước, kiểm bằng `niri validate`), và các tệp `sell-*.kdl` lúc đầu rỗng.

- **Phím tắt:** `sell-binds.kdl` được sinh từ `niri/sell.kdl` và **bỏ những phím bạn đã tự gán**, nên không
  trùng với phím của bạn. Một phím có ở hai tệp include thì niri dùng phím ở tệp đứng sau; trùng phím trong
  cùng một tệp thì niri báo lỗi cấu hình.
- **Bố cục, bàn phím & chuột, màn hình, màu:** chỉ khi bạn đổi ở Cài đặt, shell mới ghi vào `sell-layout.kdl`,
  `sell-input.kdl`, `sell-outputs.kdl`, `sell-colors.kdl`. Đừng đặt cùng một giá trị ở cả `config.kdl` và tệp
  `sell-*.kdl`: muốn giữ giá trị của mình thì không chỉnh mục đó ở Cài đặt (hoặc xoá dòng đó khỏi tệp `sell-*.kdl`).
- **Tự chạy:** `sell-autostart.kdl` chạy shell; bar / thông báo / khoá màn khác đang tự chạy trong `config.kdl`
  thì tắt chúng để khỏi chạy hai cái cùng lúc.
- Gỡ: `scripts/install.sh --uninstall` bỏ các dòng include (và dòng chú thích đi kèm); `config.kdl` về như trước.

### Chỉ cài shell từ gói AUR (không dùng dot)

Gói `hoangducdt-sell-bin` (theo bản phát hành) mang sẵn `sell-files`, `sell-clip`, `sell-get`, `sell-night`, `sell-drive` dựng trên GitHub Actions
cho x86_64 và aarch64, nên không tải `go`; PKGBUILD của nó đính kèm mỗi bản phát hành trên GitHub. Gói
`hoangducdt-sell-git` (theo nhánh `main`) dựng các binary đó trên máy lúc đóng gói (`go` chỉ là `makedepends`, gỡ được
sau đó). Cả hai đặt shell vào `/usr/share/hoangducdt-sell`, gói bắt buộc là phụ thuộc, nhóm tuỳ chọn là `optdepends`. PKGBUILD nằm trong repo (`packaging/aur/`, sinh bằng
`node scripts/gen-aur.js`) — chưa đăng lên AUR thì build tay:

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell /tmp/sell && cd /tmp/sell/packaging/aur
makepkg -si                 # build + cài (kéo các phụ thuộc)
hoangducdt-sell-setup       # mỗi người dùng một lần: liên kết ~/.config/quickshell/hoangducdt, tự chạy trong niri, dịch vụ
hoangducdt-sell-setup --groups onedrive   # (tuỳ chọn) OneDrive: cài fuse3; sell-drive có sẵn trong gói
```

Gói `-bin` khi chưa lên AUR: tải `PKGBUILD-hoangducdt-sell-bin` ở trang bản phát hành trên GitHub, lưu thành
`PKGBUILD` trong một thư mục trống rồi chạy `makepkg -si` ở đó (không cần `go`).

Cập nhật cùng hệ thống (`paru -Syu` khi gói đã lên AUR, hoặc `makepkg -si` lại). Bản cài từ gói không có git
nên "Có gì mới" ở Cài đặt → Giới thiệu không hiện.

## Phím tắt

Phím của shell nằm ở `niri/sell.kdl`; shell tự sinh `~/.config/niri/sell-binds.kdl` từ đó.
**Phím bạn đã gán trong cấu hình niri được giữ nguyên** — shell chỉ lấy phím còn trống (hoặc phím
đang chạy một chương trình không còn cài). Settings → Phím tắt liệt kê phím nào đã dùng, phím nào bị
bỏ qua và vì sao.

| Phím | Việc |
| --- | --- |
| Mod+Space | Launcher (`=` máy tính, `>` lệnh, `;` clipboard, `:` emoji, `*` tệp gần đây, `@` tìm tệp, `#` cửa sổ đang mở, `~` hình nền, `?` tìm web, `!` dịch nhanh, `+` cài gói, `%` lịch & việc cần làm, `&` đoạn văn mẫu) |
| Mod+V | Lịch sử clipboard |
| Mod+S | Bảng hệ thống (âm thanh, mạng…) |
| Mod+D | Dashboard |
| Mod+A | Công cụ nhanh |
| Mod+I | AI chat |
| Mod+, | Settings |
| Mod+Shift+Return | Chọn hình nền |
| Mod+Shift+Q | Menu nguồn (khoá, đăng xuất, tắt máy…) |
| Mod+Alt+V | Đọc chính tả: nói, chữ gõ vào cửa sổ đang dùng (Esc hoặc nhấn lại để dừng) |
| Mod+Shift+N | Bật/tắt Không làm phiền |
| Mod+Shift+F12 | Bật/tắt bảng thông số game (Game HUD) |
| Mod+Ctrl+R | Nạp lại shell (QML; sau khi cập nhật hãy khởi động lại hẳn) |
| Mod+/ | Bảng phím tắt |
| Mod+Alt+L | Khoá màn hình |
| Mod+Alt+S | Bật / tắt trình đọc màn hình Orca |
| Mod+Alt+Z | Kính lúp trên ảnh màn hình đóng băng |
| Mod+Alt+Return | Terminal tại thư mục của cửa sổ đang dùng |
| Print / Ctrl+Print / Alt+Print | Chụp vùng / màn hình / cửa sổ |
| Mod+Shift+R / Mod+Alt+R | Quay màn hình (bắt đầu/dừng) / quay một vùng |
| Mod+Shift+Alt+R | Lưu đoạn vừa qua (ghi lại liên tục, Cài đặt → Chung) |
| Mod+Ctrl+Alt+R | Tạm dừng / quay tiếp bản ghi màn hình (gpu-screen-recorder) |
| Alt+Tab / Alt+Shift+Tab | Chuyển cửa sổ (tới / lùi) |
| Phím âm lượng, micro, media, độ sáng | Âm lượng, tắt tiếng, phát/tạm dừng, bài trước/sau, độ sáng (cả khi màn hình đang khoá) |

Cấu hình mặc định của niri đã gán sẵn một số phím trùng: `Mod+D` (fuzzel), `Mod+V`, `Mod+I`,
`Mod+,`, `Mod+Shift+R`, `Mod+Ctrl+R`, `Print`, `Ctrl+Print`, `Alt+Print`, `Mod+Alt+L` (swaylock). Các phím đó vẫn là của
niri cho tới khi bạn xoá hoặc đổi dòng tương ứng trong `~/.config/niri/config.kdl` (riêng `Mod+D`
được nhường cho shell khi fuzzel chưa cài). Khoá màn hình: `Mod+Alt+L` khi bạn đã bỏ dòng swaylock đó (luôn có trong menu nguồn,
hoặc `qs -c hoangducdt ipc call lock lock`).

Máy cài bằng hoangducdt-dot: tệp phím của nó cũng giữ `Mod+Shift+R`, `Mod+,` và `Mod+Ctrl+R` cho niri (gộp cửa sổ vào cột, đổi cỡ cột / cửa sổ), nên bật quay màn hình, mở Cài đặt và nạp lại shell dùng nút trên bar, Bảng hệ thống hoặc IPC.

## Điều khiển từ dòng lệnh (IPC)

```sh
qs -c hoangducdt ipc show                                  # mọi lệnh
qs -c hoangducdt ipc call shell settingsPage "Màn hình"    # mở một trang Settings
qs -c hoangducdt ipc call lock lock                        # khoá màn hình
qs -c hoangducdt ipc call lock edit                        # chỉnh widget màn khoá / đăng nhập
qs -c hoangducdt ipc call wallpaper set ~/Pictures/a.jpg
qs -c hoangducdt ipc call config set bar.position '"left"'
qs -c hoangducdt ipc call notifs activateLatest            # cũng: dismissLatest, copyCode (thông báo mới nhất)
qs -c hoangducdt ipc call notifs action 2                  # nút thứ 2 của popup mới nhất (số hiện trên nút)
qs -c hoangducdt ipc call media nextPlayer                 # cũng: prevPlayer, pinPlayer (trình phát nhạc)
qs -c hoangducdt ipc call config set desktop.widgets " $(jq -c '.desktop.widgets' file.json)"   # JSON một đối số; danh sách cần dấu cách đầu (qs tách đối số bắt đầu bằng [)
```

## Cấu hình và dữ liệu

| Đường dẫn | Nội dung |
| --- | --- |
| `~/.config/hoangducdt/config.json` | cấu hình (tự nạp lại khi sửa; giá trị mặc định ở `lib/defaults.js`) |
| `~/.local/state/hoangducdt/` | trạng thái (hình nền, lịch sử AI…) |
| `~/.local/state/hoangducdt/niri-backups/` | bản sao lưu `config.kdl` trước mỗi lần shell sửa |
| `~/.local/state/hoangducdt/cfg-backups/` | bản sao lưu `kitty.conf`, `gtk.css`, `config.fish`, `starship.toml`, cấu hình Claude Code trước mỗi lần shell sửa |
| `~/.local/state/hoangducdt/template-backups/` | tệp ở đường ra của template màu mà shell chưa từng ghi, sao lưu trước khi ghi đè lần đầu |
| `~/.cache/hoangducdt/` | cache (ảnh thu nhỏ, hình nền đã thu nhỏ, bản xem trước…), xoá được |
| `~/.config/niri/sell-*.kdl` | các fragment niri shell sinh ra |

Khoá API của nhà cung cấp AI được giữ trong keyring (Secret Service, `gnome-keyring`), không nằm
trong `config.json`.

## Cập nhật

```sh
git -C ~/.local/share/hoangducdt-sell pull --ff-only
~/.local/share/hoangducdt-sell/scripts/install.sh   # khi bản mới cần thêm gói; chạy lại an toàn
```

Shell tự nạp lại khi file thay đổi. Nếu đã cài nhóm `login`, chạy lại
`scripts/install.sh --groups login` để cập nhật bản sao helper trong `/usr/lib/hoangducdt`.

## Gỡ / khôi phục

```sh
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall --dry-run   # xem trước
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall
```

`--uninstall` bỏ symlink `~/.config/quickshell/hoangducdt`, mọi dòng `include "sell-*.kdl"` trong
`config.kdl` (sao lưu + kiểm tra hợp lệ) và các dòng shell đã thêm vào `kitty.conf`, `gtk.css`,
`config.fish`, và xoá các tệp template màu đã tạo (trừ tệp bạn đã sửa sau đó). Nó **không** gỡ gói và giữ nguyên dữ liệu ở `~/.config/hoangducdt`,
`~/.local/state/hoangducdt`. Nếu bạn đã đặt tự đăng nhập, nắp máy, DNS riêng hay tên card mạng dây trong shell, nó hỏi rồi mới bỏ các thiết lập đó (cần sudo; `--yes`: bỏ luôn).
Docker tự động (sao lưu, tự cập nhật, theo dõi) được tắt và gỡ. Nếu đã chuyển thư mục dữ liệu Docker, các unit `var-lib-docker.mount`, `var-lib-containerd.mount` ở `/etc/systemd/system` được giữ để Docker chạy tiếp; muốn đưa dữ liệu về `/var/lib` thì bấm "Về mặc định" ở Cài đặt → Docker trước khi gỡ.
Phần còn lại làm tay nếu muốn:

```sh
# màn đăng nhập / khởi động (nếu đã áp dụng)
sudo bash ~/.local/share/hoangducdt-sell/scripts/sddm-install.sh restore
sudo plymouth-set-default-theme -R bgrt
# helper và polkit action của nhóm login
sudo rm -r /usr/lib/hoangducdt /usr/share/polkit-1/actions/org.hoangducdt.sell.policy
# file shell sinh ra
rm ~/.config/niri/sell-*.kdl ~/.config/kitty/sell-theme.conf ~/.config/gtk-3.0/sell.css ~/.config/gtk-4.0/sell.css
```

Muốn lấy lại một file cấu hình như trước khi shell sửa: chép bản cần dùng từ
`~/.local/state/hoangducdt/niri-backups/` hoặc `~/.local/state/hoangducdt/cfg-backups/` về chỗ cũ.

## Xử lý sự cố

### Không thấy bar sau khi đăng nhập

1. Shell có đang chạy không: `qs list`. Chưa chạy thì mở kitty và chạy `~/.config/quickshell/hoangducdt/scripts/run.sh` để
   thấy lỗi ngay trong terminal.
2. Xem log của lần chạy gần nhất: `qs log -c hoangducdt` (thêm `-f` để theo dõi).
3. Log báo lệch phiên bản Qt (Quickshell được build với một bản Qt khác bản đang cài): máy cài bằng
   bộ cài dotfiles tự build lại quickshell ở nền sau mỗi lần cập nhật Qt (xem
   `journalctl -u hoangducdt-quickshell-rebuild`; bản git `quickshell-git` từ AUR thì không tự build lại). Vẫn lệch thì build lại (Cài đặt → Giới thiệu →
   Việc còn lại, hoặc chạy thẳng). Cài lại gói quickshell từ repo **không** sửa được (vẫn bản cũ):

   ```sh
   ~/dotfiles/scripts/rebuild-quickshell.sh
   ```

4. Máy đang có `quickshell-git` và shell lỗi sau một lần cập nhật nó: quay về bản trong repo (xem [Yêu cầu](#yêu-cầu)).
5. niri không tự chạy shell: kiểm tra `~/.config/niri/config.kdl` có `include "sell-autostart.kdl"`
   và `niri validate` không báo lỗi; nếu không có, chạy `scripts/install.sh --link-only`.

### Khác

- Một phím của shell không hoạt động: phím đó đã được gán trong cấu hình niri của bạn — xem
  Settings → Phím tắt.
- Lỗi cú pháp trong `config.json`: shell gửi thông báo kèm dòng lỗi và hiện dải đỏ trong Settings
  (Mở file · Đặt lại mặc định — bản lỗi được giữ thành `config.json.broken-<thời-gian>`).
- Khởi động lại shell: Cài đặt → Giới thiệu → Khởi động lại, hoặc `qs kill -c hoangducdt; ~/.config/quickshell/hoangducdt/scripts/run.sh -n -d -c hoangducdt` (`Mod+Ctrl+R` chỉ nạp lại QML).

## Phát triển

```sh
node --test 'tests/*.test.js'  # logic thuần trong lib/*.js (chạy cả QML lẫn node)
scripts/lint.sh             # qmllint
scripts/dev-nested.sh       # niri lồng trong một cửa sổ, shell chạy bên trong
```

Cấu trúc: `shell.qml` (gốc) · `modules/` (bar, dock, panel, settings, lock, widgets…) ·
`services/` (singleton: âm thanh, mạng, niri, cấu hình…) · `components/` · `lib/` (logic thuần, có
test) · `sddm/hoangducdt/` (theme đăng nhập) · `scripts/` · `packages/`. Bản đồ mã:
[docs/architecture.md](docs/architecture.md); việc đang làm: [ROADMAP.md](ROADMAP.md). Cách đóng
góp: [CONTRIBUTING.md](CONTRIBUTING.md). Hỏi đáp:
[Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions). Báo lỗi bảo mật: [SECURITY.md](SECURITY.md). Quy tắc ứng xử: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Trợ năng: [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Giấy phép

MIT — xem [LICENSE](LICENSE). Ghi công: [CREDITS.md](CREDITS.md).
