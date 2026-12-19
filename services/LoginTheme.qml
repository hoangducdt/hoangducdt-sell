pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import qs.theme
import "../sddm/hoangducdt/layout.js" as LL
import "../lib/sddm.js" as S
import "../lib/wallpaper.js" as W

// Login screen (SDDM theme "hoangducdt", sddm/hoangducdt). Options live in config "sddm.*";
// stage() copies the theme + theme.conf.user (shell colours, font, language, 12/24 h) +
// the background into ~/.cache/hoangducdt/sddm/hoangducdt. preview() runs the real greeter
// in test mode on that copy; apply() installs it (pkexec, scripts/sddm-install.sh);
// restore() removes our theme and config file so SDDM uses the previous theme again.
Singleton {
    id: root

    readonly property var opts: S.normalize(Config.get("sddm", S.DEFAULTS))
    readonly property string script: Qt.resolvedUrl("../scripts/sddm-install.sh").toString().replace(/^file:\/\//, "")
    // the root steps: a root-owned copy (scripts/install.sh, group "login") with its polkit action
    readonly property string helper: "/usr/lib/hoangducdt/sddm-install"
    property bool helperOk: false
    Process { running: true; command: ["test", "-x", root.helper]; onExited: code => root.helperOk = code === 0 }
    function _noHelper(): bool {
        if (helperOk) return false;
        busy = false; messageOk = false;
        message = I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        return true;
    }
    readonly property string stageDir: Paths.cacheDir + "/sddm/" + S.THEME
    property string current: ""      // theme SDDM will use
    property bool installed: false
    property bool ours: false        // /etc/sddm.conf.d/hoangducdt.conf exists
    property bool vkbAvailable: false
    property string winner: ""       // config file whose [Theme] Current= wins
    property bool busy: false
    property string message: ""
    property bool messageOk: true
    property string _next: ""        // after staging: "preview" | "apply"

    // the theme's own background video, and the background a screen shows for `background`
    // (the default video when the wallpaper / file picked isn't an image or video)
    readonly property string defaultBg: Quickshell.shellDir + "/sddm/hoangducdt/" + S.DEFAULT_BG
    function bgPath(background: string, screenName: string): string {
        if (background === "color") return "";
        const p = background === "wallpaper" ? (screenName ? Wallpaper.currentFor(screenName) : Wallpaper.current) : background === "file" ? opts.file : "";
        const k = W.kind(p);
        return k === "image" || k === "video" ? p : defaultBg;
    }
    function set(key: string, value: var): void { Config.set("sddm." + key, value); }
    function setButton(key: string, on: bool): void { Config.set("sddm.buttons." + key, on); }

    function refresh(): void { status.rerun(); }
    function preview(): void { stage("preview"); }
    function apply(): void { stage("apply"); }
    function restore(): void {
        if (busy || _noHelper()) return;
        busy = true;
        message = I18n.tr("Đang trả về theme cũ…");
        _start("restore", ["pkexec", helper, "restore"]);
    }

    // (a colour, or a "#rrggbb" string: Theme.deskColors in light mode is parsed JSON)
    function _hex(c: var): string { const q = typeof c === "string" ? Qt.lighter(c, 1.0) : c; return Qt.rgba(q.r, q.g, q.b, 1).toString(); }
    // the background and the theme.conf.user text Apply writes (preview: the test-mode copy)
    function _bg(): var { const wall = Wallpaper.current; return S.backgroundSource(opts, wall, W.kind(wall), W.kind(opts.file)); }
    function confFor(bg: var, preview: bool): string {
        const c = Theme.colors, d = Theme.deskColors;
        return S.userConf(opts, bg, {
            primary: _hex(c.m3primary), onPrimary: _hex(c.m3onPrimary), surface: _hex(c.m3surface),
            surfaceContainer: _hex(c.m3surfaceContainer), onSurface: _hex(c.m3onSurface),
            onSurfaceVariant: _hex(c.m3onSurfaceVariant), outline: _hex(c.m3outline), error: _hex(c.m3error),
            secondary: _hex(c.m3secondary), tertiary: _hex(c.m3tertiary),
            deskPrimary: _hex(d.m3primary), deskOnPrimary: _hex(d.m3onPrimary), deskSecondary: _hex(d.m3secondary), deskTertiary: _hex(d.m3tertiary),
            deskOnSurface: _hex(d.m3onSurface), deskOnSurfaceVariant: _hex(d.m3onSurfaceVariant), deskOutline: _hex(d.m3outline)
        }, { font: Theme.fontFamily, language: I18n.lang, hour12: Theme.hour12, radius: Theme.rounding.normal,
             radiusLarge: Theme.rounding.large, fontSmall: Theme.fontSize.small, fontLarger: Theme.fontSize.larger, light: Theme.light,
             layout: LL.encode(opts.layout ?? LL.fromLegacy(opts)), preview: preview,
             numlock: NiriConf.flag("input.keyboard.numlock").on === true });   // niri's NumLock, for the login screen too
    }
    // the installed login screen was applied with other settings than these (only Apply — root — changes it)
    property string installedConf: ""
    readonly property bool pending: installed && current === S.THEME && S.pending(installedConf, confFor(_bg(), false))
    function stage(next: string): void {
        if (busy) return;
        const bg = _bg();
        const conf = confFor(bg, next === "preview");
        busy = true;
        message = bg.kind === "video" ? I18n.tr("Đang chuẩn bị (chép video nền)…") : I18n.tr("Đang chuẩn bị…");
        _next = next;
        _start("stage", ["bash", script, "stage", stageDir, conf, bg.src, bg.name]);
    }

    Component.onCompleted: refresh()

    RerunProcess {
        id: status
        command: ["bash", root.script, "status"]
        stdout: StdioCollector {
            onStreamFinished: {
                const s = S.parseStatus(text);
                root.current = s.current;
                root.installed = s.installed;
                root.ours = s.ours;
                root.vkbAvailable = s.vkb;
                root.installedConf = s.installedConf;
                root.winner = s.winner;
                // installed, but a config file read later still picks another theme
                if (root._checkWinner && s.current !== S.THEME) {
                    root.messageOk = false;
                    root.message = I18n.tr("Đã cài, nhưng SDDM vẫn dùng theme khác do tệp này đặt: ") + s.winner;
                }
                root._checkWinner = false;
            }
        }
    }
    // the preview window runs on its own; a second Preview restarts it once the old one exits
    property bool _previewPending: false
    readonly property bool previewing: greeter.running   // Settings steps under the windows meanwhile
    Process {
        id: greeter
        onRunningChanged: if (!running && root._previewPending) { root._previewPending = false; running = true; }
    }
    function _start(what: string, cmd: var): void {
        runner.what = what;
        runner.command = cmd;
        runner.exitedOk = false;
        runner.running = true;
    }
    function _finish(code: int, err: string): void {
        const r = S.resultOf(runner.what, code);
        busy = false;
        messageOk = r.ok;
        message = r.kind === "cancelled" ? I18n.tr("Đã huỷ xác thực")
            : r.kind === "denied" ? I18n.tr("Không được cấp quyền: ") + err
            : r.kind === "error" ? (code < 0 ? I18n.tr("Không chạy được lệnh") : I18n.tr("Lỗi: ") + err)
            : r.kind === "installed" ? I18n.tr("Đã áp dụng — màn hình đăng nhập mới hiện ở lần đăng xuất/khởi động sau")
            : I18n.tr("Đã trả về theme cũ");
        _checkWinner = r.kind === "installed";
        if (r.kind === "installed") sddmCheck.running = true;
        refresh();
    }
    property bool _checkWinner: false
    Process {
        id: runner
        property string what: ""
        property bool exitedOk: false
        stderr: StdioCollector { id: rerr }
        onExited: code => {
            exitedOk = true;
            const err = rerr.text.trim().split("\n").pop();
            if (what === "stage" && code === 0) {
                if (root._next === "preview") {
                    root.busy = false;
                    root.messageOk = true;
                    root.message = I18n.tr("Đã mở bản xem trước (đóng cửa sổ để thoát; đăng nhập/tắt máy ở đây không có tác dụng)");
                    greeter.command = ["bash", root.script, "preview", root.stageDir];
                    if (greeter.running) { root._previewPending = true; greeter.running = false; }
                    else greeter.running = true;
                } else {
                    root.message = I18n.tr("Đang cài (cần xác thực)…");
                    // started after this handler returns (restarting a Process inside its own onExited works on
                    // Quickshell 0.3.2 — audit 4 R1#L4 — but here the next one is a different command anyway)
                    Qt.callLater(() => root._noHelper() || root._start("install", ["pkexec", root.helper, "install", root.stageDir, root.opts.buttons.keyboard && root.vkbAvailable ? "1" : "0"]));
                }
                return;
            }
            root._finish(code, err);
        }
        // a process that never starts emits no `exited`
        onRunningChanged: if (!running && root.busy && !exitedOk) root._finish(-1, "")
    }
    // installed, but would it show? SDDM must be the display manager in use
    Process {
        id: sddmCheck
        command: ["systemctl", "is-enabled", "sddm.service"]
        stdout: StdioCollector {}
        onExited: code => {
            if (code === 0) return;
            root.messageOk = false;
            root.message += " — " + I18n.tr("SDDM chưa được bật nên chưa hiện (máy đang dùng màn đăng nhập khác): bật bằng phần Màn hình đăng nhập của bộ cài hoangducdt-dot");
        }
    }
}
