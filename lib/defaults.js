// Default config. User overrides live in ~/.config/hoangducdt/config.json and are deep-merged on top.
const DEFAULTS = {
    appearance: {
        style: "floating",           // floating (Nổi) | framed (Khung) | flat | glass | compact
        mode: "dark",                // dark | light
        auto: { mode: "off", light: "07:00", dark: "19:00" },   // tự đổi sáng/tối (6.1): off | schedule (sáng từ light tới dark, HH:MM) | sun (mặt trời mọc → lặn ở thành phố thời tiết, weather.coords) — services/AutoMode.qml
        colorSource: "wallpaper",    // wallpaper | preset | custom
        scheme: "scheme-tonal-spot", // matugen scheme type
        sourceIndex: 0,              // the wallpaper colour it starts from: 0 = most dominant … 4
        preset: "catppuccin",
        customColor: "#7fa9cc",
        font: { family: "system", mono: "system", scale: 1.0 }, // "system" = font GTK trong gsettings
        transparency: null,          // null = theo style; hoặc số 0..1
        animScale: 1.0,
        reduceMotion: false,         // trợ năng (5.59): hiệu ứng tức thì, dừng chuyển động trang trí + hiệu ứng niri
        highContrast: false,         // trợ năng (5.59): chữ 7:1 (WCAG AAA), bỏ kính mờ
        largeText: { on: false, shell: 1, gtk: 1 },   // 6.30 chữ lớn: shell + GTK ×1,25 cùng lúc; shell/gtk = cỡ trước khi bật (trả lại khi tắt, lib/a11y.js)
        scale: 1.0,                  // tỉ lệ giao diện 0.75 – 2
        density: "normal",           // 6.85: mật độ — compact | normal | spacious (khoảng cách và lề × 0.7 / 1 / 1.35)
        language: "vi",              // vi | en | zh
        frame: null,                 // null = theo style; true/false = viền khung quanh màn
        userThemes: {},              // bảng màu người dùng tự tạo (Theme editor)
        export: { kitty: true, niri: true, gtk: true, qt: true, starship: true, templates: true, vscode: false, firefox: false }  // tạo file sell-* và thêm một dòng include/@import vào kitty.conf, gtk.css (export.starship: config.fish) — qua scripts/app-cfg-write.sh, có sao lưu; false = không đụng file đó · templates: mẫu riêng ở ~/.config/hoangducdt/templates (5.83) · vscode / firefox (6.15.1, mặc định tắt): workbench.colorCustomizations trong settings.json, userChrome.css + user.js mỗi hồ sơ Firefox/Zen
    },
    bar: {
        enabled: true,
        position: "top",             // top | bottom | left | right (trái/phải = bar dọc)
        actions: {},                 // 6.57: "<module>": { left, right, middle, scrollUp, scrollDown } — lệnh sh thay hành động của module (lib/baractions.js)
        thickness: null,             // null = theo style; số px = độ dày bar
        iconSize: null,              // null = theo style; số px = cỡ icon trên bar
        islandActivity: true,        // 6.132.2: đảo nở ra vài giây khi có thông báo / đổi bài / ghi màn hình / sạc (services/Island.qml)
        island: "off",               // 6.132: nhóm giữa — off (theo style) | notch (tai thỏ: dính mép màn, fillet) | island (đảo: viên thuốc nổi); chỉ bar ngang, nhóm tách rời (lib/island.js)
        taskbar: { scope: "workspace", titles: true, maxWidth: 160, previews: true },   // 6.6 mô-đun "taskbar": scope workspace (đang xem) | output (mọi workspace của màn) | all; titles: tên cửa sổ trên bar ngang; previews (6.136.2): rê nút → xem trước cửa sổ mọc ra từ bar (chung mọi màn) · maxWidth: px mỗi nút
        screens: [],                 // [] = mọi màn hình; hoặc ["DP-1"] (chỉ những màn đó); hoặc ["!DP-1"] (mọi màn trừ những màn đó)
        modules: {
            left: ["actions", "workspaces"],
            center: ["clock", "visualiser", "media"],
            right: ["record", "tray", "keyboard", "locks", "network", "bluetooth", "volume", "battery", "control"]
        },
        clock: { face: "digital", format: "hh:mm", dateFormat: "ddd, dd/MM", dateStyle: "", seconds: false, showDate: true, zones: "" }, // face: digital | rolling | split | material | calendar | default | classic | stacked | badge · dateStyle: "" = "custom" khi đã đặt dateFormat, không thì "en" (lib/screencfg.js dateStyle)
        autoHide: false, autoHideDelay: 600,   // ms trước khi ẩn khi chuột rời bar
        smartHide: false,            // 6.47: (cùng autoHide) chỉ ẩn khi cửa sổ của workspace đang hiện che chỗ bar — lib/smarthide.js
        hoverOpen: true, hoverOpenDelay: 220,  // rê chuột lên chip mở panel sau N ms
        sysmon: { items: ["cpu", "ram"], graph: "off", thresholds: {} },   // thresholds (6.44): { cpu: { warn, crit } … } phần trăm / °C, thiếu = mặc định lib/thresholds.js · chip tài nguyên: cpu | ram | swap | gpu | temp … | hw:<chip>[@<thiết bị>]/<temp|fan|in>N (6.61: cảm biến hwmon bất kỳ) · graph (6.43): off | line | bar | gauge — đồ thị nhỏ cạnh từng mục (lib/sparkline.js)
        theme: { items: [] },        // 6.46: chip đổi giao diện nhanh — cuộn qua "palette:<tên>" | "preset:<tệp>"; [] = mọi bảng màu có sẵn (lib/quicklook.js)
        visualiser: { width: 110, style: "centered" },   // style: bars | centered | wave
        media: { hideWhenIdle: false, showTitle: true, maxWidth: 260, lyrics: false },   // maxWidth: px tối đa của tên bài · lyrics: dòng lời bài hát thay tên bài khi phát (6.125)
        tray: { order: [], hidden: [], showPassive: true, icons: {} },   // 6.19: id khay xếp trước theo thứ tự này · id ẩn sau nút … · hiện icon "Passive" · icons: icon riêng theo id (6.19.1: "symbol:<tên Material>" hoặc đường dẫn ảnh)
        sliderLength: 90,            // 6.93: độ dài (px) của các mô-đun thanh trượt slider-volume / -mic / -brightness / -kbd
        winctl: { maximize: false, float: true, fullscreen: true, close: true },   // 6.95: nút của mô-đun "winctl" (cửa sổ đang focus)
        workspaces: { face: "pills", showEmpty: true, count: 0, windowCount: false } // windowCount (6.92): số cửa sổ ở góc ô · count: 0 = theo niri; face: pills | sliding | numbers | dots | pacman | morph | trace
    },
    dock: {
        enabled: true,
        autoHide: true,              // hiện khi rê chuột xuống mép dưới
        iconSize: 30,
        magnify: 1.7,                // phóng to icon khi rê chuột (1 = tắt)
        blur: true,                  // nền kính mờ (niri blur)
        style: "auto",               // auto (theo theme) | floating | attached
        position: "bottom",          // top | bottom | left | right (không trùng phía bar)
        screens: [],
        pinned: ["kitty", "firefox", "org.gnome.Nautilus"],
        smartHide: false,            // chỉ ẩn khi có cửa sổ che dock
        autoHideDelay: 400,
        scope: "all",                // all | workspace | output: app đang chạy hiện ở dock
        showRunning: true, background: true, badges: true, indicators: true,
        launcherButton: false, trashButton: false,   // 6.86.1: nút mở launcher (đầu dock), nút thùng rác (cuối dock; lib/dock.js withButtons)
        maxItems: 0,                 // 6.86.2: số ô tối đa, phần dư vào nút … (0 = vừa 90% chiều dài màn; lib/dock.js withOverflow)
        folders: {},                 // 6.86.3: thư mục { tên: [appId…] } (theo màn như pinned); trong pinned là "folder:<tên>" (lib/dock.js addToFolder)
        windowPreviews: true         // 6.136.1: rê icon app đang mở → các cửa sổ của nó mọc ra từ dock (modules/dock/DockWindows.qml)
    },
    clipboard: { encrypt: false, paused: false, clearOnStart: false, clearEveryHours: 0, maxItems: 0, keepOnClose: false, confirmDelete: false,   // 6.88: số mục cliphist giữ (0 = mặc định 750; 10–5000) · chép lại mục mới nhất khi app nguồn đóng (không bao giờ mục bí mật / app bị loại trừ) · xoá trong launcher cần nhấn lần hai —   // 6.40: xoá mỗi lần đăng nhập · xoá định kỳ (0/1/6/24/168 giờ); mục ghim giữ nguyên (lib/cliptidy.js)      // 6.4 chế độ riêng tư: true = không ghi lịch sử clipboard (watcher cliphist dừng) — services/Clipboard.qml · encrypt (6.133): CSDL cliphist trên tmpfs, đĩa chỉ có tệp gpg, khoá trong Secret Service (services/ClipCrypt.qml)
        excludeApps: ["org.keepassxc.KeePassXC", "*keepass*", "Bitwarden", "com.bitwarden.desktop", "1Password", "*1password*", "proton-pass", "Proton Pass", "org.gnome.World.Secrets", "gnome-secrets"] },   // 6.26: app id niri — không ghi clipboard khi app đó focus (= lib/clipboard.js DEFAULT_EXCLUDE)
    cheatsheet: { custom: [] },   // 6.130: mục tự thêm vào bảng phím tắt, mỗi mục "Nhóm | Phím | Việc"
    launcher: { position: "bottom", width: 680, grid: false, defaultView: "all", webEngine: "google", pinned: [], focusRunning: true, filePreview: true, runHistory: true,
                providerOrder: [], providersOff: [], scriptProviders: [] },   // 6.66: thứ tự nguồn trong "/" (mode, lib/launcher.js PROVIDERS) · nguồn đã tắt (tiền tố thành chữ thường; "apps" = máy tính "=") · 6.66.1: nguồn do script thêm [{ prefix, label, icon, command, run }] (lib/scriptprov.js; không vào preset) · 6.105.1: xem trước tệp chọn ở @ / * · 6.111: nhớ lệnh đã chạy bằng $ (tắt → xoá lịch sử)
    notifications: {
        dnd: false,
        dndUntil: 0,
        largeImages: true,           // 6.59: ảnh của thông báo (bìa nhạc, ảnh chụp…) đủ lớn → hiện lớn trong nội dung
        urgentWindows: true,         // 6.3.1: cửa sổ khuất cần chú ý → thông báo có nút Mở                 // 6.7: Không làm phiền tới lúc này (ms epoch; 0 = tới khi tắt) — shell tự ghi khi chọn 15 phút / 1 giờ / tới sáng
        timeout: 5000,
        history: 100,
        position: "top-right",
        muted: [],                   // app names: no popup/sound, history kept
        rules: [],                   // [{ app?, match?, action: mute | drop | show, until? }] — lib/notifs.js decide
        dndWhileRecording: true,     // tự Không làm phiền khi đang quay / chia sẻ màn hình
        dndFullscreen: false,        // tự Không làm phiền khi có cửa sổ toàn màn hình
        quiet: { enabled: false, from: "22:00", to: "07:00" },   // giờ yên lặng: tự Không làm phiền trong khung giờ này (qua nửa đêm được; lib/notifs.js quietNow)
        timeoutLow: 3000, timeoutCritical: 0,   // ms; 0 = không tự ẩn
        respectApp: true,            // dùng thời gian hiện do ứng dụng gửi
        maxToasts: 5,
        sound: true, soundLow: false
    },
    updates: { check: true, intervalHours: 6, news: true, inShell: true, aurInShell: false },   // đếm gói chờ cập nhật (checkupdates + AUR helper) · news: tin Arch từ lần cập nhật trước (5.81, tải archlinux.org/feeds/news cùng lần kiểm) · inShell: ô Cập nhật chạy pacman qua pkexec ngay trong shell, log trực tiếp (6.33.1; tắt = mở terminal) · aurInShell: cả AUR trong shell (bỏ qua xem PKGBUILD)
    settings: { collapsedGroups: [], collapsedSections: [] },   // nhóm thanh bên / mục trong trang Cài đặt đang thu gọn (lib/collapse.js)
    usage: { enabled: false, keepDays: 30, limits: {} },   // thống kê thời gian dùng app (chỉ app_id, tệp 0600, không gửi đi; lib/usage.js) · limits (6.70): { app_id: phút mỗi ngày } — hết giờ thì phủ màn (modules/breaks/LimitOverlay.qml), cần enabled
    calendar: { region: "auto", weekNumbers: false,   // 6.5 lịch tháng: region auto (theo ngôn ngữ: vi → vn, zh → cn, khác → tắt) | vn | cn | off — âm lịch + ngày lễ (lib/lunar.js); weekNumbers: số tuần ISO
        paths: ["~/.calendars", "~/.local/share/calendars", "~/.local/share/evolution/calendar"],   // thư mục .ics cục bộ (lib/ics.js)
                remindMinutes: 10,       // nhắc trước sự kiện có giờ N phút (0 = tắt), kèm nút mở link họp (lib/ics.js reminders)
                remote: [], remoteHours: 1 },   // 6.24: lịch từ xa [{ url, color, name }] tải mỗi remoteHours giờ vào cache (lib/icsremote.js)
    software: { searchAur: true },   // 6.39: launcher "+" tìm cả AUR (gửi từ khoá tới aur.archlinux.org); pacman / Flatpak luôn tìm
    sticky: { enabled: true, apps: [] },   // 6.38: cửa sổ dính đi theo workspace đang hiện trên màn của nó; apps: app_id hoặc "title:<chữ>" (lib/sticky.js)
    memPressure: { warn: true, warnPct: 20, critPct: 10 },   // 6.41: báo áp lực bộ nhớ (PSI some avg10 ≥ warnPct → cảnh báo, full avg10 ≥ critPct → nghiêm trọng), kèm 3 tiến trình tốn RAM nhất
    disks: { warn: true, warnPct: 90, critPct: 97, watch: [] },   // 6.37: báo ổ gần đầy (/ + watch, df mỗi 10 phút), tô màu mục ổ trên module tài nguyên
    journal: { prio: 3, scope: "system", limit: 300 },   // 6.98: dashboard → Nhật ký — mức (3 lỗi … 7 gỡ lỗi, kèm mọi mức nặng hơn), phạm vi system / user, số dòng đọc (50–1000) (lib/journal.js)
    network: { vpnProxy: {}, dnsCustom: "", dnsOwn: [], dnsShared: null },   // 6.156.1 dnsOwn: uuid các mạng dùng DNS riêng (khác rỗng → DNS chung ghi vào từng hồ sơ thay cho tệp DNS toàn cục) · dnsShared: { servers, dot } DNS chung lúc đó · 6.101 dnsCustom: máy chủ DNS "Tuỳ chỉnh" của nút chuyển DNS nhanh ("1.1.1.1, 2606:…", lib/vpnextra.js dnsServersOf) · 6.27.1: proxy hệ thống theo hồ sơ VPN { uuid: "host:port" | "socks5://host:port" } — bật khi hồ sơ kết nối (gsettings org.gnome.system.proxy), ngắt thì trả lại (lib/vpnextra.js)
    audio: { maxPct: 100, stepPct: 5, invertScroll: false, showDb: false, ignoredSinks: [] },   // 6.45: trần âm lượng (100–150 %) · bước phím / cuộn · đảo chiều cuộn trên bar · hiện dB · đầu ra ẩn khỏi danh sách nhanh (tên node) — lib/volprefs.js
    brightness: { stepPct: 5, minPct: 1 },   // 6.45: bước phím độ sáng · mức thấp nhất (lib/volprefs.js)
    netdrives: [],                   // 6.78: ổ mạng / đám mây [{ name, url }] — url: smb:// sftp:// ftp:// dav(s):// afp:// nfs:// (gio mount) hoặc "rclone:<remote>:<đường dẫn>" (rclone mount vào ~/Cloud/<name>) — lib/netdrives.js
    localsend: { alias: "", receive: false, folder: "" },   // 6.131: chia sẻ tệp LAN (giao thức LocalSend) — tên máy khi chia sẻ (trống = hostname); gửi: /lan trong launcher · receive (6.131.2): máy chủ HTTPS cổng 53317, hỏi từng lần · folder: nơi lưu (trống = thư mục Tải về) (lib/localsend.js)
    drives: { notify: true },        // báo khi cắm ổ USB/SD (services/Drives.qml)
    bluetooth: { agent: true },      // bluetoothctl pairing agent (passkey/PIN prompts)
    osd: { enabled: true, timeout: 1500, position: "bottom", mic: true, locks: true, layout: true, inputMethod: true,
           toggles: { touchpad: true, power: true, dnd: true, workspace: false, caffeine: true, airplane: true } },   // 6.50: OSD khi bật/tắt (lib/osd.js toggleInfo)
    breaks: { eyes: 0, stand: 0, water: 0, overlay: false, seconds: { eyes: 20, stand: 60, water: 15 } },   // 6.21: nhắc nghỉ — phút giữa hai lần nhắc (0 = tắt), tính theo thời gian ngồi máy (lib/breaks.js) · 6.21.1 overlay: phủ màn hình có đếm ngược (seconds: độ dài theo loại, tối đa 600)
    alarms: [],                      // 6.14: [{ id, time: "HH:MM", days: [0 CN … 6 T7] (trống = một lần), on, label }] — Công cụ nhanh → Hẹn giờ (lib/alarms.js)
    timer: { pomodoro: { focus: 25, short: 5, long: 15, every: 4 },   // phút mỗi pha Pomodoro (Công cụ nhanh → Hẹn giờ; lib/pomodoro.js)
             focus: { hideBars: true, pomodoro: true, endWithPomodoro: true } },   // chế độ tập trung (5.54): ẩn bar/dock, chạy Pomodoro, dừng Pomodoro = hết tập trung (lib/gamemode.js focusSettings)
    customModules: [],               // mô-đun bar tuỳ biến: icon + dòng đầu lệnh in ra (lib/custommods.js) — vào preset chỉ khi lưu "kèm lệnh", áp dụng sau khi người dùng xác nhận (5.85)
    barDrawers: [],                  // 6.42: ngăn kéo trên bar [{ id: "drawer-N", icon, modules, open (mở sẵn), hover (rê chuột để mở) }] — đặt id vào bar.modules như mô-đun (lib/bardrawer.js)
    recorder: { replay: false, replaySeconds: 30, replayAudio: true },   // ghi lại liên tục (gpu-screen-recorder -r, chỉ trong RAM; lib/recordings.js replayArgv) — bật tay, dừng khi khoá màn / chạy pin
    media: { lyrics: true, pinnedPlayer: "" },   // lời bài hát từ lrclib.net (gửi tên bài/nghệ sĩ) · pinnedPlayer: tên trình phát luôn được chọn khi đang chạy (5.78)
    screenCorners: { enabled: true, radius: 16 },
    windows: { edgeHints: true },    // mũi tên ở mép màn khi còn cột cửa sổ khuất bên đó; bấm = tới cột gần nhất (5.90, lib/niri.js viewOf)
    gameMode: { auto: "off", apps: ["steam_app_*", "gamescope"] },   // tự bật chế độ chơi game (5.55): off | fullscreen | apps — app id niri, * ? (lib/gamemode.js autoSettings)
    snippets: [],                    // 6.65: đoạn văn mẫu — [{ key: "<một từ>", label: "<tên>", text: "<nội dung, {date} {time} {datetime} {date:mẫu} {clipboard}>" }]; launcher & hoặc qs ipc call snippets copy <key> chép vào clipboard (lib/snippets.js); không vào preset
    kbLayout: { appRules: [] },      // 6.63: kiểu bàn phím theo app — [{ app: "<app_id, * = bất kỳ>", layout: "<tên niri, vd Vietnamese, hoặc mã VI>" }], quy tắc đầu khớp thắng khi cửa sổ được focus (lib/kbrules.js)
    aiUsage: { claude: true, codex: true, antigravity: true, agyMinutes: 5 },   // 6.139: chip hạn mức AI trên bar (mô-đun "aiusage", services/AiUsage.qml) — mỗi công cụ bật / tắt (chỉ hiện khi đã cài) · agyMinutes: chu kỳ hỏi `agy usage --json` (mạng)
    github: { minutes: 5, notify: true },   // 6.149: chip GitHub trên bar (mô-đun "github", services/GitHub.qml) — minutes: nhịp hỏi (chỉ khi chip hiện; 1 truy vấn GraphQL + 1 lần mỗi PR, tối đa 10) · notify: báo khi một PR chuyển đỏ (check lỗi / cảnh báo code scanning)
    crosshair: { enabled: false, auto: true, code: "0;P;c;1;h;0;0l;4;0o;2;0a;1;1b;0" },   // 6.135: tâm ngắm phủ màn (modules/gamehud/Crosshair.qml) — auto: chỉ khi có game (GameMode / game Game HUD theo dõi) · code: mã "0;P;…" (lib/crosshair.js)
    gameHud: { enabled: true, auto: true, style: "panel", blocks: ["fps", "gpu", "vram", "cpu", "ram"],
               corner: "top-left", offsetX: 10, offsetY: 10, output: "", scale: 1, opacity: 0, blur: false,
               gpuColor: "auto", cpuColor: "auto", thresholds: [30, 60], periodMs: 500, layerMode: "per-game", netTarget: "cloudflare",
               exclude: ["firefox", "chromium", "chrome", "brave", "electron", "code", "discord", "vesktop", "steamwebhelper", "obs", "quickshell", "kitty"] },   // bảng thông số game (5.72): FPS từ Vulkan layer native/fps-layer, phần cứng từ SysInfo; layerMode per-game = chỉ game có launch option SELL_FPS=1 (mặc định, audit 6 R4#F1); all = SELL_FPS=1 cho mọi app trừ exclude (lib/gamehud.js settings) · khối net (6.114): ping / jitter / mất gói tới netTarget cloudflare | google | router (lib/netping.js)
    gamepad: { chip: true, bindings: [] },   // 6.119: tay cầm — chip trên bar khi có tay cầm (pin thấp nhất); bindings: [{ buttons: [<số nút js>, …1–3], action: desk | hud | screenshot | launcher | mic | record }] (6.119.2, lib/gamepad.js)
    wol: { machines: [] },   // 6.154: Wake-on-LAN (services/Wol.qml) — [{ name, mac, broadcast, port }], ô trong bảng hệ thống
    rgb: { enabled: false, followTheme: false, offOnLock: false, offOnSleep: true, devices: {}, react: { mode: "off", notify: false, padLow: false, recording: false } },   // 6.143: đèn RGB / ARGB qua OpenRGB (services/Rgb.qml) — enabled: shell chạy server OpenRGB (dò i2c lúc bật) (đã có app OpenRGB chạy server cổng 6742 thì dùng chung) · followTheme: màu = màu chính của theme · offOnLock: tắt đèn khi khoá màn · offOnSleep (6.143.3): tắt khi máy ngủ, thức dậy thì đặt lại · devices: { "<tên>|<địa chỉ i2c / serial / #n>": { mode, colors: ["RRGGBB"], brightness, speed } } (lib/rgb.js) · react (6.152, services/RgbReact.qml): mode off | music | temp, nháy khi thông báo (notify) / pin tay cầm yếu (padLow), nhịp đỏ khi quay màn hình (recording) — chỉ thiết bị có mode Direct
    gameProfiles: {},   // 6.147: hồ sơ theo game — { "<app_id hoặc mẫu *>": { gameHud: { enabled, style }, crosshair: { enabled, code }, rgb: { mode, colors, brightness, speed }, gameMode: true } }; chỉ áp khi cửa sổ game đang mở, không ghi đè cài đặt chung (lib/gameprofiles.js)
    gameSessions: { enabled: true, notify: true, minMinutes: 2 },   // 6.148: phiên chơi (số đo từ Vulkan layer của Game HUD, cả khi HUD ẩn) — enabled: lưu lịch sử (~/.local/state/hoangducdt/game-sessions.json) · notify: thông báo tóm tắt khi game tắt · minMinutes: phiên ngắn hơn thì bỏ qua (lib/gamesession.js)
    hooks: {},                   // 6.56: lệnh của người dùng theo sự kiện — "<startup|wallpaper|lock|unlock|power|battery|wifi|sleep|wake>": "<lệnh sh>"; 6.84: idle: [{ minutes, run, resume }] (lib/hooks.js)
    shortcuts: { keys: {} },     // 6.53: phím tắt của shell đã đổi — "<phím trong niri/sell.kdl>": "<phím mới>" | "" (tắt) (lib/bindedit.js)
    remoteDesktop: { lan: false, port: 5900 },        // 6.52.1: ô Desktop từ xa (wayvnc) — lan: mở cho máy khác (cần enable_auth trong ~/.config/wayvnc/config) · cổng
    syspanel: { tiles: { order: [], hidden: [] } },   // 6.52: ô bảng hệ thống — thứ tự (id, thiếu = mặc định) · ô ẩn (lib/qstiles.js TILES)
    features: { ai: true, dashboard: true, quickactions: true, cheatsheet: true },   // phần lớn bật/tắt cả cụm: tắt = không tạo, panel không mở, nút bar ẩn (lib/features.js; Cài đặt → Chung → Tính năng)
    hotCorners: { topLeft: "", topRight: "", bottomLeft: "", bottomRight: "", top: "", bottom: "", left: "", right: "" },   // overview | launcher | dashboard | syspanel | ai | wallpaper | session | scratch (6.25)
    hotCornersDelay: 150,            // ms giữ chuột ở góc trước khi kích hoạt
    display: {
        autoProfiles: true,          // hồ sơ màn hình: tự áp khi bộ màn đang cắm đổi (cắm/rút dock) — services/DisplayProfiles.qml
        rotationLock: false,         // 6.52.2: khoá xoay — false = tự xoay màn tích hợp theo cảm biến (iio-sensor-proxy, services/AutoRotate.qml)
        profiles: {}                 // "<id màn> + <id màn>" → { <id màn>: { on, mode, scale, x, y } } (lib/dispprofiles.js)
    },
    nightLight: {
        enabled: false,
        mode: "schedule",            // schedule | always
        temperature: 4000,           // K ban đêm
        sunset: "19:00",
        sunrise: "06:30"
    },
    idle: {
        enabled: true,
        screenOffMinutes: 10,        // 0 = tắt
        suspendMinutes: 0,           // 0 = không tự ngủ
        inhibitWhenMedia: true,
        caffeineApps: [],            // 6.2: giữ màn hình sáng khi có cửa sổ của app này đang mở (app id, * ? như gameMode.apps) — lib/caffeine.js
        dimSeconds: 30,              // làm tối màn hình trước khi tắt (0 = không)
        lockMinutes: 0,              // khoá màn hình sau N phút rảnh (0 = không)
        lockGrace: 0,                // 6.128: giây ân hạn sau khi tự khoá vì rảnh (phím / chuột mở không cần mật khẩu); 0 = tắt
        lockBeforeSleep: true,       // khoá trước khi ngủ (logind PrepareForSleep, giữ inhibitor delay)
        lockFingerprint: true,       // mở khoá bằng vân tay khi có fprintd + ngón đã đăng ký (5.84, assets/pam/sell-fprint)
        // mốc riêng khi chạy pin (5.79, lib/idledim.js effective): bật thì thay 4 mốc trên lúc rút sạc
        battery: { enabled: false, screenOffMinutes: 5, dimSeconds: 30, suspendMinutes: 15, lockMinutes: 0 }
    },
    dashboard: { perf: { rows: null, layout: "rings", looks: {}, iface: "auto" }, pins: [] },   // tab Hiệu năng: như widget Tài nguyên (lib/widgets.js usage; rows null = cpu gpu ram disk:/ hoặc sources cũ — lib/sysinfo.js perfOptions) · pins (6.74): thư mục / tệp / lệnh ghim dưới tab Tổng quan [{ kind: path|cmd, label, icon, target }] (lib/dashpins.js)
    wallpaper: {
        enabled: true,
        dirs: ["~/Pictures/Wallpapers", "~/Pictures/Live Wallpapers"],
        onlineDir: "",                   // 6.71: nơi lưu hình tải từ web (Bing / Wallhaven / Wikimedia); "" = <thư mục đầu tiên>/online (lib/onlinewall.js)
        transition: 700,                 // ms crossfade
        transitionType: "random",
        fit: "cover", fitPerScreen: {},  // cover (lấp đầy, cắt) | contain (vừa khung, viền đen) | blur (vừa khung, viền là chính hình làm mờ); fitPerScreen: { "<màn>": "blur" } (lib/wallpaper.js fitFor)
        video: { enabled: true, muted: true, backend: "mpvpaper", fps: 30, idlePauseMin: 0, releaseAfterMin: 5, resolution: null, resolutionPerScreen: {}, pause: "windows", matchScreen: true }, // pause: tạm dừng video khi có cửa sổ che (windows | fullscreen | never); matchScreen: bản thu nhỏ theo độ phân giải màn; // backend: mpvpaper | qt; fps: 30 (mặc định: 2 màn 60 fps → 34 W, 30 fps → 21 W) | 0 = gốc | 24 (giới hạn khung, mpvpaper); resolution: null = auto (theo màn hình); resolutionPerScreen: { "DP-1": 1080 } ghi đè từng màn | 720 | 1080 | 1440 | 2160 | source (scripts/video-scale.sh)
        rotate: { enabled: false, minutes: 30 },
        rules: [],                       // 6.99: [{ name, match: "all" | "any", conds: [{ kind: time | sun | weather | power | battery | screens | output, … }], walls: ["<tệp hoặc thư mục>"], off? }] — quy tắc đầu tiên đúng chọn hình từ danh sách của nó; không quy tắc nào đúng → hình trước đó (lib/wallrules.js)
        backdrop: true                   // ảnh mờ làm nền overview của niri
    },
    location: { auto: false, weather: true, timezone: "ask" },   // 6.112.2: vị trí theo IP (ipinfo.io, dự phòng ipapi.co; chỉ khi công tắc vị trí không tắt) — weather: thời tiết theo vị trí thay cho weather.city · timezone: off | ask (thông báo có nút) | auto (timedatectl, polkit có thể hỏi mật khẩu)
    weather: { city: "", unit: "c", interval: 30, coords: null, alerts: true, cities: [] },   // interval: phút giữa hai lần cập nhật · city trống = chưa đặt vị trí · coords: { lat, lon } của city, Weather tự ghi khi tra thành phố (làm tròn 2 số lẻ) — cho appearance.auto.mode "sun" (6.1) · alerts (6.75.2): thông báo cảnh báo suy từ dự báo (nóng, UV, mưa to, dông, gió, rét, tuyết — lib/weather.js alerts) · cities (6.75.3): thành phố thêm, mỗi nơi một thẻ trong tab Thời tiết (tối đa 6)
    desktop: {
        clock: { enabled: true, position: "top-left", face: "big" },   // face: big | minimal | stacked — desktop.clock/weather/visualiser (trừ bars): chỉ bố cục widget ban đầu (lib/widgets.js migrateLegacy)
        weather: { enabled: true },                                     // dưới đồng hồ desktop (cần weather.city)
        visualiser: { enabled: true, bars: 220, height: 300, style: "bars" },   // style: bars | centered | wave
        widgetScreens: []
    },
    bootSplash: {                    // Plymouth (Settings → Ngày giờ & khởi động, lib/plymouth.js)
        video: { source: "wallpaper", file: "", seconds: 4, width: 960, fps: 20, loop: true }
    },
    switcher: { style: "carousel" },   // 6.94: Alt+Tab — carousel | grid | compact (lib/switcher.js)
    configBackup: { every: 0, keep: 10 },   // 6.91: sao lưu config.json theo phiên bản (~/.local/state/hoangducdt/config-backups): every 0 (tay / lệnh) | 1 | 24 | 168 giờ; giữ keep bản mới nhất (3–100) — lib/cfgbackup.js
    screenshot: { translateTo: "auto", ankiDeck: "Default", editor: "builtin" },   // 6.113: dịch chữ trên màn (OCR): auto (chữ Việt → English, còn lại → tiếng Việt) | vi | en | zh | ja | ko | fr | de | es | ru | th (lib/translate.js LANGS) · ankiDeck (6.113.3): bộ thẻ Anki cho từ tra trên màn dịch (AnkiConnect) · editor (6.134.2): "Chỉnh sửa ảnh chụp gần nhất" mở builtin (modules/annotate) | external (satty / swappy)
    lockScreen: { screenshot: false },   // 6.89: màn khoá lấy nền là ảnh chụp từng màn ngay trước khi khoá, làm mờ (ShellState.lock, lib/lock.js shotArgv); màn đăng nhập giữ hình nền của nó
    sddm: {                          // màn hình đăng nhập (Settings → Đăng nhập, lib/sddm.js)
        background: "wallpaper",     // wallpaper (hình nền hiện tại) | file | color
        file: "",
        dim: 0.35,
        position: "center",          // left | center | right
        clock: "large",              // large | stacked | minimal | none
        buttons: { power: true, reboot: true, suspend: true, session: true, keyboard: false },
        layout: null                 // bố cục widget (sddm/hoangducdt/layout.js), dùng chung cho màn khoá; null = theo position/clock
    },
    ai: {
        provider: "ollama",          // ollama | openai | anthropic | gemini
        providers: {
            ollama: { endpoint: "http://localhost:11434", model: "llama3.2" },
            openai: { endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini" },
            anthropic: { endpoint: "https://api.anthropic.com", model: "claude-sonnet-5-5" },
            gemini: { endpoint: "https://generativelanguage.googleapis.com", model: "gemini-2.5-flash" }
        },
        allowActions: false,         // cho phép AI đề xuất thao tác hệ thống (luôn cần xác nhận)
        historyMessages: 20,         // số tin nhắn gần nhất gửi kèm mỗi câu hỏi
        mode: "manual", effort: null, think: null, systemMode: false,
        panelWidth: 640,
        commandTimeout: 120,         // giây cho một lệnh AI đề xuất
        voice: { engine: "local", lang: "auto", model: "base", autoSend: false }
    },
    look: { iconPrimary: "", iconSecondary: "" },   // bộ icon chính + phụ (services/SysLook.qml)
    sounds: { enabled: true, volume: 0.5, pack: "soft", custom: {} },   // hiệu ứng âm thanh giao diện (lib/sounds.js)
    googleDriveSell: { pauseMetered: true, pauseSaver: true }, // 6.160.5: như oneDriveSell, cho Google Drive
    oneDriveSell: { pauseMetered: true, pauseSaver: true },   // 6.159.11.9: OneDrive của Sell tự tạm dừng khi mạng tính phí / tiết kiệm pin (lib/onedrivesell.js autoStep)
    scratchTerminal: { edge: "top", lines: 25, opacity: 90, hideOnFocusLoss: false },   // 6.25: terminal thả xuống (kitty quick-access-terminal, lib/scratchterm.js)
    winSession: { autoSave: false, autoRestore: false },   // 6.32: lưu cửa sổ đang mở trước khi tắt máy / khởi động lại / đăng xuất (menu nguồn); mở lại lúc khởi động khi chưa có cửa sổ (lib/winsession.js)
    trash: { autoDays: 0 },          // 6.28: xoá hẳn mục nằm trong thùng rác quá N ngày (0 = tắt; lib/trash.js expired)
    defaultApps: { custom: [] },     // 6.23: loại MIME thêm tay ở Cài đặt → Ứng dụng (lib/mimeapps.js); ứng dụng mặc định lưu ở mimeapps.list qua xdg-mime
    general: { performance: false, performanceOnBattery: true, terminal: "kitty", avatar: "", emacsKeys: true }   // 6.106: Ctrl+A/E/U/K/W/Y trong ô nhập
};

if (typeof module !== "undefined") module.exports = { DEFAULTS };
