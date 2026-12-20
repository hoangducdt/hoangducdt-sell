import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC
import Quickshell
import Quickshell.Widgets
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/fuzzy.js" as Fz
import "../../lib/styles.js" as Styles
import "../../lib/processes.js" as Ps
import "../../lib/launcher.js" as L
import "../../lib/ssh.js" as SshL
import "../../lib/games.js" as GamesL
import "../../lib/mux.js" as MuxL
import "../../lib/run.js" as RunL
import "../../lib/storage.js" as Sto
import "../../lib/filepreview.js" as Fp
import "../../lib/emoji.js" as Em
import "../../lib/wallpaper.js" as W
import "../../lib/recentfiles.js" as Rf
import "../../lib/translate.js" as Tr
import "../../lib/ai.js" as A
import "../../lib/binds.js" as Binds
import "../../lib/kdl.js" as Kdl
import "../../lib/settingsindex.js" as SI
import "../../lib/proc.js" as Proc
import "../../lib/agenda.js" as Ag
import "../../lib/clipkind.js" as Ck
import "../../lib/clipboard.js" as Cb
import "../../lib/cliptags.js" as Tg
import "../../lib/rss.js" as Rss
import "../../lib/session.js" as Arm
import "../../lib/highlight.js" as Hl
import "../../lib/todos.js" as Td
import "../../lib/snippets.js" as Sn
import "../../lib/scriptprov.js" as Sp
import "../../lib/kdeconnect.js" as K
import "../../lib/vpnextra.js" as V
import "../../lib/localsend.js" as LS

// Launcher. Prefixes: (none) apps + calculator · ">" commands · "#" windows · "~" wallpapers ·
// ";" clipboard · ":" emoji · "*" recent files · "?" web search · "/" lists the prefixes.
// Empty search: views (all / recent / pinned / categories), list or grid, right click = app menu.
DrawerWindow {
    id: win

    open: ShellState.openPanel === "launcher"
    readonly property string text: search.text
    // 6.66: providers turned off (their prefix is plain text) and their order in "/"; a prefix the launcher was
    // opened with (a key / IPC: Mod+V → ";") works even when turned off, until it closes
    property string openedWith: ""
    // 6.66.1: the user's script providers (lib/scriptprov.js, services/ScriptSearch.qml), mode "script:<prefix>"
    readonly property var scriptProvs: Sp.normalise(Config.get("launcher.scriptProviders", []), L.builtinPrefixes())
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string scriptProvsKey: JSON.stringify(scriptProvs)
    readonly property var provOff: [].concat(Config.get("launcher.providersOff", [])).filter(m => typeof m === "string")
        .filter(m => !openedWith || L.providerList([], [], scriptProvs).find(p => p.mode === m)?.prefix !== openedWith)
    readonly property bool calcOn: provOff.indexOf("apps") < 0     // ("=" is the calculator in the app search)
    readonly property var pp: L.parsePrefix(text, provOff, scriptProvs)
    readonly property string mode: Dmenu.active ? "dmenu" : pp.mode   // 6.12: a list piped in, no prefixes
    readonly property string term: Dmenu.active ? text : pp.term

    property string view: "all"   // all | recent | pinned | categories (pinned only when something is pinned)
    property string category: L.CATEGORIES[0].id
    readonly property bool gridMode: Config.get("launcher.grid", false)
    readonly property bool browsing: mode === "apps" && text === ""
    // Grid only for plain app lists (no calculator / web rows mixed in)
    readonly property bool useGrid: gridMode && mode === "apps" && results.length > 0 && results.every(r => !!r.entry)
    readonly property bool emojiMode: mode === "emoji"      // its own catalogue and grid (EmojiGrid.qml)
    readonly property bool emojiGrid: emojiMode && gridMode   // (list or grid: the same choice as the apps')
    property string emojiGroup: ""
    readonly property int cols: Math.max(3, Math.floor((card.panelWidth - Theme.padding.large * 2) / (emojiMode ? 60 : 112)))
    property int sel: 0
    property var menuEntry: null       // app whose context menu is open
    readonly property string engine: Config.get("launcher.webEngine", "google")
    readonly property var views: [{ id: "all", label: I18n.tr("Tất cả"), icon: "apps" }, { id: "recent", label: I18n.tr("Gần đây"), icon: "history" },
                                  { id: "pinned", label: I18n.tr("Đã ghim"), icon: "push_pin" }, { id: "categories", label: I18n.tr("Danh mục"), icon: "category" }]
                                 .filter(v => v.id !== "pinned" || Apps.pinned.length > 0)
    // 5.96.1: a tool a mode needs, installed from its row (repo package, pkexec): the progress shown in
    // Settings → Phần mềm, as for a package of the "+" mode
    // a per-screen bar / dock key set for the launcher's screen when it has its own, else the common one
    // (audit 11 R3#4: Config.set changed only the common value — no effect on a screen with its own)
    function setScoped(section: string, key: string, value: var): void {
        const sc = Config.screenHas(section, ShellState.panelScreen, key) ? ShellState.panelScreen : "";
        Config.setForScreen(section, sc, key, value);
    }
    function installNeeded(names: var): void {
        if (!Software.installPackages(names))
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không cài được %1").arg(names.join(", ")), I18n.tr("Đang có việc cài / cập nhật khác."), { icon: "dialog-warning" }));
        else { ShellState.settingsPage = "Hệ thống › Cập nhật hệ thống"; ShellState.settingsOpen = true; }
    }
    function startView(): string {
        const d = Config.get("launcher.defaultView", "all");
        return views.some(v => v.id === d) ? d : "all";
    }

    function appRow(a: var): var {
        return { title: a.name, subtitle: a.comment || a.genericName || "", appIcon: a.icon, entry: a,
                 pinned: Apps.pinned.indexOf(a.id) >= 0, run: () => Apps.launch(a), runNew: () => Apps.launchNew(a) };
    }
    function webRows(q: string): var {
        const first = L.ENGINES.find(e => e.id === win.engine) ?? L.ENGINES[0];
        const order = [first].concat(L.ENGINES.filter(e => e !== first));
        return order.map(e => ({ title: I18n.tr("Tìm “%1” trên %2").replace("%1", q).replace("%2", e.label), subtitle: L.webUrl(e.id, q), icon: "travel_explore",
                                 run: () => Qt.openUrlExternally(L.webUrl(e.id, q)) }));
    }

    readonly property var commands: {
        const list = [
            { title: I18n.tr("Chọn hình nền"), subtitle: I18n.tr("Mở carousel hình nền"), icon: "wallpaper", run: () => ShellState.toggle("wallpaper", "") },
            { title: I18n.tr("Hình nền tiếp theo"), subtitle: I18n.tr("Ngẫu nhiên từ thư viện"), icon: "shuffle", run: () => Wallpaper.next() },
            { title: Theme.light ? I18n.tr("Chế độ tối") : I18n.tr("Chế độ sáng"), subtitle: I18n.tr("Đổi sáng / tối"), icon: Theme.light ? "dark_mode" : "light_mode",
              run: () => Config.set("appearance.mode", Theme.light ? "dark" : "light") },
            { title: I18n.tr("Đầu ra âm thanh tiếp theo"), subtitle: Audio.outputLabel, icon: "speaker", run: () => Audio.cycleOutput(1) },
            { title: Notifs.dnd ? I18n.tr("Tắt Không làm phiền") : I18n.tr("Bật Không làm phiền"), subtitle: I18n.tr("Thông báo"), icon: "do_not_disturb_on", run: () => Notifs.toggleDnd() },
            { title: I18n.tr("Không làm phiền 15 phút"), subtitle: I18n.tr("Tự tắt khi hết giờ"), icon: "do_not_disturb_on", run: () => Notifs.setDndFor(15) },
            { title: I18n.tr("Không làm phiền 1 giờ"), subtitle: I18n.tr("Tự tắt khi hết giờ"), icon: "do_not_disturb_on", run: () => Notifs.setDndFor(60) },
            { title: I18n.tr("Không làm phiền tới sáng"), subtitle: I18n.tr("Tới giờ hết Giờ yên lặng, hoặc 07:00"), icon: "bedtime", run: () => Notifs.setDndFor("morning") },
            // 6.88 (clipboard.confirmDelete): a second Enter wipes
            { title: win.delArm.armed === "wipe" ? I18n.tr("Enter lần nữa để xoá lịch sử clipboard") : I18n.tr("Xoá lịch sử clipboard"), subtitle: "cliphist wipe",
              icon: win.delArm.armed === "wipe" ? "warning" : "delete_sweep", keep: Clipboard.confirmDelete,
              run: () => { if (!win.confirmed("wipe", false)) return; Clipboard.wipe(); if (Clipboard.confirmDelete) win.close(); } },
            { title: Clipboard.paused ? I18n.tr("Tiếp tục ghi lịch sử clipboard") : I18n.tr("Tạm dừng ghi lịch sử clipboard"), subtitle: I18n.tr("Chế độ riêng tư: thứ chép lúc dừng không được lưu"), icon: Clipboard.paused ? "content_paste_go" : "content_paste_off", run: () => Clipboard.setPaused(!Clipboard.paused) },
            { title: I18n.tr("Chụp màn hình (vùng)"), subtitle: "niri screenshot", icon: "screenshot_region", run: () => Screenshot.later("region") },
            { title: I18n.tr("Chụp toàn màn hình"), subtitle: "niri screenshot-screen", icon: "fullscreen", run: () => Screenshot.later("screen") },
            { title: I18n.tr("Chụp cửa sổ"), subtitle: "niri screenshot-window", icon: "web_asset", run: () => Screenshot.later("window") },
            { title: I18n.tr("Chỉnh sửa ảnh chụp gần nhất"), subtitle: I18n.tr("Mũi tên, chữ, làm mờ, cắt — đổi trình ở Cài đặt → Ứng dụng mặc định"), icon: "edit", run: () => Screenshot.editLatest() },
            { title: I18n.tr("Lấy màu trên màn hình"), subtitle: I18n.tr("Copy mã hex"), icon: "colorize", run: () => Screenshot.later("color") },
            { title: NightLight.enabled ? I18n.tr("Tắt ánh sáng đêm") : I18n.tr("Bật ánh sáng đêm"), subtitle: "wlsunset", icon: "nightlight", run: () => NightLight.toggle() },
            { title: Idle.caffeine ? I18n.tr("Tắt giữ màn hình sáng") : I18n.tr("Giữ màn hình sáng"), subtitle: I18n.tr("Chặn tắt màn hình"), icon: "coffee", run: () => Idle.setCaffeine(!Idle.caffeine, 0) },
            { title: I18n.tr("Giữ màn hình sáng 30 phút"), subtitle: I18n.tr("Tự tắt khi hết giờ"), icon: "coffee", run: () => Idle.setCaffeine(true, 30) },
            { title: I18n.tr("Giữ màn hình sáng 1 giờ"), subtitle: I18n.tr("Tự tắt khi hết giờ"), icon: "coffee", run: () => Idle.setCaffeine(true, 60) },
            { title: I18n.tr("Giữ màn hình sáng 2 giờ"), subtitle: I18n.tr("Tự tắt khi hết giờ"), icon: "coffee", run: () => Idle.setCaffeine(true, 120) },
            { title: Focus.active ? I18n.tr("Tắt chế độ tập trung") : I18n.tr("Chế độ tập trung"), subtitle: I18n.tr("Không làm phiền, ẩn bar/dock, Pomodoro"), icon: "center_focus_strong", run: () => Focus.toggle() },
            { title: GameMode.active ? I18n.tr("Tắt chế độ chơi game") : I18n.tr("Chế độ chơi game"), subtitle: I18n.tr("Không làm phiền, giữ màn hình sáng, hiệu năng, tắt hiệu ứng niri"), icon: "sports_esports", run: () => GameMode.toggle() },
            { title: I18n.tr("Bảng phím tắt"), subtitle: I18n.tr("Xem mọi phím tắt, có tìm kiếm (Mod+/)"), icon: "keyboard", run: () => ShellState.toggle("cheatsheet", "") },
            { title: I18n.tr("Menu nguồn"), subtitle: I18n.tr("Tắt máy, khởi động lại, ngủ, đăng xuất"), icon: "power_settings_new", run: () => ShellState.toggle("session", "") },
            { title: I18n.tr("Bảng hệ thống"), subtitle: I18n.tr("Âm lượng, độ sáng, wifi, bluetooth"), icon: "tune", run: () => ShellState.openSyspanel("main") },
            { title: I18n.tr("Nạp lại shell"), subtitle: I18n.tr("Nạp lại cấu hình"), icon: "refresh", run: () => Quickshell.reload(false) }
        ];
        for (const s of Styles.names())
            list.push({ title: I18n.tr("Kiểu giao diện: ") + s, subtitle: s === Theme.styleName ? I18n.tr("Đang dùng") : I18n.tr("Đổi kiểu giao diện"), icon: "palette",
                        run: () => Config.set("appearance.style", s) });
        for (const f of ["default", "classic", "stacked", "badge"])
            list.push({ title: I18n.tr("Đồng hồ: ") + f, subtitle: I18n.tr("Kiểu đồng hồ trên bar"), icon: "schedule",
                        run: () => win.setScoped("bar", "clock.face", f) });
        if (Screenshot.canQr)
            list.push({ title: I18n.tr("Quét mã QR trên màn hình"), subtitle: I18n.tr("Chọn vùng → copy nội dung (zbarimg)"), icon: "qr_code_scanner", run: () => Screenshot.later("qr") });
        if (Screenshot.canOcr)
            list.push({ title: I18n.tr("Nhận dạng chữ trên màn hình (OCR)"), subtitle: I18n.tr("Chọn vùng → copy chữ (tesseract)"), icon: "document_scanner", run: () => Screenshot.later("ocr") });
        list.push({ title: I18n.tr("Terminal tại thư mục này"), subtitle: I18n.tr("Thư mục của cửa sổ đang dùng · Mod+Alt+Return"), icon: "terminal", run: () => WindowCwd.terminal() });   // 6.122
        list.push({ title: I18n.tr("Bàn công cụ chơi game"), subtitle: I18n.tr("Âm lượng từng app, mic / Discord, đồng hồ bấm giờ, ghi chú — nổi trên game"), icon: "sports_esports", run: () => { GameHud.deskOpen = true; } });   // 6.115
        if (Screenshot.canOcr && Ai.enabled)   // 6.113: the translation laid over the screen
            list.push({ title: I18n.tr("Dịch chữ trên màn hình"), subtitle: I18n.tr("OCR rồi dịch bằng AI, phủ bản dịch lên chỗ cũ"), icon: "translate", run: () => OcrTranslate.start() });
        // 6.100: find my phone (KDE Connect): one row for the first online phone, or a ring + a ping row per
        // phone when there are several (the list the system panel read last; ringing reads it again)
        if (KdeConnect.available || !KdeConnect.listed) {
            const rows = K.findRows(KdeConnect.devices);
            if (rows.length > 2)
                for (const r of rows)
                    list.push({ title: (r.kind === "ring" ? I18n.tr("Tìm điện thoại: ") : I18n.tr("Ping điện thoại: ")) + r.name, subtitle: "KDE Connect",
                                icon: r.kind === "ring" ? "ring_volume" : "notifications_active", run: () => KdeConnect.find(r.id, r.kind) });
            else {
                list.push({ title: I18n.tr("Tìm điện thoại"), subtitle: I18n.tr("Đổ chuông điện thoại đang kết nối (KDE Connect)"), icon: "ring_volume", run: () => KdeConnect.find("", "ring") });
                list.push({ title: I18n.tr("Ping điện thoại"), subtitle: I18n.tr("Gửi một thông báo tới điện thoại (KDE Connect)"), icon: "notifications_active", run: () => KdeConnect.find("", "ping") });
            }
        }
        // 6.101: quick DNS for the connection in use
        if (Network.primary)
            for (const d of V.DNS_PRESETS.concat(Config.get("network.dnsCustom", "") ? [V.DNS_CUSTOM] : []))
                list.push({ title: I18n.tr("DNS: ") + I18n.tr(d.label), subtitle: VpnExtra.dnsChoice === d.id ? I18n.tr("Đang dùng") : (VpnExtra.dnsGlobalMode ? I18n.tr("Đổi DNS của mọi kết nối") : I18n.tr("Đổi DNS của kết nối đang dùng")), icon: "dns",
                            run: () => VpnExtra.switchDns(d.id) });
        list.push({ title: I18n.tr("Chat với AI"), subtitle: I18n.tr("Mở trợ lý AI"), icon: "smart_toy", run: () => ShellState.toggle("ai", "") });
        list.push({ title: I18n.tr("Cài đặt"), subtitle: I18n.tr("Cài đặt shell và hệ thống"), icon: "settings", run: () => ShellState.settingsOpen = true });
        list.push({ title: I18n.tr("Tạo mã QR / mã vạch"), subtitle: I18n.tr("QR, Code 128, EAN-13, Data Matrix, PDF417 (zint)"), icon: "qr_code_2",
                    run: () => { ShellState.quickTab = 5; ShellState.toggle("quickactions", ""); } });
        list.push({ title: I18n.tr("Công cụ nhanh"), subtitle: I18n.tr("Máy tính, ghi chú, hẹn giờ, tài nguyên, vẽ"), icon: "construction", run: () => ShellState.toggle("quickactions", "") });
        list.push({ title: I18n.tr("Dashboard"), subtitle: I18n.tr("Media, hiệu năng, thời tiết, lịch"), icon: "dashboard", run: () => ShellState.toggle("dashboard", "") });
        for (const f of ["pills", "sliding", "numbers", "dots", "pacman", "morph", "trace", "columns", "apps"])
            list.push({ title: I18n.tr("Workspace: ") + f, subtitle: I18n.tr("Kiểu hiển thị workspace"), icon: "view_week",
                        run: () => win.setScoped("bar", "workspaces.face", f) });
        return list.concat(paletteRows);
    }
    // command palette (5.56): niri actions (a fixed list, lib/launcher.js NIRI_ACTIONS — with the key
    // bound to each) and every Settings row (lib/settingsindex.js → opens Settings searching it).
    // Re-read only when the niri config text changes, not per keystroke.
    readonly property var paletteRows: {
        const binds = Binds.listBinds(NiriConf.sellKdl, Kdl.parse).concat(Binds.listBinds(NiriConf.userKdl, Kdl.parse));
        const rows = L.NIRI_ACTIONS.map(a => {
            const key = L.bindKeyFor(binds, a.action);
            return { title: I18n.tr(Binds.NIRI[a.action]), subtitle: "niri" + (key ? "  ·  " + key : ""), icon: a.icon, run: () => Niri.action(a.action) };
        });
        for (const r of L.paletteSettings(SI.ENTRIES, x => I18n.tr(x)))
            rows.push({ title: r.title, subtitle: r.subtitle, icon: r.icon, run: () => { ShellState.settingsQuery = r.query; ShellState.settingsOpen = true; } });
        return rows;
    }

    // (keyed rows: the views keep their delegates when an equal list comes again — L.rowKeys)
    readonly property var results: L.rowKeys(rawResults)
    readonly property var rawResults: {
        if (mode === "dmenu")
            return Fz.rank(term, Dmenu.items, t => [t], () => 0).slice(0, 200).map(t => ({ title: t, icon: "list", keep: true, run: () => { Dmenu.answer(t); win.close(); } }))
                .concat(term && !Dmenu.items.some(t => t === term) ? [{ title: term, subtitle: I18n.tr("Trả về chữ đã gõ"), icon: "keyboard", keep: true, run: () => { Dmenu.answer(term); win.close(); } }] : []);
        if (mode === "providers")
            return L.providerList(Config.get("launcher.providerOrder", []), provOff, scriptProvs).filter(p => p.on).map(p => ({ title: p.prefix + "   " + I18n.tr(p.label), subtitle: I18n.tr("Enter để dùng tiền tố ") + p.prefix, icon: p.icon, keep: true,
                                           run: () => { search.text = p.prefix; } }))
                .concat(L.SLASH.map(c => ({ title: "/" + c.word + "   " + I18n.tr(c.label), subtitle: I18n.tr("Enter để gõ lệnh /") + c.word, icon: c.icon, keep: true,
                                            run: () => { search.text = "/" + c.word + " "; } })));
        if (mode === "commands")
            return Fz.rank(term, commands, c => [c.title, c.subtitle], () => 0);
        if (mode === "windows") {
            // N1: ws:N / app:x filter; Delete closes, Ctrl+F floats, Ctrl+S makes it sticky (6.38), Ctrl+1…9 moves the selected window;
            // with a filter, a first row closes every window it matches (Enter twice)
            const q = L.windowQuery(term);
            const list = L.filterWindows(Niri.windows, Niri.workspaces, q);
            const rows = Fz.rank(q.text, list, w => [w.title ?? "", w.app_id ?? ""], () => 0).slice(0, 50).map(w => ({
                title: w.title || w.app_id, subtitle: (w.app_id ?? "") + "  ·  workspace " + (Niri.workspaces.find(x => x.id === w.workspace_id)?.idx ?? "?") + (Sticky.has(w) ? "  ·  " + I18n.tr("dính") : ""),
                appIcon: Apps.lookup(w.app_id ?? "")?.icon ?? w.app_id, windowId: w.id, run: () => Niri.focusWindow(w.id) }));
            if ((q.ws || q.app) && rows.length > 1) {
                const ids = rows.map(r => r.windowId);
                rows.unshift({ title: (closeAllArmed ? I18n.tr("Enter lần nữa để đóng %1 cửa sổ") : I18n.tr("Đóng %1 cửa sổ đang lọc")).arg(ids.length),
                               subtitle: I18n.tr("Ứng dụng có thể hỏi lưu trước khi đóng"), icon: closeAllArmed ? "warning" : "close", keep: true,
                               run: () => { if (!win.closeAllArmed) { win.closeAllArmed = true; return; } win.closeAllArmed = false; for (const id of ids) Niri.action(...L.windowArgv("close", id)); } });
            }
            return rows;
        }
        if (mode === "wallpapers")
            return Fz.rank(term, Wallpaper.files, f => [W.baseName(f), f.split("/").slice(-2, -1)[0] ?? ""], () => 0).slice(0, 40).map(f => ({
                title: W.baseName(f), subtitle: f, image: W.kind(f) === "video" ? (Thumbs.get(f) || "").replace(/^file:\/\//, "") : f,
                run: () => Wallpaper.set(f, []) }));
        if (mode === "web")
            return term ? webRows(term) : [{ title: I18n.tr("Gõ nội dung cần tìm sau dấu ?"), subtitle: I18n.tr("Mặc định: ") + (L.ENGINES.find(e => e.id === engine)?.label ?? "Google"), icon: "travel_explore", keep: true, run: () => {} }];
        if (mode === "translate") {
            if (!Ai.enabled)   // (audit 5 R4#1)
                return [{ title: I18n.tr("Tính năng AI đang tắt"), subtitle: I18n.tr("Bật lại trong Cài đặt → Tính năng"), icon: "translate", keep: true, run: () => {} }];
            // 5.44: one row; Enter sends it (never while typing) and opens the AI panel
            const q = Tr.parse(term), where = Tr.target(Ai.provider, Ai.cli);
            if (!where)
                return [{ title: I18n.tr("Dịch nhanh cần Ollama hoặc một dịch vụ API"), subtitle: I18n.tr("Agent CLI (Claude Code, Codex) có thể chạy lệnh — đổi nhà cung cấp trong Cài đặt → AI"), icon: "translate", keep: true, run: () => {} }];
            if (!q.text)
                return [{ title: I18n.tr("Gõ chữ cần dịch sau dấu ! (mã ngôn ngữ tuỳ chọn: !en, !ja…)"), subtitle: I18n.tr("Không có mã: tiếng Việt → English, còn lại → tiếng Việt"), icon: "translate", keep: true, run: () => {} }];
            return [{ title: I18n.tr("Dịch sang %1: ").arg(Tr.NAMES[q.to]) + q.text,
                      subtitle: where === "local" ? I18n.tr("Enter: dịch trên máy này (Ollama)") : I18n.tr("Enter: gửi tới %1 để dịch").arg(A.PROVIDERS[Ai.provider]?.label ?? Ai.provider),
                      icon: "translate", run: () => { Ai.translate(q.text, q.to); ShellState.toggle("ai", ""); } }];
        }
        if (mode === "files") {
            const hits = Fz.rank(term, RecentFiles.list, f => [f.name, f.dir], f => f.time).slice(0, 50);
            if (hits.length === 0)
                return [{ title: RecentFiles.list.length ? I18n.tr("Không có kết quả") : I18n.tr("Chưa có tệp nào được mở gần đây"),
                          subtitle: I18n.tr("Danh sách do các ứng dụng ghi (recently-used.xbel)"), icon: "history", keep: true, run: () => {} }];
            return hits.map(f => ({ title: f.name, subtitle: f.dir + "  ·  " + Qt.formatDateTime(new Date(f.time), "dd/MM/yyyy hh:mm"),
                                    icon: Rf.iconFor(f.mime), folder: f.path, run: () => RecentFiles.open(f.path) }));
        }
        if (mode === "find") {
            // files anywhere in home (5.80): plocate / fd, searched while typing (services/FileSearch)
            if (FileSearch.missing)
                return [{ title: I18n.tr("Chưa cài công cụ tìm tệp"), subtitle: I18n.tr("Enter: cài fd (có thể hỏi mật khẩu)"), icon: "search_off", run: () => win.installNeeded(["fd"]) }];
            if (term.trim().length < 2)
                return [{ title: I18n.tr("Gõ ít nhất 2 ký tự tên tệp hoặc thư mục"), subtitle: I18n.tr("Tìm trong thư mục nhà, bỏ qua thư mục ẩn (gõ . đầu để tìm cả thư mục ẩn)"), icon: "search", keep: true, run: () => {} }];
            if (FileSearch.shown !== term.trim())
                return [{ title: I18n.tr("Đang tìm…"), subtitle: "", icon: "hourglass_top", keep: true, run: () => {} }];
            if (!FileSearch.results.length)
                return [{ title: I18n.tr("Không có kết quả"), subtitle: "", icon: "search_off", keep: true, run: () => {} }];
            return Fz.rank(term, FileSearch.results, f => [f.name, f.dir], () => 0, true).map(f => ({
                title: f.name, subtitle: f.dir + I18n.tr("  ·  Ctrl+Enter mở thư mục"), icon: "description", folder: f.path, run: () => FileSearch.open(f.path) }));
        }
        if (mode === "packages") {
            // 6.39: repo / Flatpak / AUR packages (services/PkgSearch); Enter installs (Software.install)
            if (term.trim().length < 2)
                return [{ title: I18n.tr("Gõ ít nhất 2 ký tự tên gói"), subtitle: PkgSearch.aur ? I18n.tr("Tìm trong kho pacman, Flatpak và AUR") : I18n.tr("Tìm trong kho pacman và Flatpak"), icon: "deployed_code", keep: true, run: () => {} }];
            if (PkgSearch.shown !== term.trim())
                return [{ title: I18n.tr("Đang tìm…"), subtitle: "", icon: "hourglass_top", keep: true, run: () => {} }];
            if (!PkgSearch.results.length)
                return [{ title: I18n.tr("Không có kết quả"), subtitle: "", icon: "search_off", keep: true, run: () => {} }];
            return PkgSearch.results.map(p => ({
                title: p.name + (p.version ? "  " + p.version : ""),
                subtitle: (p.src === "pacman" ? p.repo : p.src === "flatpak" ? "Flatpak · " + p.remote : "AUR")
                          + (p.installed ? "  ·  " + I18n.tr("đã cài") : "  ·  " + (p.src === "aur" ? I18n.tr("Enter: cài trong terminal") : I18n.tr("Enter: cài")))
                          + (p.desc ? "  ·  " + p.desc : ""),
                icon: p.installed ? "check_circle" : p.src === "flatpak" ? "package_2" : p.src === "aur" ? "construction" : "deployed_code",
                keep: p.installed,
                run: () => {
                    if (p.installed) return;
                    if (!Software.install(p))
                        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không cài được %1").arg(p.name),
                            p.src === "aur" && !Updates.result.helper ? I18n.tr("Cần paru hoặc yay để cài gói AUR.") : I18n.tr("Đang có việc cài / cập nhật khác."), { icon: "dialog-warning" }));
                    else if (p.src !== "aur") { ShellState.settingsPage = "Hệ thống › Cập nhật hệ thống"; ShellState.settingsOpen = true; }
                } }));
        }
        if (mode === "agenda") {
            // 6.48: open tasks of the notes, then the coming events (30 days; a year while searching)
            const now = Date.now();
            const its = Ag.items(Notes.text, Events.between(now - 86400000, now + (term.trim() ? 365 : 30) * 86400000), term, now, Td);
            const hits = Fz.rank(term, its, x => [Ag.hay(x)], () => 0, true).slice(0, 60);   // (keepOrder: tasks, then events by time)
            if (!hits.length)
                return [{ title: its.length ? I18n.tr("Không có kết quả") : I18n.tr("Không có việc cần làm hay sự kiện nào sắp tới"),
                          subtitle: I18n.tr("Việc cần làm: dòng “- [ ] …” trong ghi chú nhanh · lịch: Cài đặt → Ngày giờ & khởi động"), icon: "event_busy", keep: true, run: () => {} }];
            return hits.map(x => x.kind === "task" ? {
                title: x.title, icon: x.done ? "check_box" : "check_box_outline_blank", keep: true,
                subtitle: (x.due ? (Td.dueLabel(x.due, x.allDay, now).overdue ? I18n.tr("Quá hạn ") : "") + Td.dueLabel(x.due, x.allDay, now).text + "  ·  " : "") + (x.done ? I18n.tr("Enter: bỏ đánh dấu xong") : I18n.tr("Enter: đánh dấu xong")),
                run: () => Notes.set(Td.toggle(Notes.text, x.line))
            } : {
                title: x.title, icon: x.link ? "video_call" : "event", keep: !x.link,
                subtitle: Ag.when(x, now) + (x.location ? "  ·  " + x.location : "") + (x.link ? "  ·  " + I18n.tr("Enter: mở link họp") : ""),
                run: () => { if (/^https?:\/\//i.test(x.link)) Qt.openUrlExternally(x.link); }
            });
        }
        if (mode.startsWith("script:")) {
            const sp = scriptProvs.find(p => p.mode === mode);
            if (!sp) return [];
            const done = ScriptSearch.shown === ScriptSearch.keyOf(sp, term);
            const rows = done ? ScriptSearch.results.map(r => ({ title: r.title, subtitle: r.subtitle || (sp.run ? "" : I18n.tr("Enter để copy")),
                                                                  icon: r.icon || sp.icon, run: () => ScriptSearch.run(sp, r.value) })) : [];
            if (rows.length) return rows;
            return [{ title: !done ? I18n.tr("Đang chạy…") : ScriptSearch.error === "timeout" ? I18n.tr("Lệnh chạy quá 5 giây, đã dừng")
                             : ScriptSearch.error ? I18n.tr("Lệnh lỗi: ") + ScriptSearch.error : I18n.tr("Không có kết quả"),
                      subtitle: sp.prefix + "  ·  " + sp.command, icon: done && ScriptSearch.error ? "error" : sp.icon, keep: true, run: () => {} }];
        }
        if (mode === "bookmarks") {
            // 6.103: browser bookmarks (services/Bookmarks.qml); Enter opens the link
            if (!Bookmarks.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            if (!Bookmarks.items.length)
                return [{ title: Bookmarks.noSqlite ? I18n.tr("Cần sqlite3 để đọc bookmark Firefox") : I18n.tr("Không thấy bookmark nào"),
                          subtitle: "Firefox, Zen, LibreWolf, Chromium, Chrome, Brave, Vivaldi, Edge", icon: "bookmark_remove", keep: true, run: () => {} }];
            return Fz.rank(term, Bookmarks.items, b => [b.title, b.url, b.folder], () => 0).slice(0, 100).map(b => ({
                title: b.title, subtitle: b.url + "  ·  " + b.browser + (b.folder ? " › " + b.folder : ""), icon: "bookmark",
                run: () => Bookmarks.open(b.url) }));
        }
        if (mode === "games") {
            // 6.150: installed games (services/Games.qml): Steam, Heroic, Lutris — covers from their caches
            if (!Games.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            if (!Games.list.length)
                return [{ title: I18n.tr("Không thấy game nào đã cài"), subtitle: "Steam, Heroic, Lutris", icon: "sports_esports", keep: true, run: () => {} }];
            return Fz.rank(term, Games.list, g => [g.title, GamesL.SOURCES[g.source]], () => 0, true).slice(0, 100).map(g => {
                const pt = GamesL.playtime(g.minutes);
                return { title: g.title, image: g.cover, icon: "sports_esports",
                         subtitle: [GamesL.SOURCES[g.source],
                                    pt ? (pt.unit === "h" ? I18n.tr("%1 giờ").arg(pt.n) : I18n.tr("%1 phút").arg(pt.n)) : g.last ? "" : I18n.tr("Chưa chơi"),
                                    g.last ? I18n.tr("chơi lần cuối %1").arg(Qt.formatDate(new Date(g.last * 1000), "dd/MM/yyyy")) : ""].filter(x => x).join("  ·  "),
                         run: () => Games.launch(g) };
            });
        }
        if (mode === "ssh") {
            // 6.104: hosts (services/Ssh.qml): Enter opens ssh in the terminal; a typed [user@]host[:port]
            // not in the list after them; public keys: Enter copies the key
            if (!Ssh.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            const hs = Fz.rank(term, Ssh.hosts, h => [h.name, h.host, h.user], () => 0).slice(0, 100).map(h => ({
                title: h.name, subtitle: "ssh  ·  " + (h.user ? h.user + "@" : "") + (h.host || h.name) + (h.port ? ":" + h.port : "")
                    + "  ·  " + (h.from === "config" ? "~/.ssh/config" : "known_hosts"),
                icon: "dns", run: () => Ssh.connect(h) }));
            const ty = SshL.typed(term);
            if (ty && !Ssh.hosts.some(h => h.name === ty.name))
                hs.push({ title: term.trim(), subtitle: I18n.tr("Kết nối SSH trong terminal"), icon: "terminal", run: () => Ssh.connect(ty) });
            const ks = Fz.rank(term, Ssh.keys, k => [k.name, k.comment, k.type], () => 0).map(k => ({
                title: k.name + ".pub", subtitle: k.type + (k.comment ? "  ·  " + k.comment : "") + "  ·  " + I18n.tr("Enter: chép khoá công khai"),
                icon: "key", run: () => Clipboard.copyText(k.line) }));
            const all = hs.concat(ks);
            return all.length ? all : [{ title: I18n.tr("Không thấy máy SSH nào"), subtitle: I18n.tr("Gõ user@máy để kết nối"),
                                         icon: "dns", keep: true, run: () => {} }];
        }
        if (mode === "run") {
            // 6.111: "$ cmd" — Enter runs it in the background, Ctrl+Enter in the terminal; then the
            // remembered commands holding the words typed (Tab: into the field, Delete: forget).
            // "$  cmd" (a second space) runs without being remembered.
            const raw = text.slice(1).replace(/^ /, ""), cmd = raw.trim();
            const rows = cmd ? [{ title: I18n.tr("Chạy: %1").arg(cmd), icon: "terminal",
                subtitle: I18n.tr("Enter: chạy nền · Ctrl+Enter: trong terminal") + (RunL.secret(raw) ? "  ·  " + I18n.tr("không lưu vào lịch sử")
                          : !RunHistory.keep ? "  ·  " + I18n.tr("lịch sử đang tắt") : ""),
                run: () => RunHistory.run(raw, false), runNew: () => RunHistory.run(raw, true) }] : [];
            for (const c of RunL.matches(RunHistory.history, cmd).slice(0, 50))
                if (c !== cmd) rows.push({ title: c, icon: "history", hist: c,
                    subtitle: I18n.tr("Lịch sử · Enter: chạy · Ctrl+Enter: trong terminal · Tab: sửa · Del: quên"),
                    run: () => RunHistory.run(c, false), runNew: () => RunHistory.run(c, true) });
            return rows.length ? rows : [{ title: I18n.tr("Gõ lệnh shell sau $"), subtitle: I18n.tr("Chạy bằng sh từ thư mục nhà; thêm một dấu cách đầu để không lưu"), icon: "terminal", keep: true, run: () => {} }];
        }
        if (mode === "history") {
            // 6.126: fish / bash / zsh history (services/ShellHistory.qml), newest first; Enter copies
            if (!ShellHistory.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            if (!ShellHistory.entries.length) return [{ title: I18n.tr("Không có lịch sử lệnh"), subtitle: "fish · bash · zsh", icon: "manage_history", keep: true, run: () => {} }];
            const now = Date.now();
            return Fz.rank(term, ShellHistory.entries, x => [x.cmd], () => 0, true).slice(0, 100).map(x => {
                const first = x.cmd.split("\n")[0], more = first !== x.cmd;
                return { title: more ? first + " …" : x.cmd, icon: "manage_history",
                         subtitle: x.shell + (x.when ? "  ·  " + Rss.ago(x.when * 1000, now, s => I18n.tr(s)) : "") + "  ·  " + I18n.tr("Enter: chép"),
                         run: () => ShellHistory.copy(x.cmd) };
            });
        }
        if (mode === "lan") {
            // 6.131.1: LocalSend devices on the network (services/LocalSend.qml); Enter picks a file and
            // sends it; an address typed (devices that do not answer multicast) is a row too
            const rows = [];
            const ip = term.trim();
            if (/^[0-9]{1,3}(\.[0-9]{1,3}){3}$/.test(ip))
                rows.push({ title: I18n.tr("Gửi tới %1").arg(ip), subtitle: I18n.tr("Enter: chọn tệp"), icon: "send",
                            run: () => LocalSend.pickAndSend({ ip, alias: ip, port: 53317, protocol: "https" }) });
            for (const d of Fz.rank(ip, LocalSend.devices, x => [x.alias, x.deviceModel, x.ip], () => 0))
                rows.push({ title: d.alias, icon: LS.iconOf(d.deviceType),
                            subtitle: [d.deviceModel, d.ip].filter(v => v).join("  ·  ") + "  ·  " + I18n.tr("Enter: chọn tệp để gửi"),
                            run: () => LocalSend.pickAndSend(d) });
            if (LocalSend.sending)
                rows.unshift({ title: I18n.tr("Đang gửi tới %1: %2%").arg(LocalSend.target).arg(Math.round(LocalSend.progress * 100)), icon: "upload", keep: true, run: () => {} });
            rows.push(LocalSend.scanning
                ? { title: I18n.tr("Đang tìm thiết bị LocalSend…"), subtitle: I18n.tr("Thiết bị cần mở LocalSend, cùng mạng"), icon: "hourglass_empty", keep: true, run: () => {} }
                : { title: LocalSend.devices.length ? I18n.tr("Tìm lại") : I18n.tr("Không thấy thiết bị nào — tìm lại"),
                    subtitle: I18n.tr("Thiết bị cần mở LocalSend, cùng mạng; tường lửa mở cổng 53317 (UDP, TCP); hoặc gõ địa chỉ IP"), icon: "refresh", keep: true, run: () => LocalSend.scan() });
            return rows;
        }
        if (mode === "mux") {
            // 6.110: tmux / zellij sessions (services/Mux.qml): Enter attaches in the terminal, Ctrl+R puts
            // "<name> > " in the field to rename, Delete twice kills; a new name → a new session per tool
            if (!Mux.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            if (!Mux.tools.length) return [{ title: I18n.tr("Chưa cài tmux hay zellij"), icon: "terminal", keep: true, run: () => {} }];
            const pt = MuxL.parseTerm(term);
            if (pt.rename !== null) {
                const s = Mux.sessions.find(x => x.name === pt.query);
                if (!s) return [{ title: I18n.tr("Không có phiên tên “%1”").arg(pt.query), subtitle: I18n.tr("Ctrl+R trên một phiên để đổi tên"), icon: "search_off", keep: true, run: () => {} }];
                if (!MuxL.renameArgv(s, pt.rename))
                    return [{ title: I18n.tr("Gõ tên mới sau dấu >"), subtitle: s.exited ? I18n.tr("Phiên zellij đã thoát: nối vào trước rồi mới đổi tên được") : I18n.tr("Tên mới: chữ, số, dấu gạch; tmux không nhận dấu : và ."),
                              icon: "edit", keep: true, run: () => {} }];
                return [{ title: I18n.tr("Đổi tên phiên %1 thành %2").arg(s.name).arg(pt.rename), subtitle: s.tool, icon: "edit", keep: true,
                          run: () => { Mux.rename(s, pt.rename); search.text = "/tmux "; } }];
            }
            const rows = Fz.rank(pt.query, Mux.sessions, x => [x.name, x.tool], () => 0).slice(0, 100).map(x => {
                const key = x.tool + ":" + x.name, armed = win.muxArmed === key;
                const st = [x.tool, x.tool === "tmux" ? I18n.tr("%1 cửa sổ").arg(x.windows) : x.info,
                            x.exited ? I18n.tr("đã thoát") : x.attached ? I18n.tr("đang có người nối") : ""].filter(v => v).join("  ·  ");
                return { title: (armed ? I18n.tr("Del lần nữa để xoá phiên: ") : "") + x.name, icon: armed ? "warning" : "terminal", mux: x, armed,
                         subtitle: st + "  ·  " + I18n.tr("Enter: nối vào · Ctrl+R: đổi tên · Del: xoá"), run: () => Mux.attach(x) };
            });
            const q = pt.query;
            for (const t of Mux.tools)
                if (MuxL.validName(t, q) && !Mux.sessions.some(x => x.tool === t && x.name === q))
                    rows.push({ title: I18n.tr("Phiên %1 mới: %2").arg(t).arg(q), subtitle: I18n.tr("Tạo rồi nối vào trong terminal"), icon: "add", run: () => Mux.create(t, q) });
            return rows.length ? rows : [{ title: I18n.tr("Không có phiên nào"), subtitle: I18n.tr("Gõ tên để tạo phiên mới"), icon: "terminal", keep: true, run: () => {} }];
        }
        if (mode === "port") {
            // 6.81: listening ports (services/ProcList.qml); Enter on one of the user's → "/kill :port"
            if (!ProcList.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            const hits = Ps.filterPorts(ProcList.ports, term);
            if (!hits.length) return [{ title: I18n.tr("Không có cổng nào khớp"), subtitle: I18n.tr("Gõ số cổng hoặc tên tiến trình"), icon: "search_off", keep: true, run: () => {} }];
            return hits.slice(0, 80).map(x => ({
                title: ":" + x.port + "   " + x.proto.toUpperCase() + "   " + (x.name ? x.name + "  (pid " + x.pid + ")" : I18n.tr("tiến trình của người dùng khác")),
                subtitle: x.addr + (x.pid ? "  ·  " + I18n.tr("Enter: /kill :%1").arg(x.port) : ""), icon: "lan", keep: true,
                run: () => { if (x.pid) search.text = "/kill :" + x.port; } }));
        }
        if (mode === "kill") {
            // 6.81: the user's processes by name / command line or :port; Enter twice sends TERM, once more KILL
            if (!term.trim()) return [{ title: I18n.tr("Gõ tên tiến trình hoặc :cổng sau /kill"), subtitle: I18n.tr("Chỉ tiến trình của bạn; Enter hai lần để dừng"), icon: "dangerous", keep: true, run: () => {} }];
            if (!ProcList.loaded) return [{ title: I18n.tr("Đang đọc…"), icon: "hourglass_empty", keep: true, run: () => {} }];
            const ts = Ps.killTargets(ProcList.procs, ProcList.ports, term, ProcList.shellPid).slice(0, 60);
            if (!ts.length) return [{ title: I18n.tr("Không có tiến trình nào của bạn khớp"), subtitle: term, icon: "search_off", keep: true, run: () => {} }];
            const act = pids => {
                const key = pids.join(",");
                const force = pids.every(p => ProcList.termed[p]);
                return {
                    armed: killArmed === key, force,
                    run: () => { if (win.killArmed !== key) { win.killArmed = key; return; } win.killArmed = ""; ProcList.kill(pids); }
                };
            };
            const rows = ts.map(p => {
                const a = act([p.pid]);
                return { title: (a.armed ? (a.force ? I18n.tr("Enter lần nữa để buộc dừng (KILL): ") : I18n.tr("Enter lần nữa để dừng: ")) : a.force ? I18n.tr("Vẫn chạy — ") : "") + p.name + "  (pid " + p.pid + ")",
                         subtitle: Ps.memText(p.rss) + "  ·  " + p.args, icon: a.armed ? "warning" : "dangerous", keep: true, run: a.run };
            });
            if (ts.length > 1) {
                const a = act(ts.map(p => p.pid));
                rows.unshift({ title: (a.armed ? I18n.tr("Enter lần nữa để dừng %1 tiến trình") : I18n.tr("Dừng cả %1 tiến trình")).arg(ts.length), subtitle: term,
                               icon: a.armed ? "warning" : "dangerous", keep: true, run: a.run });
            }
            return rows;
        }
        if (mode === "define") {
            // 6.80: Wiktionary definitions (services/Dict.qml); Enter copies a meaning, the last row opens the page
            const w = Dict.word;
            if (!w)
                return [{ title: term.trim() ? I18n.tr("Chỉ gõ một từ hoặc cụm từ (chữ, số, dấu cách, - và ')") : I18n.tr("Gõ từ cần tra sau /define"),
                          subtitle: I18n.tr("Nghĩa giải thích bằng tiếng Anh, từ Wiktionary"), icon: "dictionary", keep: true, run: () => {} }];
            const page = { title: I18n.tr("Mở “%1” trên Wiktionary").arg(w), subtitle: "en.wiktionary.org", icon: "open_in_new", run: () => Dict.openPage(w) };
            if (Dict.shown !== w || Dict.state === "busy")
                return [{ title: I18n.tr("Đang tra…"), subtitle: w, icon: "hourglass_empty", keep: true, run: () => {} }];
            if (Dict.state !== "ok")
                return [{ title: Dict.state === "error" ? I18n.tr("Không tra được (mất mạng?)") : I18n.tr("Không có trong Wiktionary"), subtitle: w, icon: "search_off", keep: true, run: () => {} }, page];
            const rows = [];
            for (const g of Dict.groups)
                for (const d of g.defs)
                    rows.push({ title: d.text, subtitle: g.language + (g.pos ? " · " + g.pos : "") + (d.example ? "  ·  “" + d.example + "”" : "") + "  ·  " + I18n.tr("Enter để copy"),
                                icon: "dictionary", run: () => Clipboard.copyText(d.text) });
            return rows.concat([page]);
        }
        if (mode === "snippets") {
            // 6.65: saved texts (services/Snippets.qml); Enter copies one, fields filled in
            const hits = Fz.rank(term, Snippets.list, x => [x.key, x.label, x.text], () => 0, true);
            if (!hits.length)
                return [{ title: Snippets.list.length ? I18n.tr("Không có kết quả") : I18n.tr("Chưa có đoạn văn mẫu nào"),
                          subtitle: I18n.tr("Enter: thêm trong Cài đặt → Trình mở ứng dụng → Đoạn văn mẫu"), icon: "text_snippet", keep: !!Snippets.list.length,
                          run: () => { if (!Snippets.list.length) { ShellState.settingsPage = "Trình mở ứng dụng"; ShellState.settingsOpen = true; } } }];
            return hits.map(x => ({ title: (x.label || x.key) + "   ·   " + Sn.preview(x.text, 80),
                                    subtitle: "&" + x.key + "  ·  " + I18n.tr("Enter để copy"), icon: "text_snippet", run: () => Snippets.copy(x) }));
        }
        if (mode === "emoji") {
            Emoji.ensure();
            return Em.pick(Emoji.list, term, emojiGroup, Emoji.recent).map(e => ({ title: gridMode ? e[1] : e[0] + "   " + e[1], subtitle: I18n.tr("Enter để copy"), icon: "mood", emoji: e[0], run: () => Emoji.copy(e[0]) }));
        }
        if (mode === "clipboard") {
            if (!Clipboard.available)
                return [{ title: I18n.tr("Chưa cài lịch sử clipboard"), subtitle: I18n.tr("Enter: cài cliphist (có thể hỏi mật khẩu)"), icon: "content_paste_off", run: () => win.installNeeded(["cliphist"]) }];
            // private mode (6.4): say so first, Enter resumes
            const paused = Clipboard.paused ? [{ title: I18n.tr("Đang tạm dừng ghi lịch sử"), subtitle: I18n.tr("Enter để tiếp tục ghi"), icon: "content_paste_off", run: () => Clipboard.setPaused(false) }] : [];
            // pinned texts first (5.57; Ctrl+P pins / unpins, Delete removes)
            // 6.123.2: "#tag" keeps the entries with that tag (lib/cliptags.js); the tags end the subtitle
            const tq = Tg.query(term), tagged = t => Tg.matches(t, tq.tags), withTags = (s, t) => t.length ? s + "  · " + Tg.format(t) : s;
            const pinned = Fz.rank(tq.text, Clipboard.pins.filter(p => tagged(Clipboard.pinTags(p.text))), p => [p.text], () => 0, true).map(p => clipRow(Ck.classify(p.text), true, {
                title: p.text, subtitle: win.delArm.armed === "pin:" + p.text ? I18n.tr("Nhấn Delete lần nữa để xoá") : withTags(I18n.tr("Đã ghim · Ctrl+P bỏ ghim · Ctrl+E sửa · Ctrl+T thẻ"), Clipboard.pinTags(p.text)),
                icon: win.delArm.armed === "pin:" + p.text ? "warning" : "push_pin", pin: p, key: "pin:" + p.text, run: () => Clipboard.copyText(p.text) }));
            return paused.concat(pinned).concat(Fz.rank(tq.text, Clipboard.entries.filter(e => tagged(Clipboard.entryTags(e))), e => [e.isImage ? "ảnh image " + e.preview : e.preview], () => 0, true).slice(0, 50).map(e => {
                const row = {
                    title: e.isImage ? I18n.tr("Ảnh") : e.preview, icon: "content_paste",
                    subtitle: withTags(e.isImage ? e.preview + (Clipboard.imageTools.length ? "  · " + I18n.tr("Ctrl+E sửa") : "") : I18n.tr("Ctrl+P ghim · Ctrl+E sửa · Ctrl+T thẻ"), Clipboard.entryTags(e)),
                    image: e.isImage ? Clipboard.imageFile(e) : "", clip: e, key: "clip:" + e.id, run: () => Clipboard.copy(e),
                    // 6.97: open the image in an editor (lib/clipimg.js)
                    buttons: e.isImage ? Clipboard.imageTools.map(t => ({ icon: t.icon, tip: I18n.tr(t.label), run: () => { Clipboard.openImage(e, t.id); win.close(); } })) : []
                };
                const r = e.isImage ? row : clipRow(Ck.classify(e.preview), Ck.whole(e.preview), row);
                return win.delArm.armed === "clip:" + e.id ? Object.assign({}, r, { subtitle: I18n.tr("Nhấn Delete lần nữa để xoá"), icon: "warning" }) : r;
            }));
        }
        // Apps: browsing views when the search is empty
        if (text === "") {
            if (view === "recent") return Apps.recent().map(appRow);
            if (view === "pinned") return Apps.pinnedApps().map(appRow);
            if (view === "categories") return Apps.inCategory(category).map(appRow);
            const pins = Apps.pinnedApps();
            const rest = Apps.list.filter(a => Apps.pinned.indexOf(a.id) < 0).sort((x, y) => x.name.localeCompare(y.name));
            return pins.concat(rest).map(appRow);
        }
        const out = [];
        // 6.124.2: a session action named in the search (lib/session.js runnerMatch), on top; what can't
        // be undone asks for a second Enter
        const sessActs = Session.actions.concat(Session.extra);
        for (const id of Arm.runnerMatch(term, sessActs.map(a => a.id))) {
            const a = sessActs.find(x => x.id === id), confirm = Arm.needsConfirm(id), armed = win.delArm.armed === "sess:" + id;
            out.push({ title: armed ? I18n.tr("Enter lần nữa: %1").arg(a.label) : a.label, icon: armed ? "warning" : a.icon, key: "sess:" + id, keep: confirm,
                       subtitle: confirm ? I18n.tr("Thao tác phiên · Enter hai lần") : I18n.tr("Thao tác phiên"),
                       run: () => { if (confirm && !win.armPress("sess:" + id, false)) return; win.close(); Session.run(id); } });
        }
        if (calcOn && Calc.result !== "" && Calc.query === text)
            out.push({ title: Calc.result, subtitle: Calc.expr + I18n.tr("  ·  Enter để copy"), icon: "calculate",
                       run: () => Clipboard.copyText(Calc.result) });
        for (const a of Apps.query(term).slice(0, 60)) out.push(appRow(a));
        // 6.49: folders and drives matching 2+ letters, after the best few apps (services/Places)
        if (term.trim().length >= 2) {
            const places = Fz.rank(term, Places.list, p => [p.title, p.keys], () => 0).slice(0, 5).map(p => ({
                title: p.title, icon: p.icon,
                subtitle: p.kind === "drive" && !p.mounted ? I18n.tr("Ổ chưa gắn · Enter: gắn rồi mở") : p.path,
                run: () => Places.open(p) }));
            out.splice(Math.min(4, out.length), 0, ...places);
        }
        if (out.length === 0 && term.trim()) {
            if (provOff.indexOf("web") < 0) out.push(webRows(term.trim())[0]);
            out.push({ title: I18n.tr("Chạy lệnh: ") + term.trim(), subtitle: I18n.tr("Trong ") + Config.terminal(), icon: "terminal",
                       run: () => Quickshell.execDetached(L.terminalArgv(Config.terminal(), ["sh", "-c", term.trim() + "; exec $SHELL"])) });
        }
        return out;
    }

    function close(): void {
        ShellState.close();
    }
    // 6.51: a clipboard row by kind (lib/clipkind.js) — icon, swatch, what Ctrl+Enter / Ctrl+Q do
    function clipRow(c: var, whole: bool, row: var): var {
        const act = whole ? Ck.action(c) : null;
        const name = Ck.NAMES[c.kind] ? I18n.tr(Ck.NAMES[c.kind]) + (c.kind === "code" ? " " + c.lang + " · " + c.lines + I18n.tr(" dòng") : c.kind === "url" ? " · " + c.host : "") : "";
        return Object.assign({}, row, {
            icon: row.pin ? row.icon : (Ck.ICONS[c.kind] ?? row.icon),
            swatch: c.kind === "color" ? c.value : "",
            alt: act, qr: whole && c.kind === "url" ? c.value : "",
            subtitle: [name, row.subtitle, act ? "Ctrl+Enter: " + I18n.tr(act.label) : "", whole && c.kind === "url" ? I18n.tr("Ctrl+Q: mã QR") : ""].filter(x => x).join("  ·  ")
        });
    }
    // 6.51.1: the selected clipboard text in full (a history entry is decoded; a pin has it), and
    // 6.105.1: the file selected in "@" / "*" previewed under the list (services/FilePreview.qml)
    readonly property bool previewOn: Config.get("launcher.filePreview", true) === true
    readonly property string selFile: previewOn && open && (mode === "find" || mode === "files") ? (results[sel]?.folder ?? "") : ""
    onSelFileChanged: FilePreview.show(selFile)
    readonly property bool showPreview: selFile !== "" && FilePreview.path === selFile && FilePreview.info.state !== "missing"
    // code in it shown highlighted under the list (lib/highlight.js)
    property var decoded: ({ line: "", text: "" })
    readonly property var selRow: mode === "clipboard" ? (results[sel] ?? null) : null
    readonly property string selText: !selRow ? "" : selRow.pin ? selRow.pin.text
                                      : selRow.clip && !selRow.clip.isImage && decoded.line === selRow.clip.line ? decoded.text : ""
    readonly property var selKind: selText ? Ck.classify(selText) : ({ kind: "text" })
    readonly property string codeHtml: selKind.kind !== "code" ? "" : Hl.html(selText, selKind.lang,
        { comment: Theme.colors.m3outline, string: Theme.colors.m3tertiary, number: Theme.colors.m3secondary, keyword: Theme.colors.m3primary }, 14)
    onSelRowChanged: if (selRow?.clip && !selRow.clip.isImage && decoded.line !== selRow.clip.line) decodeLater.restart()
    Timer {
        id: decodeLater
        interval: 150
        onTriggered: {
            const c = win.selRow?.clip;
            if (!c || c.isImage || decoder.running) return;
            decoder.line = c.line;
            decoder.running = true;
        }
    }
    Process {
        id: decoder
        property string line: ""
        command: ["sh", "-c", 'printf "%s" "$1" | cliphist decode | head -c 20000', "sh", line]
        stdout: StdioCollector { onStreamFinished: win.decoded = { line: decoder.line, text: text } }
    }
    // 6.123.1: the selected text entry (history or pin) edited in a box under the list; Ctrl+S / Ctrl+Enter
    // saves (lib/clipboard.js: a history entry is stored again as the newest), Esc goes back to the list
    property var editRow: null
    property string editNote: ""
    function startEdit(kind: string): void {
        const r = selRow;
        if (!r || !(r.pin || r.clip) || (kind === "text" && r.clip?.isImage)) return;
        if (kind === "tags") {   // 6.123.2: the tags, one line, Enter saves
            editNote = "";
            editKind = kind;
            editRow = r;
            editArea.text = (r.pin ? Clipboard.pinTags(r.pin.text) : Clipboard.entryTags(r.clip)).join(" ");
        } else {
            if (!Cb.editable(selText)) {
                editNote = selText === "" ? I18n.tr("Đang đọc nội dung, thử lại") : I18n.tr("Mục quá dài để sửa ở đây");
                return;
            }
            editNote = "";
            editKind = kind;
            editRow = r;
            editArea.text = selText;
        }
        editArea.cursorPosition = editArea.text.length;
        editArea.forceActiveFocus();
    }
    property string editKind: "text"
    function endEdit(save: bool): void {
        const r = editRow;
        if (save && r && editKind === "tags") {
            const t = Tg.parseTags(editArea.text);
            if (r.pin) Clipboard.setPinTags(r.pin.text, t);
            else Clipboard.setEntryTags(r.clip, t);
        } else if (save && r && editArea.text !== selTextOf(r)) {
            if (r.pin) Clipboard.savePinEdit(r.pin.text, editArea.text);
            else Clipboard.saveEdit(r.clip, editArea.text);
        }
        editRow = null;
        search.field.forceActiveFocus();
    }
    function selTextOf(r: var): string { return r.pin ? r.pin.text : (decoded.line === r.clip.line ? decoded.text : ""); }
    onSelChanged: editNote = ""

    function clipAlt(r: var): void {
        if (r.alt.copy) Clipboard.copyText(r.alt.copy);
        else if (r.alt.argv) Quickshell.execDetached(r.alt.argv);
    }
    property bool closeAllArmed: false   // the "close every filtered window" row asks for a second Enter
    property string killArmed: ""        // 6.81: the pids ("1,2") a /kill row asks a second Enter for
    property string muxArmed: ""         // 6.110: the "tool:name" session a Delete asks a second Delete for
    // 6.88 (clipboard.confirmDelete): a clipboard entry / the wipe command asks for a second key
    // (clipboard rows carry `key`, the list's ScriptModel objectProp: an armed row changes in place and
    // the selection stays on it — without, the row was replaced and the highlight moved one down)
    // (lib/session.js: not a key repeat, within 4 s); off = at once, as before
    property var delArm: Arm.initial()
    function confirmed(key: string, repeat: bool): bool {
        if (!Clipboard.confirmDelete || !key) return !!key;
        return armPress(key, repeat);
    }
    // (a second Enter whatever clipboard.confirmDelete says: 6.124.2's power off / reboot / log out)
    function armPress(key: string, repeat: bool): bool {
        const r = Arm.press(delArm, key, Date.now(), repeat);
        delArm = r.state;
        if (r.action) return true;
        disarm.restart();
        return false;
    }
    Timer { id: disarm; interval: Arm.ARM_TIMEOUT; onTriggered: win.delArm = Arm.initial() }
    // a key of "#" mode → lib/launcher.js windowKey (Delete closes only with the cursor at the end)
    function windowKeyOf(key: int, ctrl: bool): var {
        const name = key === Qt.Key_Delete ? "Delete" : key === Qt.Key_F ? "F" : key === Qt.Key_S ? "S" : (key >= Qt.Key_1 && key <= Qt.Key_9 ? String(key - Qt.Key_0) : "");
        return L.windowKey(name, ctrl, search.field.cursorPosition === search.text.length);
    }
    function windowAct(kind: string, n: int): void {
        const id = results[sel]?.windowId;
        if (kind === "sticky") { if (id !== undefined) Sticky.toggle(id); return; }
        const argv = id === undefined ? null : L.windowArgv(kind, id, n);
        if (argv) Niri.action(...argv);
    }
    function activate(i: int): void {
        const r = results[i];
        if (!r) return;
        if (!r.keep) close();
        r.run();
    }
    function openMenu(i: int): void {
        const r = results[i];
        if (r?.entry) { sel = i; menuEntry = r.entry; }
    }
    function cycleView(d: int): void {
        const i = views.findIndex(v => v.id === view);
        view = views[(i + d + views.length) % views.length].id;
        sel = 0;
    }
    function cycleEmoji(d: int): void {
        const t = Em.tabs(Emoji.recent);
        emojiGroup = t[(t.findIndex(g => g.id === emojiGroup) + d + t.length) % t.length].id;
    }
    function move(dir: string): void {
        if (useGrid || emojiGrid) sel = L.gridMove(sel, cols, results.length, dir);
        else if (dir === "down") sel = Math.min(results.length - 1, sel + 1);
        else if (dir === "up") sel = Math.max(0, sel - 1);
    }

    onTextChanged: {
        closeAllArmed = false;
        killArmed = "";
        muxArmed = "";
        delArm = Arm.initial();
        resetSelection = true;
        sel = 0;
        menuEntry = null;
        // (parsed here: the `mode` / `term` bindings may not have caught up with `text` yet — the file search
        // ran one key behind and stayed on "Searching…")
        const p = L.parsePrefix(text, provOff, scriptProvs);
        Calc.evaluate(p.mode === "apps" && calcOn && !Dmenu.active ? text : "");
        FileSearch.query(p.mode === "find" && !Dmenu.active ? p.term : "");
        PkgSearch.query(p.mode === "packages" && !Dmenu.active ? p.term : "");
        ScriptSearch.query(p.mode.startsWith("script:") && !Dmenu.active ? (scriptProvs.find(x => x.mode === p.mode) ?? null) : null, p.term);
        Dict.query(p.mode === "define" && !Dmenu.active ? p.term : "");
        if (p.mode === "apps" && !Dmenu.active && p.term.trim().length >= 2) Places.ensure();
        if (p.mode === "apps" && !Dmenu.active && p.term.trim().length >= 3 && !Session.capsRead) Session.refreshExtra();   // (6.124.2: hibernate, UEFI…)
    }
    // (the text stays the same across close / open: turning "=" back on must evaluate it again; a script
    // provider's command / the list edited in Settings: run the one shown again. Parsed here: these fire
    // at start, before `pp` has a value)
    onCalcOnChanged: Calc.evaluate(L.parsePrefix(text, provOff, scriptProvs).mode === "apps" && calcOn && !Dmenu.active ? text : "")
    onScriptProvsKeyChanged: {
        const p = L.parsePrefix(text, provOff, scriptProvs);
        ScriptSearch.query(p.mode.startsWith("script:") && !Dmenu.active ? (scriptProvs.find(x => x.mode === p.mode) ?? null) : null, p.term);
    }
    onViewChanged: { sel = 0; menuEntry = null; }
    onCategoryChanged: sel = 0
    onEmojiGroupChanged: { sel = 0; resetSelection = true; emojiPicker.toTop(); }
    onOpenChanged: {
        if (!open) { ShellHistory.drop(); LocalSend.drop(); menuEntry = null; editRow = null; editNote = ""; openedWith = ""; Dmenu.answer(""); return; }   // (closed with no pick: dmenu gets nothing)
        Sounds.play("swoosh");
        view = startView();
        sel = 0;
        openedWith = ShellState.launcherPrefix;
        search.text = ShellState.launcherPrefix;
        ShellState.launcherPrefix = "";
        if (mode === "files") RecentFiles.ensure();   // (re-read: the mode may not change)
        else if (mode === "lan") LocalSend.ensure();
        if (mode.startsWith("script:")) ScriptSearch.rerun();
        Clipboard.refresh();               // (the list also feeds other views' results)
        Qt.callLater(() => search.field.forceActiveFocus());
    }
    onModeChanged: {
        editRow = null; editNote = "";   // (6.123.1)
        if (mode === "clipboard") Clipboard.refresh();
        else if (mode === "files") RecentFiles.ensure();
        else if (mode === "agenda") Events.ensure();
        else if (mode === "kill" || mode === "port") ProcList.refresh();
        else if (mode === "bookmarks") Bookmarks.ensure();
        else if (mode === "ssh") Ssh.ensure();
        else if (mode === "games") Games.ensure();
        else if (mode === "mux") Mux.ensure();
        else if (mode === "lan") LocalSend.ensure();
        else if (mode === "history") ShellHistory.ensure();
        else if (mode === "emoji") emojiGroup = Em.tabs(Emoji.recent)[0].id;
    }
    Binding { target: Clipboard; property: "viewing"; value: win.open && win.mode === "clipboard" }
    property bool resetSelection: true
    onResultsChanged: Qt.callLater(() => {
        if (resetSelection) {
            sel = 0;
            list.positionViewAtBeginning();
            grid.positionViewAtBeginning();
            emojiPicker.toTop();
            resetSelection = false;
        } else if (sel >= results.length) {
            sel = Math.max(0, results.length - 1);
        }
        // the keyed model replacing the selected row (e.g. "Searching…" → the results) sets the view's
        // currentIndex to -1 while sel stays 0, so the binding never runs again: bind it once more
        if (list.currentIndex !== sel) list.currentIndex = Qt.binding(() => win.sel);
        if (grid.currentIndex !== sel) grid.currentIndex = Qt.binding(() => win.sel);
    })

    layerNamespace: "sell-launcher"
    // 6.105.2: while a file is dragged out of the preview, the pointer passes through everywhere but the panel,
    // so it can be dropped on the window under the launcher
    property bool dragOut: false
    property bool dropHome: false        // the drag ended on the panel itself (DropArea below): stay open
    mask: dragOut ? dragMask : null
    Region { id: dragMask; item: card.panel }
    panelCard: card

    MouseArea {
        anchors.fill: parent
        onClicked: win.close()
    }

    EdgePanel {
        id: card
        edges: [Config.get("launcher.position", "bottom") === "top" ? "top" : "bottom"]
        open: win.open
        padding: 0
        panelWidth: Math.max(480, Math.min(1100, Config.get("launcher.width", 680)))
        panelHeight: column.implicitHeight + Theme.padding.large * 2

        DropArea {
            anchors.fill: column
            enabled: win.dragOut
            onDropped: win.dropHome = true
        }

        ColumnLayout {
            id: column

            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.normal

            SearchField {
                id: search

                Layout.fillWidth: true
                implicitHeight: 52
                emacsSkip: ["k"]             // (Ctrl+J / Ctrl+K move through the results)
                placeholder: Dmenu.active ? (Dmenu.prompt || I18n.tr("Chọn một dòng")) : I18n.tr("Tìm ứng dụng · / xem các tiền tố (> lệnh, # cửa sổ, ~ hình nền, ? web…)")

                field.Keys.onPressed: e => {
                    const ctrl = e.modifiers & Qt.ControlModifier;
                    if (e.key === Qt.Key_Escape) { if (win.menuEntry) win.menuEntry = null; else win.close(); e.accepted = true; }
                    else if (e.key === Qt.Key_Down || (e.key === Qt.Key_J && ctrl)) { win.move("down"); e.accepted = true; }
                    else if (e.key === Qt.Key_Up || (e.key === Qt.Key_K && ctrl)) { win.move("up"); e.accepted = true; }
                    else if ((win.useGrid || win.emojiGrid) && e.key === Qt.Key_Right && search.field.cursorPosition === search.text.length) { win.move("right"); e.accepted = true; }
                    else if ((win.useGrid && e.key === Qt.Key_Left && search.field.cursorPosition === 0) || (win.emojiGrid && e.key === Qt.Key_Left && win.term === "")) { win.move("left"); e.accepted = true; }
                    else if ((e.key === Qt.Key_Tab || e.key === Qt.Key_Backtab) && win.emojiMode && win.term === "") { win.cycleEmoji(e.key === Qt.Key_Tab ? 1 : -1); e.accepted = true; }
                    else if (e.key === Qt.Key_Tab && win.browsing) { win.cycleView(1); e.accepted = true; }
                    else if (e.key === Qt.Key_Backtab && win.browsing) { win.cycleView(-1); e.accepted = true; }
                    else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && ctrl && win.results[win.sel]?.folder) {
                        const f = win.results[win.sel].folder;   // recent / found file: open its folder
                        win.close();
                        RecentFiles.openFolder(f);
                        e.accepted = true;
                    }
                    else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && ctrl && win.results[win.sel]?.alt) {
                        const r = win.results[win.sel];   // 6.51: the clipboard entry's action by kind
                        win.close();
                        win.clipAlt(r);
                        e.accepted = true;
                    }
                    else if (e.key === Qt.Key_Q && ctrl && win.results[win.sel]?.qr) {
                        const q = win.results[win.sel].qr;
                        win.close();
                        Quickshell.execDetached(Ck.qrArgv(q, Paths.cacheDir + "/clip-qr.png"));
                        e.accepted = true;
                    }
                    else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && ctrl && win.results[win.sel]?.runNew) {
                        const r = win.results[win.sel];   // an app: a new window even when one is open (6.10)
                        win.close();
                        r.runNew();
                        e.accepted = true;
                    }
                    else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && (e.modifiers & Qt.ShiftModifier)) { win.openMenu(win.sel); e.accepted = true; }
                    else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { win.activate(win.sel); e.accepted = true; }
                    else if (e.key === Qt.Key_Menu) { win.openMenu(win.sel); e.accepted = true; }
                    else if (e.key === Qt.Key_Delete && win.mode === "clipboard") {
                        const r = win.results[win.sel];
                        if (win.confirmed(Cb.deleteKey(r), e.isAutoRepeat)) {
                            if (r?.pin) Clipboard.unpin(r.pin.text);
                            else if (r?.clip) Clipboard.remove(r.clip);
                        }
                        e.accepted = true;
                    }
                    // 6.111: a remembered command — Tab puts it in the field, Delete (cursor at the end) forgets it
                    else if (win.mode === "run" && e.key === Qt.Key_Tab && win.results[win.sel]?.hist) { search.text = "$ " + win.results[win.sel].hist; e.accepted = true; }
                    else if (win.mode === "run" && e.key === Qt.Key_Delete && search.field.cursorPosition === search.text.length && win.results[win.sel]?.hist) {
                        RunHistory.forget(win.results[win.sel].hist);
                        e.accepted = true;
                    }
                    // 6.110: Delete (cursor at the end) twice kills the session, Ctrl+R renames
                    else if (win.mode === "mux" && e.key === Qt.Key_Delete && search.field.cursorPosition === search.text.length && win.results[win.sel]?.mux) {
                        const m = win.results[win.sel].mux, key = m.tool + ":" + m.name;
                        if (win.muxArmed === key && !e.isAutoRepeat) { win.muxArmed = ""; Mux.kill(m); }
                        else if (!e.isAutoRepeat) win.muxArmed = key;
                        e.accepted = true;
                    }
                    else if (win.mode === "mux" && e.key === Qt.Key_R && ctrl && win.results[win.sel]?.mux) {
                        search.text = "/tmux " + MuxL.renameText(win.results[win.sel].mux);
                        e.accepted = true;
                    }
                    // (lib/launcher.js windowKey: Delete closes only with the cursor at the end)
                    else if (win.mode === "windows" && win.windowKeyOf(e.key, ctrl)) { const k = win.windowKeyOf(e.key, ctrl); win.windowAct(k.act, k.n); e.accepted = true; }
                    else if (e.key === Qt.Key_E && (e.modifiers & Qt.ControlModifier) && win.mode === "clipboard") {
                        const b = win.results[win.sel]?.buttons ?? [];
                        if (b.length) b[0].run();
                        else win.startEdit("text");   // 6.123.1: a text entry / pin is edited under the list
                        e.accepted = true;
                    }
                    else if (e.key === Qt.Key_T && (e.modifiers & Qt.ControlModifier) && win.mode === "clipboard") { win.startEdit("tags"); e.accepted = true; }
                    else if (e.key === Qt.Key_P && (e.modifiers & Qt.ControlModifier) && win.mode === "clipboard") {
                        const r = win.results[win.sel];
                        if (r?.pin) Clipboard.unpin(r.pin.text);
                        else if (r?.clip) Clipboard.pin(r.clip);
                        e.accepted = true;
                    }
                }
            }

            // Views (empty search) + list/grid toggle
            RowLayout {
                visible: win.browsing
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: win.views
                    Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        icon: modelData.icon
                        selected: win.view === modelData.id
                        onClicked: win.view = modelData.id
                    }
                }
                Item { Layout.fillWidth: true }
                IconButton {
                    icon: win.gridMode ? "view_list" : "grid_view"
                    tooltip: win.gridMode ? I18n.tr("Xem dạng danh sách") : I18n.tr("Xem dạng lưới")
                    padding: 6
                    onClicked: Config.set("launcher.grid", !win.gridMode)
                }
            }
            Flow {
                visible: win.browsing && win.view === "categories"
                Layout.fillWidth: true
                spacing: 4
                Repeater {
                    model: L.CATEGORIES.filter(c => Apps.list.some(a => L.categoryOf(a.categories) === c.id))
                    Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        icon: modelData.icon
                        selected: win.category === modelData.id
                        onClicked: win.category = modelData.id
                    }
                }
            }

            EmojiGrid {
                id: emojiPicker
                Layout.fillWidth: true
                visible: win.emojiMode
                rows: win.emojiMode ? win.results : []
                gridMode: win.gridMode
                onGridToggled: { Config.set("launcher.grid", !win.gridMode); search.field.forceActiveFocus(); }
                cols: win.cols
                sel: win.sel
                group: win.emojiGroup
                searching: win.term.trim() !== ""
                onPicked: i => { win.sel = i; win.activate(i); }
                // (a group picked while searching: the search is dropped for it)
                onGroupPicked: id => { if (win.term !== "") search.text = ":"; win.emojiGroup = id; search.field.forceActiveFocus(); }
            }

            ListView {
                id: list
                SmoothWheel { view: list }

                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(contentHeight, 8 * 58)
                visible: !win.useGrid && !win.emojiGrid && count > 0
                clip: true
                spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                highlightMoveDuration: 0
                currentIndex: win.sel
                model: ScriptModel {
                    objectProp: "key"
                    values: win.useGrid || win.emojiGrid ? [] : win.results
                }
                delegate: ResultItem {
                    onActivated: i => { win.sel = i; win.activate(i); }
                    onMenuRequested: i => win.openMenu(i)
                }
            }

            // 6.105.1: preview of the selected file: image / first PDF page beside its size and date, or text lines
            StyledRect {
                id: pvCard
                Layout.fillWidth: true
                visible: win.showPreview
                implicitHeight: 190
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                readonly property var pv: FilePreview.info
                readonly property string pic: pv.state === "png" ? pv.png : pv.state === "image" ? FilePreview.path : ""

                // 6.105.2: drag the card out to another app: the file as text/uri-list; dropped out → the launcher closes
                Item {
                    id: dragProxy
                    anchors.fill: parent
                    Drag.active: dragHandler.active
                    Drag.dragType: Drag.Automatic
                    Drag.supportedActions: Qt.CopyAction
                    Drag.mimeData: ({ "text/uri-list": Fp.uriOf(FilePreview.path) + "\r\n", "text/plain": FilePreview.path })
                    Drag.onDragStarted: { win.dropHome = false; win.dragOut = true; }
                    // (on Wayland the action comes back as IgnoreAction even when the app took the file, so:
                    // not dropped back on the panel = dropped out)
                    Drag.onDragFinished: { win.dragOut = false; if (!win.dropHome) win.close(); }
                }
                DragHandler { id: dragHandler; target: null; enabled: FilePreview.path !== "" }
                HoverHandler { cursorShape: Qt.OpenHandCursor }

                RowLayout {
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.normal
                    Image {
                        Layout.preferredWidth: 220
                        Layout.fillHeight: true
                        visible: pvCard.pic !== ""
                        source: pvCard.pic ? "file://" + pvCard.pic : ""
                        fillMode: Image.PreserveAspectFit
                        sourceSize: Qt.size(440, 340)
                        asynchronous: true
                        cache: false
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        spacing: 2
                        StyledText {
                            Layout.fillWidth: true
                            elide: Text.ElideMiddle
                            text: FilePreview.path.split("/").pop()
                            font.weight: Font.DemiBold
                        }
                        StyledText {
                            Layout.fillWidth: true
                            size: "small"
                            color: Theme.colors.m3onSurfaceVariant
                            text: Sto.human(pvCard.pv.size) + "  ·  " + Qt.formatDateTime(new Date(pvCard.pv.mtime), "dd/MM/yyyy hh:mm")
                                  + I18n.tr("  ·  kéo ra app để thả tệp")
                        }
                        Text {
                            Layout.fillWidth: true
                            Layout.fillHeight: true
                            clip: true
                            wrapMode: Text.NoWrap
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            color: pvCard.pv.state === "text" ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                            font.family: Theme.monoFamily
                            font.pixelSize: Theme.fontSize.small
                            text: {
                                const st = pvCard.pv.state;
                                return st === "text" ? pvCard.pv.text
                                     : st === "binary" ? I18n.tr("Tệp nhị phân — không xem trước được")
                                     : st === "nopdftoppm" ? I18n.tr("Cần poppler (pdftoppm) để xem trang đầu PDF")
                                     : st === "fail" ? I18n.tr("Không đọc được trang đầu của PDF") : "";
                            }
                        }
                    }
                }
            }

            // 6.123.1: editing the selected clipboard text
            StyledRect {
                Layout.fillWidth: true
                visible: win.editRow !== null || win.editNote !== ""
                implicitHeight: editCol.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    id: editCol
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.small
                    StyledText {
                        Layout.fillWidth: true
                        text: !win.editRow ? win.editNote : win.editKind === "tags" ? I18n.tr("Thẻ (cách nhau dấu cách hoặc dấu phẩy) · Enter lưu · Esc bỏ · tìm: #thẻ")
                                                                                  : I18n.tr("Sửa mục clipboard · Ctrl+S lưu · Esc bỏ")
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    QQC.ScrollView {
                        Layout.fillWidth: true
                        Layout.preferredHeight: Math.min(220, Math.max(60, editArea.implicitHeight))
                        visible: win.editRow !== null
                        QQC.TextArea {
                            id: editArea
                            wrapMode: TextEdit.Wrap
                            color: Theme.colors.m3onSurface
                            selectionColor: Theme.colors.m3primary
                            font.family: Theme.fontFamily
                            font.pixelSize: Theme.fontSize.normal
                            background: null
                            Keys.onPressed: e => {
                                const ctrl = e.modifiers & Qt.ControlModifier;
                                if (e.key === Qt.Key_Escape) { win.endEdit(false); e.accepted = true; }
                                else if ((ctrl || win.editKind === "tags") && (e.key === Qt.Key_S && ctrl || e.key === Qt.Key_Return || e.key === Qt.Key_Enter)) { win.endEdit(true); e.accepted = true; }
                            }
                        }
                    }
                }
            }

            // 6.51.1: code in the selected clipboard entry, highlighted
            StyledRect {
                Layout.fillWidth: true
                visible: win.mode === "clipboard" && win.codeHtml !== "" && win.editRow === null
                implicitHeight: codeText.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                Text {
                    id: codeText
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    textFormat: Text.RichText
                    text: win.codeHtml
                    wrapMode: Text.NoWrap
                    elide: Text.ElideRight
                    clip: true
                    color: Theme.colors.m3onSurface
                    font.family: Theme.monoFamily
                    font.pixelSize: Theme.fontSize.small
                }
            }

            GridView {
                id: grid

                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(contentHeight, 4 * cellHeight)
                visible: win.useGrid && count > 0
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                highlightMoveDuration: 0
                cellWidth: width / win.cols
                cellHeight: 108
                currentIndex: win.sel
                model: ScriptModel {
                    objectProp: "key"
                    values: win.useGrid ? win.results : []
                }
                delegate: StyledRect {
                    id: cell
                    required property var modelData
                    required property int index
                    readonly property bool selected: GridView.isCurrentItem
                    width: grid.cellWidth - 4
                    height: grid.cellHeight - 4
                    radius: Theme.rounding.normal
                    color: selected ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
                    ColumnLayout {
                        anchors.centerIn: parent
                        width: parent.width - 12
                        spacing: 6
                        IconImage {
                            Layout.alignment: Qt.AlignHCenter
                            implicitSize: 48
                            source: Icons.path(cell.modelData.appIcon ?? "", "application-x-executable")
                        }
                        StyledText {
                            Layout.fillWidth: true
                            horizontalAlignment: Text.AlignHCenter
                            text: cell.modelData.title
                            size: "small"
                            elide: Text.ElideRight
                            maximumLineCount: 2
                            wrapMode: Text.Wrap
                            color: cell.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
                        }
                    }
                    MaterialIcon { visible: !!cell.modelData.pinned; anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 6; icon: "push_pin"; fill: 1; font.pixelSize: 14; color: Theme.colors.m3primary }
                    StateLayer { radius: cell.radius; onActivated: { win.sel = cell.index; win.activate(cell.index); } }
                    MouseArea { anchors.fill: parent; acceptedButtons: Qt.RightButton; onClicked: win.openMenu(cell.index) }
                }
            }

            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.bottomMargin: Theme.padding.small
                visible: win.results.length === 0
                text: win.browsing && win.view === "recent" ? I18n.tr("Chưa mở ứng dụng nào") : win.browsing && win.view === "pinned" ? I18n.tr("Chưa ghim ứng dụng nào (chuột phải vào ứng dụng)") : I18n.tr("Không có kết quả")
                color: Theme.colors.m3onSurfaceVariant
            }
            // an emoji search stops at SEARCH_MAX matches (lib/emoji.js): the one looked for may be past it (audit 9)
            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.bottomMargin: Theme.padding.small
                visible: win.emojiMode && win.term !== "" && win.results.length >= Em.SEARCH_MAX
                text: I18n.tr("Chỉ hiện %1 kết quả đầu — gõ thêm để thu hẹp").arg(Em.SEARCH_MAX)
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
            }

            // App menu (right click / Shift+Enter / Menu key)
            StyledRect {
                id: appMenu
                visible: !!win.menuEntry
                Layout.fillWidth: true
                implicitHeight: menuCol.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                readonly property var e: win.menuEntry
                readonly property string dockId: e ? (e.startupClass || e.id) : ""
                // (the dock of the launcher's screen: its own pinned list if it has one, else the common one,
                // as the dock's menu — audit 11 R3#4)
                readonly property string pinScreen: Config.screenHas("dock", ShellState.panelScreen, "pinned") ? ShellState.panelScreen : ""
                readonly property var dockPinned: Config.forScreen("dock", pinScreen, "pinned", [])
                readonly property bool inDock: dockPinned.indexOf(dockId) >= 0
                ColumnLayout {
                    id: menuCol
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: Theme.padding.normal
                    spacing: 2
                    RowLayout {
                        spacing: Theme.spacing.small
                        IconImage { implicitSize: 24; source: Icons.path(appMenu.e?.icon ?? "", "application-x-executable") }
                        StyledText { Layout.fillWidth: true; text: appMenu.e?.name ?? ""; font.weight: Font.DemiBold; elide: Text.ElideRight }
                        IconButton { icon: "close"; padding: 2; onClicked: win.menuEntry = null }
                    }
                    MenuRow { icon: "push_pin"; label: Apps.pinned.indexOf(appMenu.e?.id) >= 0 ? I18n.tr("Bỏ ghim khỏi launcher") : I18n.tr("Ghim vào launcher"); onActivated: { Apps.togglePin(appMenu.e.id); win.menuEntry = null; } }
                    MenuRow { icon: "dock_to_bottom"; label: appMenu.inDock ? I18n.tr("Bỏ khỏi dock") : I18n.tr("Ghim vào dock"); onActivated: { Config.setForScreen("dock", appMenu.pinScreen, "pinned", L.togglePin(appMenu.dockPinned, appMenu.dockId)); win.menuEntry = null; } }
                    Repeater {
                        model: appMenu.e?.actions ?? []
                        MenuRow {
                            required property var modelData
                            icon: "arrow_right"
                            label: modelData.name
                            onActivated: { const en = appMenu.e; win.close(); Apps.runAction(en, modelData); }
                        }
                    }
                }
            }
        }
    }
}
