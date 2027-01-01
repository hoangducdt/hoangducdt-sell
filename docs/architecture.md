<div align="right">
  <a href="architecture.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="architecture.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="architecture.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Kiến trúc — Hoàng Đức Sell

Bản đồ để tìm file: tra sơ đồ này trước, chỉ mở đúng thư mục/file cần thiết (không quét cả repo).
Nơi dùng shell: bộ cài `hoangducdt-dot` (module `20-sell.sh`). Repo này không phụ thuộc nó: phát triển, test, CI chạy riêng.

## Sơ đồ 1 — Cấu trúc & module chính

```mermaid
mindmap
  root((hoangducdt-sell))
    shell.qml
      ShellRoot nạp mọi panel
      IPC qs ipc call
    modules/
      bar · dock · corners – bar có thanh tác vụ, ngăn kéo mô-đun, chuông thông báo, biểu tượng OneDrive và Google Drive trong khay, mô-đun lệnh tuỳ biến, chỉ báo workspace kiểu Cột – bản đồ cột niri · edgehints: mũi tên cột khuất ở mép màn · đồng hồ thế giới · menu chia sẻ màn: đổi nguồn cast động niri · dock: xem trước cửa sổ khi rê icon
      dashboard · media · network · bluetooth – ghép thiết bị: PairDialog, mã PIN / xác nhận cho BtAgent · hiệu năng: PerfView, PerfSparkline, PerfCores, PerfHardware, PerfServices, PerfProcs
      breaks – phủ màn hình lúc nghỉ, hết giờ dùng app
      launcher – dịch nhanh qua AI, bảng lệnh: hành động niri + mục Cài đặt · switcher · quickactions – hẹn giờ + Pomodoro + bấm giờ + báo thức + giờ nguồn, ghi chú có ô tick, mã QR
      notifications · undo – thanh Hoàn tác · osd · dictation – viên báo đang nghe · osk – bàn phím ảo · tray · outside – bấm màn khác → đóng
      couch – chế độ sofa: menu toàn màn hình cho tay cầm · gamehud – Game HUD: bảng thông số game trên lớp Overlay, xuyên chuột · crosshair – tâm ngắm phủ màn: mã 0;P;…
      apps/ – app có cửa sổ riêng, tiến trình riêng, gốc ở app-tên.qml: view – trình xem ảnh · files – trình quản lý tệp: tab kiểu Windows 11, nói chuyện với sell-files, gói nén ArchiveDialog + PackDialog · edit – trình soạn thảo & so sánh: lib/textbuf.js, lib/editcmds.js, DiffTools.qml 2/3 khung + thư mục + Git, đọc / ghi qua scripts/edit-io.sh · play – trình phát video và nhạc: Engine.qml dùng mpv + lib/playengine.js, chuyển đổi lib/playconvert.js, LAN LanLink.qml, MPRIS qua sell-files mpris · pdf – trình xem PDF: lib/pdf.js, scripts/pdf-worker.py trong hộp cát · get – trình tải xuống: GetWindow, GetChoice, GetRow nói chuyện với sell-get · disks – quản lý ổ đĩa: định dạng, phân vùng, mã hoá, ảnh đĩa
      lock – mật khẩu + vân tay · session · polkit
      desktop · widgets – EditSurface: một trình chỉnh cho desktop + màn khoá · wallpaper · background
      settings/pages – gồm AudioPage: AudioMeterBar, AudioChannelsRow, thu âm, cấu hình thiết bị PipeWire
      ai · syspanel · colorpick · ocrtranslate · magnifier · cheatsheet · annotate – chú thích ảnh chụp
    services/
      Niri · Audio · Network · NetProfiles – IP, DNS, MTU từng hồ sơ dây / Wi-Fi đang dùng, tên card qua helper lan-name · NetUsage – dữ liệu mạng theo ngày, tháng, giới hạn tháng · CloudDrive – một ổ đám mây của Sell: daemon sell-drive qua socket, hai bản OneDriveSell, GoogleDriveSell · OllamaLocal – Ollama trên máy: dịch vụ, model – chỉ khi đã cài · Backup – sao lưu restic định kỳ: lịch, chạy ngay, khôi phục – chỉ khi đã cài · Firewall – tường lửa ufw: bật / tắt, mở cổng qua helper firewall – chỉ khi đã cài · Account – tài khoản: mật khẩu, tên, shell qua passwd / chfn / chsh · Lid – gập nắp laptop qua helper lid, lưu cho bộ cài qua dot-options · DataDrives – ổ dữ liệu tự gắn: /etc/fstab qua helper drives · SteamLibs – thư viện game Steam: libraryfolders.vdf qua app-cfg-write · SysCfg – ngôn ngữ hệ thống, bàn phím console, Secure Boot, dịch vụ hệ thống · VpnExtra – DNS chung mọi kết nối qua helper nm-dns và systemd-resolved, lưu cho bộ cài qua dot-options, proxy theo VPN · Location – công tắc định vị · RemoteDesktop – wayvnc · AutoRotate – tự xoay · NiriBinds – phím tắt người dùng theo tệp · Osk – bàn phím ảo qua wtype · Hooks – lệnh người dùng theo sự kiện · Media · PwLists – danh sách PipeWire chép bằng handler — 4.17
      Equalizer – EQ + âm thanh mono · MicClean – khử ồn micro: micro ảo từ mô-đun WebRTC của PipeWire · Cava · Weather · AutoLocation – vị trí theo IP: thời tiết, múi giờ · OcrTranslate – dịch chữ trên màn: OCR + AI, phủ lên chỗ cũ · Magnifier – kính lúp trên ảnh màn hình đóng băng · Feeds – tin RSS cho widget · AirQuality – chất lượng không khí · MapTiles – ô bản đồ OSM, cache · SysInfo – số máy + lịch sử 1 giờ · Gamepads – tay cầm + pin, trình kiểm tra: trang Gaming · MouseDpi – mức DPI chuột Razer: OSD, trình kiểm tra · Rgb – đèn RGB / ARGB qua OpenRGB · Wol – Wake-on-LAN: ô bảng hệ thống, gửi gói qua socat · Docker – tab Docker của dashboard: container, CPU / RAM, log trực tiếp, giới hạn, image, volume, mạng · DockerStacks – bộ compose: chạy, cập nhật, sửa tệp qua scripts/docker-stack.sh · DockerAuto – việc tự động của Docker: báo lỗi, tự khởi động lại, bản mới, sao lưu qua scripts/docker-auto.sh, chạy bằng systemd của người dùng · DockerSetup – dịch vụ Docker và thư mục dữ liệu, qua helper docker-dir · RgbReact – đèn theo nhạc / nhiệt độ / sự kiện, qua scripts/rgb-direct.py · FailedUnits – unit systemd lỗi · Crashes – báo ứng dụng bị sập: theo dõi core dump trong journal · WindowCwd – thư mục của cửa sổ đang dùng · SysLocale – vùng & định dạng cho mọi app: environment.d · LocalSend – gửi tệp LAN · Island – hoạt động trên đảo của bar · ClipCrypt – lịch sử clipboard mã hoá trên đĩa · AiUsage – hạn mức AI: Codex, Antigravity, Claude Code · Recorder – quay, tạm dừng, huỷ + ghi lại liên tục
      Battery · Brightness · KbdLight · DisplayProfiles · DisplayApply · DotOptions · ScreenMirror – trình chiếu màn sang màn, wl-mirror · PowerProfile · PowerTimer · MediaPause – dừng nhạc khi khoá / ngủ · MediaTimer – hẹn giờ dừng nhạc, giảm dần âm lượng · Locks
      NiriCfg · AppCfg – chung CfgStore · AppWire · Fcitx · Notes · EditLang – ngôn ngữ của trình soạn thảo: bảng có sẵn + tệp người dùng tự thêm · Undo – hoàn tác lần xoá gần nhất
      ShellState · I18n · EmacsKeys – phím Emacs trong ô nhập · Sounds – 5 bộ âm thanh + tệp riêng từng sự kiện · Paths · Privacy · MicLevel – mức tín hiệu micro đang thu · Updates · GameMode · Focus – tập trung: Không làm phiền + ẩn bar/dock + Pomodoro · Welcome · NextSteps – việc còn lại sau cài, Qt/Quickshell lệch bản · RecentFiles · FileSearch – launcher @: plocate / fd · FilePreview – xem trước tệp ở @ / *: ảnh, PDF, văn bản · Dict – launcher /define: Wiktionary · Bookmarks – launcher /bm: bookmark trình duyệt · Ssh – launcher /ssh: máy, khoá · Mux – launcher /tmux: phiên tmux, zellij · ShellHistory – launcher /hist: lịch sử lệnh fish, bash, zsh · RunHistory – launcher $: chạy lệnh shell, lịch sử · ProcList – launcher /kill, /port: ps + ss · Places – thư mục, ổ trong launcher · Drives · NetDrives – ổ mạng / đám mây: gio, rclone · Hotspot · Events – .ics, nhắc trước + link họp · Usage – thời gian dùng app, giới hạn mỗi ngày · LoginEnv – môi trường login shell cho app mở từ shell – Apps.exec · OnlineWalls – hình nền từ web: Bing, Wallhaven, Wikimedia
      GameHud – FPS từ Vulkan layer + phần cứng từ SysInfo · GameProfiles – hồ sơ theo game: HUD, tâm ngắm, RGB, chế độ chơi game · GameSessions – báo cáo phiên chơi + lịch sử · Games – thư viện game cho launcher "/game": Steam, Heroic, Lutris · Couch – chế độ sofa: menu toàn màn hình điều khiển bằng tay cầm · GitHub – chip PR: check + cảnh báo code scanning qua gh
      Ai · Voice – nói thành chữ · Dictation – đọc chính tả vào cửa sổ đang dùng, qua Voice + wtype · Lyrics · Calc · Dmenu – chọn một dòng từ stdin · Emoji · Clipboard · Snippets – đoạn văn mẫu, launcher & · ScriptSearch – nguồn tìm kiếm do script thêm · Printers – máy in CUPS, hàng đợi · FilePicker · Countdown · Stopwatch · Inhibitors – app chặn ngủ · Breaks – nhắc nghỉ · Alarms – báo thức · ScratchTerm – terminal thả xuống · Trash – thùng rác · KdeConnect – điện thoại · A11y – trợ năng nhanh · WinSession – lưu/mở lại cửa sổ · Software – phần mềm đã cài, nút Cài gói thiếu – InstallChip · PkgSearch – tìm & cài gói ở launcher + · DiskWarn – báo ổ gần đầy · DriveHealth – sức khoẻ ổ đĩa: SMART qua UDisks2 · Firmware – cập nhật firmware qua fwupd · Storage – dashboard Ổ đĩa: thư mục / tệp lớn, dọn dẹp · Journal – dashboard Nhật ký: journalctl theo mức / dịch vụ · MemPressure – báo bộ nhớ căng, PSI · Sticky – cửa sổ dính theo workspace · Notifs
      Wallpaper – quy tắc đổi hình: giờ, mặt trời, thời tiết, pin, màn · WallColors – màu, kích thước hình nền · Thumbs · ScaledVideos · PreviewClips – video nền · Widgets · Presets – xuất / nhập, hỏi trước lệnh lạ · ConfigBackup – sao lưu config.json theo phiên bản · Fingerprint – đăng ký / xoá vân tay · ThemeExport · BrowserColors – màu cho VS Code, Firefox/Zen · Templates – mẫu màu của bạn · SysLook · Icons – icon app theo bộ đang chọn · NightLight · AutoMode – tự đổi sáng/tối theo giờ / mặt trời
      Idle · Session · Screenshot · Polkit · BtAgent · BtSend – gửi tệp Bluetooth, OBEX · Airplane · SysTime · BootSplash · LoginTheme · LoginManager – cài, bật, tắt trình đăng nhập của Sell · NiriConf – sinh sell-*.kdl
    components/
      Styled* · Chip · IconButton · MenuRow · InputPill · SkewClip · Sparkline · KeyedListModel – danh sách giữ hàng theo khoá, thanh tiến độ không nháy
      DrawerWindow – khung cửa sổ drawer + hộp thoại
      EdgePanel · Planet · WaveRing
      DottedRing · OrbitLinks
      Visualiser · VinylDisc · VSlider · SmoothWheel
      CfgStore – hàng đợi ghi cấu hình · RerunProcess · SaveTimer – lưu nốt khi rời trang · RetryLater – tải lỗi thì thử lại · Hold – giữ service khi hiện · ScaleRepaint – vẽ lại cửa sổ sau khi đổi tỉ lệ
    theme/ + config/
      Theme.qml màu · cỡ · bo góc · cạnh bar/dock theo màn
      Config.qml config.json
    lib/*.js
      logic thuần · test node
      orbit · bolt · battery · proc · locks
      screencfg theo màn: khoá = định danh màn – make model serial
      dispprofiles hồ sơ màn theo bộ màn đang cắm – niri msg output
      nmcli mạng chính · ai MODES
      sounds · translate · clipboard – bỏ qua mật khẩu, ghim · custommods · worldclock · todos · pomodoro · kbdlight · notifs – giờ yên lặng · automode – giờ mặt trời · caffeine – giữ sáng hẹn giờ, theo app · lunar – âm lịch, số tuần, ngày lễ
      loginenv – môi trường login shell: lệnh dò, đọc env -0, phần thêm
      features – bật/tắt nguyên AI, dashboard, công cụ nhanh, bảng phím tắt
      widgetedit – hình học trình chỉnh widget: kéo, đổi cỡ, bắt lưới, px ↔ tỉ lệ
      gamehud – FPS, AVG, 1 % / 0.1 % low như MangoHud, chọn game theo cửa sổ focus
      audioports · audiometer · perfextra · editdiff · playengine · playconvert · playlan · downloads · filearchive – logic thuần cho âm thanh, hiệu năng, so sánh, máy phát, trình tải, tệp nén
    scripts/
      niri-cfg-write · app-cfg-write · template-write · fprint-delete-finger · lib.sh – hàm chung script người dùng
      app – mở một app của Sell · diff – mở so sánh 2/3 tệp, thư mục và làm Git difftool / mergetool · browser-link – cài / gỡ Native Messaging & gói tiện ích trình duyệt · audio-meter.py – đo mức VU từng luồng qua parec · desktop-entries – mục ứng dụng, icon của các app và dịch vụ Hiện trong thư mục, chạy qua show-files
      fps-layer-build · fps-listen – Game HUD: build layer, nghe socket · pad-rumble – rung thử tay cầm · pad-read – đọc tay cầm riêng cho phần thử · mouse-dpi – đọc mức DPI của chuột Razer
      onedrive-build – build sell-drive, menu Nautilus, hai dịch vụ người dùng: OneDrive, Google Drive
      files-build – build sell-files · clip-build – build sell-clip · get-build – build sell-get · night-build – build sell-night · go-build: dựng Go với cấu hình go của người dùng bị tắt, dùng chung; nhận bản dựng sẵn trong bin/ khi khớp mã nguồn · prebuild: dựng sẵn sell-files, sell-clip, sell-get, sell-night, sell-drive cho gói · login-setup, login-build, login-look, login-ctl – dựng, gom giao diện, cài trình đăng nhập
      ai-* · voice · plymouth
      packages/polkit helper root
      lint · smoke-headless · smoke-tour – mở mọi phần trong niri headless, CI · codeql – CodeQL như CI, trên máy · quickshell-next – CI tuần · gen-settings-index · gen-emoji – kho emoji · gen-material-icons – tên icon cho trình chọn · icon-index – tra tệp icon · link · install · i18n – thông báo vi/en/zh
      gen-sounds · gen-login-bg · gen-wallpaper · gen-fetch-logos – tự tạo âm thanh, nền đăng nhập, ảnh nền README, logo động fastfetch
      real-tour – mở mọi phần trên phiên thật qua IPC + grim, không đổi cấu hình · real-admin-apply · real-admin-check – cài helper root + polkit, người dùng gõ mật khẩu, so bản đã cài với repo · dev-nested · dev/headless – niri không màn hình để thử · dev/settings-cycle – cảnh báo khi lướt Settings · readme-shots – ảnh README · dev/vinput – chuột + phím ảo · dev/upower-mock – UPower giả · dev/onedrive-fake – daemon OneDrive / Google Drive giả · dev/anim-measure · dev/frame-log – độ mượt: log Qt, không chụp · dev/icon-probe – icon gây cảnh báo · dev/aa-measure – khử răng cưa trên màn thật · dev/netdrive-sftp – gắn SFTP thật trong sandbox · dev/wol-capture – bắt gói Wake-on-LAN · dev/pipewire-private – PipeWire riêng, không thấy card thật · dev/mpris-fake – trình phát MPRIS giả · fake-udisks – UDisks2 giả trên bus riêng để thử app ổ đĩa
      git-guard + .githooks/ – hook tác giả commit · agent-room – phòng thảo luận nhiều agent
    site/
      trang web công khai trên GitHub Pages qua pages.yml: content.js – chữ 3 ngôn ngữ · drive, privacy – Sell Drive cho màn đồng ý OAuth Google · style.css, app.js · dựng bằng scripts/gen-site, hướng dẫn lấy từ README, màu từ lib/palette
    native/
      fps-layer – Vulkan layer C đo FPS, không vẽ gì · build bằng scripts/fps-layer-build.sh
    files/
      sell-files – tiến trình nền Go của trình quản lý tệp, JSON từng dòng qua stdin / stdout · listing: liệt kê, xếp tên tự nhiên · ops: chép, chuyển, đổi tên qua tệp tạm · watch: theo dõi thay đổi · thumbs: ảnh thu nhỏ freedesktop trong bwrap · cloud: trạng thái, giữ / giải phóng, liên kết của ổ đám mây · portal: cổng của Sell cho mọi app: hộp chọn tệp, chia sẻ màn hình, chụp, hình nền, tự khởi động, USB, giao diện · show: Hiện trong thư mục, D-Bus FileManager1 · archive: nén, giải nén và quản lý gói nén, archive.Book qua bsdtar / 7z trong bwrap · lan: tìm thiết bị DLNA / Chromecast, SSDP, mDNS, phát qua HTTP cục bộ · mpris: tên MPRIS của trình phát · disks: ổ đĩa qua UDisks2
    get/
      sell-get – trình tải xuống: hàng đợi, tải nhiều phần, tải tiếp có kiểm · fetch: một tệp · queue: danh sách, thử lại, giới hạn · torrent: torrent và magnet qua một tiến trình con libtorrent, session.py · edonkey: liên kết eD2k qua một amuled riêng · media: tải video / HLS / DASH qua yt-dlp · browser, pack: cầu Native Messaging và đóng gói tiện ích .crx / .xpi · tray: biểu tượng khay hệ thống qua D-Bus
    browser/
      tiện ích trình duyệt Manifest V3, bản Firefox đóng gói theo V2, cho Edge, Brave, Firefox: background.js, button.js, rules.js, popup – chuyển lượt tải kèm cookie/referer, phát hiện luồng HLS/DASH, nút tải trên ảnh/video, menu chuột phải
    night/
      sell-night – ánh sáng đêm: nói giao thức wlr-gamma-control · way: Wayland · colour: nhiệt độ thành bảng màu · plan: lịch
    clip/
      sell-clip – kho clipboard: mỗi mục một tệp, mã hoá AES-256-GCM ngay khi ghi · vault: kho · keyring: khoá trong vòng khoá · shell gọi qua lib/clipstore.js khi bật clipboard.sellStore, không thì cliphist
    login/
      trình đăng nhập của Sell, chưa cài lên máy – pam: tiến trình C có root hỏi PAM, mở phiên · cmd/sell-login: dịch vụ Go không có root, D-Bus org.freedesktop.DisplayManager · internal: bus – D-Bus tự viết, desk – máy trạng thái, people – người dùng và phiên · greeter: script mở màn chào, cấu hình niri của nó · system: unit, tệp PAM, luật polkit · rescue, kms, face: màn cứu hộ tự vẽ thẳng lên màn hình · sessions: phiên an toàn · thử trong máy ảo bằng dev/login-vm
    onedrive/
      daemon Go OneDrive – cmd/sell-drive · cmd/gdrive-probe: thử đăng nhập Google Drive, chỉ đọc · remote: interface Drive chung cho mọi nhà cung cấp · graph: OneDrive – HTTP thử lại, 429, cài đặt remote.Drive · gdrive: Google Drive – tên trùng, trang liên kết, không ghi đè bản mới hơn · auth: device code, token 0600; Google qua trình duyệt, token trong vòng khoá · quickxor · backup: chuyển Màn hình nền, Tài liệu, Ảnh vào OneDrive · graphtest, gdrivetest: máy chủ giả cho test
      store: SQLite nguồn sự thật, inode bền · delta: đồng bộ /delta, giữ thay đổi cục bộ
      place: nội dung tệp nằm trên ổ đã chọn, chuyển khi đổi ổ · content: cache theo khối, tải Range, kiểm hash · fusefs: FUSE go-fuse, xattr user.sell.*, lệnh mount
      fusefs/write: ghi ở máy trước rồi xếp hàng upload, mkdir, move, delete · names: tên OneDrive nhận
      queue: tải lên đơn / phiên 320 KiB, mkdir, move, delete, bản sao xung đột, chặn xoá hàng loạt
      integrations: Nautilus – menu Luôn giữ trên máy / Giải phóng dung lượng / Chia sẻ: liên kết chỉ xem hoặc chỉnh sửa / Xem trực tuyến / Lịch sử phiên bản, emblem trạng thái
      ghim / giải phóng qua xattr user.sell.pinned, state · cache LRU theo cacheLimitGB
      daemon: vòng chạy, trạng thái · ipc: socket JSON từng dòng, sự kiện tiến độ, CLI ctl
    tài nguyên
      assets – sounds/<bộ>/ · logos · templates · login · niri/sell.kdl
      packages · tests · docs · packaging/aur – PKGBUILD -git sinh bằng gen-aur; PKGBUILD -bin do workflow release sinh mỗi bản phát hành
```

## Sơ đồ 2 — Luồng dữ liệu chính

```mermaid
flowchart TD
    subgraph IN["Đầu vào"]
        U["Chuột / phím / IPC qs ipc call"]
        N["niri: sự kiện workspace, cửa sổ, output, screencast"]
        SYS["Hệ thống: PipeWire, NetworkManager, BlueZ, MPRIS, UPower, logind, fcitx5 D-Bus"]
        NET["Mạng: thời tiết, lời bài hát, AI"]
        CFG["~/.config/hoangducdt/config.json"]
    end
    CFG --> C["config/Config.qml"]
    C --> T["theme/Theme.qml"]
    N -->|"niri msg outputs: cổng → định danh màn"| C
    C -->|"forScreen / screensOf / portOf: chung + riêng từng màn"| M
    N --> S
    SYS --> S
    NET --> S
    OD["onedrive/ sell-drive: daemon Go"] -->|"remote.Drive → graph: Retry-After, giới hạn đồng thời · auth: device code, refresh"| MS["Microsoft Graph + đăng nhập consumers"]
    OD -->|"token 0600 · onedrive.db: mục, deltaLink, hàng đợi truyền"| ODS["~/.local/state/hoangducdt/onedrive/"]
    MS -->|"/delta theo trang: me + thư mục chia sẻ"| OD
    MS -->|"/content Range: chỉ khối cần đọc"| OD
    OD -->|"remote.Drive → gdrive, tiến trình riêng --account gdrive · auth: trình duyệt, PKCE"| GG["Google Drive API"]
    OD -->|"FUSE: inode bền, xattr user.sell.state"| ODM["~/OneDrive, ~/GoogleDrive hoặc thư mục đã chọn: trình quản lý tệp, ứng dụng"]
    OD -->|"tệp thưa theo khối"| ODC["~/.local/state/hoangducdt/onedrive/files/, hoặc .OneDrive-data cạnh thư mục ở ổ khác"]
    ODM -->|"ghi ở máy trước, xếp hàng"| OD
    OD -->|"ipc: onedrive.sock, trạng thái + sự kiện"| S
    OD -->|"queue: PUT, phiên tải lên, PATCH, DELETE; kiểm cTag trước khi ghi"| MS
    CFG2["~/.config/hoangducdt/onedrive.json: tuỳ chọn"] --> OD
    SVC["systemd người dùng: sell-onedrive.service, sell-gdrive.service (scripts/onedrive-build.sh)"] -->|"mount thư mục của từng ổ"| OD
    APPP["app-play.qml: Engine.qml (mpv), lib/play*.js"] -->|"JSON từng dòng: trạng thái đi, lệnh về"| MPR["sell-files mpris: org.mpris.MediaPlayer2.hoangducdt_sell"]
    APPP -->|"JSON từng dòng: tìm & phát DLNA / Chromecast"| LAN["sell-files lan: files/internal/lan"]
    APPD["app-disks.qml: disks/DisksWindow.qml, lib/disks.js"] -->|"JSON từng dòng: ảnh chụp mọi ổ đi, lệnh về"| DSK["sell-files disks: files/internal/disks"]
    DSK -->|"D-Bus hệ thống; từ chối ổ chạy hệ thống"| UDK["org.freedesktop.UDisks2"]
    MPR -->|"thẻ nhạc, phím phương tiện"| MEDIA["services/Media.qml, app khác"]
    APPD["app-pdf.qml: lib/pdf.js"] -->|"mở, vẽ trang, chữ, tìm, chép; ảnh BMP ra XDG_RUNTIME_DIR"| PDFW["scripts/pdf-open.sh → scripts/pdf-worker.py: poppler-glib trong bwrap: chỉ thấy đúng một tệp, không mạng"]
    PRN["services/Printers.qml: lib/printers.js"] -->|"tìm: ippfind; tuỳ chọn riêng: lpoptions"| CUPS["CUPS"]
    PRN -->|"thêm, đổi tên, bỏ: pkexec"| PRNH["scripts/printers.sh → lpadmin"] --> CUPS
    NLS["services/NightLight.qml: lib/nightlight.js"] -->|"dòng JSON: nhiệt độ, lịch"| NLP["sell-night"] -->|"wlr-gamma-control"| NIRIG["niri"]
    BEXT["browser/ tiện ích trình duyệt (scripts/browser-link.sh)"] -->|"Native Messaging: sell-get browser"| GETD
    APPG["app-get.qml: lib/downloads.js"] -->|"JSON từng dòng: sell-get talk → sell-get.sock"| GETD["sell-get serve: http(s) → .sellpart, media → yt-dlp, torrent và magnet → session.py (libtorrent), eD2k → amuled, ftp → curl, notify-send"]
    PERF["modules/dashboard/Perf*.qml: lib/processes.js, lib/gpuprocs.js, lib/perfextra.js"] -->|"chỉ khi màn mở: /proc, /sys, lsblk, busctl SMART, nvidia-smi, systemctl, top + ps"| PERFT["hiệu năng: CPU/RAM/ổ đĩa/mạng/GPU/quạt, bảng ứng dụng, dịch vụ"]
    AUD["AudioPage.qml: lib/audioports.js, lib/audiometer.js"] -->|"pactl, scripts/audio-meter.py (parec)"| SYS
    APPE["app-edit.qml: lib/textbuf.js, lib/editor.js, lib/edit*.js, DiffTools.qml"] -->|"open, save, stamp, hex, sums; keep, start; scripts/diff.sh cho CLI / Git"| EIO["scripts/edit-io.sh"]
    APPF["app-files.qml: lib/filebrowser.js, lib/fileops.js, lib/fileshare.js, lib/filepick.js, lib/filearchive.js"] -->|"dòng JSON: list, watch, copy, move, rename, mkdir, pack, extract, archive.Book; tiến độ, hỏi khi trùng tên"| FM
    APPF -->|"xem, khôi phục, xoá hẳn: lib/trash.js, components/TrashCan.qml; mọi ổ"| TRASH
    APPF -->|"gio trash; hoàn tác: scripts/trash-restore.sh đọc .trashinfo"| TRASH["Thùng rác freedesktop"]
    APPF -->|"Chia sẻ (lib/fileshare.js): scripts/localsend.py, scripts/bt-sendfile.sh, xdg-email"| SHARE["Thiết bị gần đây, Bluetooth, email"]
    APPF -->|"tháo ổ trên thanh bên: gio mount -e (USB), fusermount3 -u (sshfs, rclone), umount (fstab có user)"| DRV["Ổ USB, ổ mạng"]
    XDP["xdg-desktop-portal (app GTK, Qt, Electron, Flatpak)"] -->|"FileChooser qua D-Bus: sell-files portal mở app-files.qml ở chế độ chọn (SELL_PICK); bật / tắt: scripts/file-portal.sh; lỗi thì chuyển sang backend gtk"| APPF
    XDP -->|"ScreenCast, Screenshot, Wallpaper, Usb: sell-files portal hỏi qua app-share.qml (SELL_SHARE), lib/shareask.js"| APPSH["app-share.qml"]
    XDP -->|"RecordWindow / RecordMonitor: org.gnome.Mutter.ScreenCast của niri; hình đi thẳng qua PipeWire"| N
    FM["files/ sell-files: tiến trình nền Go"] -->|"ảnh thu nhỏ freedesktop, bộ tạo chạy trong bwrap"| TH["~/.cache/thumbnails/"]
    FM -->|"trạng thái từng mục: xattr user.sell.state / pinned (chỉ trên FUSE); giữ, giải phóng; liên kết qua onedrive.sock / gdrive.sock"| ODM
    NAU["Nautilus: integrations/nautilus/sell_drive.py"] -->|"emblem: xattr user.sell.state; menu: socket (pin, share, web, versions)"| ODM
    GAME["Game Vulkan / Proton + native/fps-layer"] -->|"frametime qua ~/.local/state/hoangducdt/fps.sock, scripts/fps-listen.py"| S
    GAMEX["Game OpenGL (cửa sổ X11)"] -->|"sự kiện Present của máy chủ X, sell-fps-x11, cùng fps.sock"| S
    GAMEW["Game OpenGL (cửa sổ Wayland)"] -->|"niri báo khung mới của cửa sổ đang chọn, sell-fps-wayland, cùng fps.sock"| S
    CPUW["packages/cpu-power: dịch vụ systemd, không root"] -->|"số W nguyên mỗi giây qua /run/hoangducdt-cpu-power.sock, services/CpuPower"| S
    U --> ST["services/ShellState: panel nào mở, tab nào"]
    S["services/*.qml singletons"] --> L["lib/*.js: logic thuần, có test"]
    L --> S
    S --> M["modules/*: bar, dock, dashboard, network, settings…"]
    ST --> M
    T --> M
    M --> CMP["components/*: khối giao diện dùng chung"]
    M -->|"Config.set"| C
    C -->|"ghi"| CFG
    M -->|"đổi cấu hình niri"| W1["scripts/niri-cfg-write.sh: sao lưu, niri validate, ghi"]
    M -->|"kitty, fish, starship, Claude"| W2["scripts/app-cfg-write.sh: sao lưu rồi ghi"]
    M -->|"bộ gõ"| W3["scripts/fcitx-set.py: D-Bus SetConfig"]
    S -->|"Templates: template màu"| W4["scripts/template-write.sh: chỉ trong $HOME, sao lưu tệp lạ, flock"]
    W1 --> OUT1["~/.config/niri"]
    W2 --> OUT2["~/.config ứng dụng khác"]
    W4 --> OUT2
    W1 & W2 & W4 --> BK["~/.local/state/hoangducdt/*-backups (flock, --expect md5)"]
    M -->|"pkexec helper"| ROOT["/usr/lib/hoangducdt/*: login-ctl, Plymouth"]
    M -->|"Giới thiệu → Bảo trì: kitty"| DOT["hoangducdt-dot install.sh --update / --restore (dot-dir)"]
    M --> OUT["Đầu ra: layer-shell trên màn hình, âm thanh, thông báo, màn khoá"]
```
