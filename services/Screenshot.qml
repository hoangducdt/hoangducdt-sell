pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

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
            root.pending = "";
        }
    }
    // Open the newest screenshot (niri's screenshot dir) in satty / swappy, else the default viewer.
    function editLatest(): void {
        // niri saves to ~/Pictures/Screenshots unless its screenshot-path is null — then the last
        // screenshot is the one on the clipboard (niri always copies it)
        Quickshell.execDetached(["sh", "-c", 'f=$(ls -t "$(xdg-user-dir PICTURES)"/Screenshots/*.png "$HOME"/Pictures/Screenshots/*.png 2>/dev/null | head -1); if [ -z "$f" ] && wl-paste -l 2>/dev/null | grep -qx image/png; then f="$1/sell-edit-$$.png"; wl-paste -t image/png > "$f"; fi; [ -n "$f" ] || { notify-send -a sell "$2"; exit 0; }; if command -v satty >/dev/null; then satty --filename "$f"; elif command -v swappy >/dev/null; then swappy -f "$f"; else xdg-open "$f"; fi', "sh", Paths.runtimeDir, I18n.tr("Chưa có ảnh chụp nào")]);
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
        Quickshell.execDetached(["notify-send", "-a", "sell", I18n.tr("Đã copy màu ") + hex]);
    }
    Process {
        id: freezer
        command: ["sh", "-c", 'R=$1; o=$(niri msg --json focused-output | sed -n \'s/.*"name": *"\\([^"]*\\)".*/\\1/p\' | head -1); f="$R/sell-pick-$$.png"; grim ${o:+-o "$o"} "$f" && printf "%s\\n%s\\n" "$o" "$f"', "sh", Paths.runtimeDir]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.trim().split("\n");
                if (l.length < 2) { root.pickCb = null; return; }
                root.frozenScreen = l[0];
                root.frozen = l[1];
            }
        }
    }
}
