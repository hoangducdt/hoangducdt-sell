pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/snippets.js" as S
import "../lib/datefmt.js" as Df

// 6.65: snippets (config snippets, lib/snippets.js) — copied to the clipboard from the launcher (prefix &),
// or by key: qs ipc call snippets copy <key> (a niri key can run that). {clipboard} reads the clipboard
// first (wl-paste); nothing in a snippet is run.
Singleton {
    id: root

    readonly property var list: S.clean(Config.get("snippets", []))

    function put(l: var): void { Config.set("snippets", S.clean(l)); }

    function copy(s: var): void {
        if (!s) return;
        if (!S.needsClipboard(s.text)) { finish(s.text, ""); return; }
        if (paste.running) return;
        paste.text = s.text;
        paste.running = true;
    }
    // by key (IPC); false when there is none
    function copyKey(key: string): bool {
        const s = S.find(list, key);
        if (!s) {
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không có đoạn mẫu “%1”").arg(key), I18n.tr("Thêm trong Cài đặt → Trình mở ứng dụng → Đoạn văn mẫu"), { icon: "dialog-warning" }));
            return false;
        }
        copy(s);
        return true;
    }
    function finish(text: string, clip: string): void {
        Clipboard.copyText(S.expand(text, { now: new Date(), lang: I18n.lang, clipboard: clip, df: Df }));
    }

    Process {
        id: paste
        property string text: ""
        command: Proc.run(["wl-paste", "--no-newline", "--type", "text"])
        // (an empty or non-text clipboard: {clipboard} becomes nothing)
        stdout: StdioCollector { onStreamFinished: root.finish(paste.text, text) }
    }
}
