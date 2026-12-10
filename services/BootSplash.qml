pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/plymouth.js" as P
import "../lib/wallpaper.js" as W

// Boot splash (Plymouth): installed themes with their animation frames (moving previews), the
// current theme, applying one (pkexec plymouth-set-default-theme -R → rebuilds the initramfs),
// and a video splash: build() cuts the chosen video into frames + a script theme in
// ~/.cache/hoangducdt/plymouth/hoangducdt-video (previewed here exactly as it will play),
// applyVideo() installs it (pkexec scripts/plymouth-video.sh install).
Singleton {
    id: root

    readonly property string themesDir: "/usr/share/plymouth/themes"
    property string current: ""
    property var themes: []          // [{ name, frames: [paths], preview }]
    property bool available: false
    property bool busy: false
    property string message: ""
    property bool messageOk: true

    // video splash
    readonly property var video: P.normalizeVideo(Config.get("bootSplash.video", P.VIDEO_DEFAULTS))
    readonly property string videoSource: video.source === "file" ? video.file : Wallpaper.current
    readonly property bool videoUsable: W.kind(videoSource) === "video"
    readonly property string script: Qt.resolvedUrl("../scripts/plymouth-video.sh").toString().replace(/^file:\/\//, "")
    readonly property string buildDir: Paths.cacheDir + "/plymouth/" + P.VIDEO_THEME
    readonly property string optsKey: JSON.stringify([videoSource, video.seconds, video.width, video.fps, video.loop])
    property string builtKey: ""         // optsKey of the frames in buildDir
    property var builtFrames: []         // paths, for the preview
    property real builtMB: 0
    property int builtRev: 0             // bumps on every build: frame URLs change, image cache misses
    readonly property bool builtCurrent: builtKey !== "" && builtKey === optsKey
    property bool _installAfterBuild: false
    property int installRev: 0           // bumps after an install: the installed tile's frame URLs change
    readonly property bool tooBig: P.tooBig(video)

    // the root step: a root-owned copy (scripts/install.sh, group "login") with its polkit action
    readonly property string helper: "/usr/lib/hoangducdt/plymouth-video"
    property bool helperOk: false
    Process { running: true; command: ["test", "-x", root.helper]; onExited: code => root.helperOk = code === 0 }

    function setVideo(key: string, value: var): void { Config.set("bootSplash.video." + key, value); }
    function refresh(): void { lister.rerun(); }
    function apply(name: string): void {
        if (busy || name === current) return;
        busy = true;
        messageOk = true;
        message = I18n.tr("Đang áp dụng ") + name + I18n.tr(" (dựng lại initramfs, có thể mất một phút)…");
        _run("theme", ["pkexec", "plymouth-set-default-theme", "-R", name]);
    }
    function build(): void {
        if (busy) return;
        if (!videoUsable) { messageOk = false; message = I18n.tr("Chưa chọn được video (hình nền hiện tại không phải video?)"); return; }
        busy = true;
        messageOk = true;
        message = I18n.tr("Đang cắt video thành khung hình…");
        const v = video;
        _run("build", ["bash", script, "build", videoSource, buildDir, String(v.seconds), String(v.width), String(v.fps),
            P.plymouthFile(), P.videoScript({ frames: P.frameCount(v), fps: v.fps, loop: v.loop }), optsKey]);
        runner.key = optsKey;
    }
    function applyVideo(): void {
        if (busy) return;
        if (tooBig) { messageOk = false; message = I18n.tr("Quá nặng cho initramfs (trên ") + P.MAX_MB + I18n.tr(" MB) — giảm độ dài, độ nét hoặc số khung hình"); return; }
        if (!builtCurrent) {
            build();
            _installAfterBuild = busy;      // only when the build really started
            return;
        }
        _installVideo();
    }
    function _installVideo(): void {
        busy = true;
        messageOk = true;
        message = I18n.tr("Đang cài video khởi động (cần xác thực, dựng lại initramfs)…");
        if (!helperOk) {
            busy = false; messageOk = false;
            message = I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
            return;
        }
        _run("install", ["pkexec", helper, "install", buildDir]);
    }
    function _run(what: string, cmd: var): void {
        runner.what = what;
        runner.command = cmd;
        runner.exitedOk = false;
        runner.running = true;
    }
    function _done(code: int, err: string): void {
        busy = false;
        messageOk = code === 0;
        const k = P.errorKind(code);
        message = code === 0 ? I18n.tr("Đã đặt hình khởi động — áp dụng ở lần khởi động sau")
            : code < 0 ? I18n.tr("Không chạy được lệnh")
            : k === "cancelled" ? I18n.tr("Đã huỷ xác thực")
            : k === "denied" && runner.what !== "build" ? I18n.tr("Không được cấp quyền: ") + err
            : k === "noVideo" ? I18n.tr("Không tìm thấy tệp video")
            : k === "ffmpeg" ? I18n.tr("ffmpeg không cắt được video này")
            : k === "tooBig" ? I18n.tr("Khung hình quá nặng cho initramfs")
            : k === "noSpace" ? I18n.tr("Không đủ chỗ trống trong /boot")
            : k === "notBuilt" ? I18n.tr("Chưa dựng khung hình")
            : k === "rebuildFailed" ? I18n.tr("Dựng lại initramfs bị lỗi — đã trả về hình khởi động cũ")
            : k === "restoreFailed" ? I18n.tr("Dựng lại initramfs bị lỗi, trả về hình khởi động cũ cũng lỗi — chạy trong terminal: sudo plymouth-set-default-theme -R ") + (err.split("-R ").pop() || "").trim()
            : I18n.tr("Lỗi: ") + err;
        if (code === 0 && runner.what === "install") installRev++;
        // set, but would it show? "splash" on the kernel command line and the plymouth hook in the initramfs
        if (code === 0 && runner.what !== "build") bootCheck.running = true;
        refresh();
    }

    Component.onCompleted: { refresh(); previous.running = true; }

    // frames built in an earlier session (still in ~/.cache): preview + Apply without rebuilding
    Process {
        id: previous
        command: ["bash", root.script, "built", root.buildDir]
        stdout: StdioCollector {
            onStreamFinished: {
                let key = "", n = 0, bytes = 0;
                for (const l of text.split("\n")) {
                    const f = l.split("\t");
                    if (f[0] === "key") key = f.slice(1).join("\t");
                    else if (f[0] === "frames") n = parseInt(f[1], 10);
                    else if (f[0] === "bytes") bytes = parseInt(f[1], 10);
                }
                if (!key || !n || root.builtKey) return;
                root.builtRev++;
                const frames = [];
                for (let i = 0; i < n; i++) frames.push(root.buildDir + "/frame-" + i + ".png?v=" + root.builtRev);
                root.builtFrames = frames;
                root.builtMB = Math.round(bytes / 1e5) / 10;
                root.builtKey = key;
            }
        }
    }

    RerunProcess {
        id: lister
        command: ["bash", root.script, "list"]
        stdout: StdioCollector {
            onStreamFinished: {
                const r = P.parseThemes(text, root.themesDir, root.installRev);
                root.current = r.current;
                root.themes = r.themes;
            }
        }
        onExited: code => root.available = code === 0
    }
    Process {
        id: runner
        property string what: ""
        property string key: ""
        property bool exitedOk: false
        stdout: StdioCollector { id: rout }
        stderr: StdioCollector { id: rerr }
        onExited: code => {
            exitedOk = true;
            const err = rerr.text.trim().split("\n").pop();
            if (what === "build" && code === 0) {
                let n = 0, bytes = 0;
                for (const l of rout.text.split("\n")) {
                    const f = l.split("\t");
                    if (f[0] === "frames") n = parseInt(f[1], 10);
                    else if (f[0] === "bytes") bytes = parseInt(f[1], 10);
                }
                const frames = [];
                root.builtRev++;
                for (let i = 0; i < n; i++) frames.push(root.buildDir + "/frame-" + i + ".png?v=" + root.builtRev);
                root.builtFrames = frames;
                root.builtMB = Math.round(bytes / 1e5) / 10;
                root.builtKey = key;
                if (root._installAfterBuild) {
                    root._installAfterBuild = false;
                    Qt.callLater(root._installVideo);
                } else {
                    root.busy = false;
                    root.messageOk = true;
                    root.message = I18n.tr("Đã dựng ") + n + I18n.tr(" khung hình, ") + root.builtMB + I18n.tr(" MB — xem trước bên dưới chạy đúng như lúc khởi động");
                }
                return;
            }
            root._installAfterBuild = false;
            root._done(code, err);
        }
        // a process that never starts emits no `exited`
        onRunningChanged: if (!running && root.busy && !exitedOk) { root._installAfterBuild = false; root._done(-1, ""); }
    }
    Process {
        id: bootCheck
        command: ["sh", "-c", 'grep -qw splash /proc/cmdline || echo cmdline; grep -hqE "^[[:space:]]*HOOKS=.*plymouth" /etc/mkinitcpio.conf /etc/mkinitcpio.conf.d/*.conf 2>/dev/null || echo hook']
        stdout: StdioCollector {
            onStreamFinished: {
                const miss = text.split("\n").filter(l => l);
                if (!miss.length) return;
                root.messageOk = false;
                root.message += " — " + (miss.includes("cmdline") ? I18n.tr("chưa hiện được: thêm \"splash\" vào dòng lệnh kernel (bootloader)") : "")
                    + (miss.length === 2 ? "; " : "") + (miss.includes("hook") ? I18n.tr("thêm hook plymouth vào HOOKS của /etc/mkinitcpio.conf rồi sudo mkinitcpio -P") : "");
            }
        }
    }
}
