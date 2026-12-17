pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/scan.js" as Scan
import "../lib/proc.js" as Proc
import "../lib/annotate.js" as A

// Uses niri's built-in screenshot tools (saved to its screenshot dir + clipboard).
Singleton {
    id: root

    // Shell panels fade out first so they never end up in the captured frame.
    property string pending: ""
    function later(what: string): void {
        ShellState.close();
        pending = what;
        delay.restart();
    }
    function region(): void { Niri.action("screenshot"); }
    function screen(): void { Niri.action("screenshot-screen"); }
    function window(): void { Niri.action("screenshot-window"); }

    Timer {
        id: delay
        interval: 500
        onTriggered: {
            if (root.pending === "region") root.region();
            else if (root.pending === "screen") root.screen();
            else if (root.pending === "window") root.window();
            else if (root.pending === "color") root.pickColor();
            else if (root.pending === "qr" || root.pending === "ocr") root.scan(root.pending);
            root.pending = "";
        }
    }
    // 6.134: the picture open in the built-in annotation window (modules/annotate/Annotate.qml), "" = closed
    property string annotateFile: ""
    function annotate(path: string): void { annotateFile = String(path || "").replace(/^file:\/\//, ""); }

    // Open the newest screenshot (niri's screenshot dir): in the built-in annotation window
    // (screenshot.editor "builtin", 6.134.2), or in satty / swappy, else the default viewer ("external").
    // niri saves to ~/Pictures/Screenshots unless its screenshot-path is null — then the last screenshot
    // is the one on the clipboard (niri always copies it)
    function editLatest(): void {
        if (String(Config.get("screenshot.editor", "builtin")) === "builtin") {
            if (latest.running) return;
            latest.command = ["sh", "-c", 'p=$(xdg-user-dir PICTURES 2>/dev/null); exec sh -c "$0" sh "$1" "${p:-$HOME/Pictures}/Screenshots" "$HOME/Pictures/Screenshots"', A.LATEST_SH, Paths.runtimeDir];
            latest.running = true;
            return;
        }
        Quickshell.execDetached(["sh", "-c", 'f=$(ls -t "$(xdg-user-dir PICTURES)"/Screenshots/*.png "$HOME"/Pictures/Screenshots/*.png 2>/dev/null | head -1); if [ -z "$f" ] && wl-paste -l 2>/dev/null | grep -qx image/png; then f="$1/sell-edit-$$.png"; wl-paste -t image/png > "$f"; fi; [ -n "$f" ] || { notify-send -a sell "$2"; exit 0; }; if command -v satty >/dev/null; then satty --filename "$f"; elif command -v swappy >/dev/null; then swappy -f "$f"; else xdg-open "$f"; fi', "sh", Paths.runtimeDir, I18n.tr("Chưa có ảnh chụp nào")]);
    }
    Process {
        id: latest
        stdout: StdioCollector {
            onStreamFinished: {
                if (text) root.annotate(text);
                else Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Chưa có ảnh chụp nào"), "", { icon: "edit" }));
            }
        }
    }
    // Colour picking: freeze the focused screen with grim, then
    // the ColorPickOverlay shows it with a magnifier; a click picks, Esc cancels.
    property var pickCb: null              // null = copy to clipboard
    property string frozen: ""             // screenshot file while picking ("" = not picking)
    property string frozenScreen: ""
    function pickColor(): void { pickColorFor(null); }
    function pickColorFor(cb: var): void {
        pickCb = cb;
        freezer.running = true;
    }
    function finishPick(hex: string): void {
        const cb = pickCb;
        pickCb = null;
        frozen = "";
        if (!hex) return;
        if (cb) { cb(hex); return; }
        Quickshell.execDetached(["wl-copy", "--", hex]);
        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã copy màu ") + hex));
    }
    Process {
        id: freezer
        command: ["sh", "-c", 'R=$1; o=$(' + Proc.FOCUSED_OUTPUT_SH + '); f="$R/sell-pick-$$.png"; grim ${o:+-o "$o"} "$f" && printf "%s\\n%s\\n" "$o" "$f"', "sh", Paths.runtimeDir]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.trim().split("\n");
                if (l.length < 2) { root.pickCb = null; return; }
                root.frozenScreen = l[0];
                root.frozen = l[1];
            }
        }
    }

    // QR / OCR on a region (lib/scan.js): niri's region UI saves to our file; its event starts the
    // reader; the text goes to the clipboard + a notification. Offered only when the tool exists.
    property bool canQr: false
    property bool canOcr: false
    Process {
        running: true
        command: Proc.run(Scan.TOOLS_ARGV)
        stdout: StdioCollector {
            onStreamFinished: { const t = Scan.tools(text); root.canQr = t.qr; root.canOcr = t.ocr; }
        }
    }
    property string scanMode: ""
    property string scanFile: ""
    property int scanSeq: 0
    function scan(mode: string): void {
        if (mode !== "qr" && mode !== "ocr") return;
        if (!(mode === "qr" ? canQr : canOcr)) {
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Chưa cài %1").arg(mode === "qr" ? "zbar (zbarimg)" : "tesseract")));
            return;
        }
        scanMode = mode;
        scanFile = Scan.capturePath(Paths.runtimeDir, ++scanSeq);
        scanExpire.restart();
        Niri.action(...Scan.captureArgv(scanFile));
    }
    // Esc in niri's UI sends nothing: forget the request after a while
    Timer { id: scanExpire; interval: 120000; onTriggered: { root.scanMode = ""; root.scanFile = ""; } }
    Connections {
        target: Niri
        function onScreenshotCaptured(path: string): void {
            if (!root.scanFile || path !== root.scanFile || reader.running) return;
            scanExpire.stop();
            reader.mode = root.scanMode;
            reader.command = Scan.readArgv(root.scanMode, path);
            root.scanMode = "";
            root.scanFile = "";
            reader.running = true;
        }
    }
    Process {
        id: reader
        property string mode: "qr"
        stdout: StdioCollector { id: readOut }
        onExited: code => {
            const r = Scan.result(mode, code, readOut.text);
            if (r.ok) {
                Quickshell.execDetached(["wl-copy", "--", r.text]);
                Quickshell.execDetached(Proc.notifyArgv(mode === "qr" ? I18n.tr("Đã copy nội dung mã QR") : I18n.tr("Đã copy chữ nhận dạng"), Scan.preview(r.text, 200)));
            } else {
                Quickshell.execDetached(Proc.notifyArgv(r.reason === "none" ? (mode === "qr" ? I18n.tr("Không thấy mã QR / mã vạch") : I18n.tr("Không nhận ra chữ nào")) : I18n.tr("Không đọc được ảnh chụp")));
            }
        }
    }
}
