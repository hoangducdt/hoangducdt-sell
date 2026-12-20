pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/syslook.js" as L
import "../lib/proc.js" as Proc

// Every app icon the shell draws. Quickshell takes its icon theme once, at start (scripts/run.sh); while
// Settings → Look has picked another since (SysLook.liveIcons), the files come from that theme here
// (scripts/icon-index.sh) — whoever reads path() / source() in a binding follows at once, no restart.
Singleton {
    id: root

    property var files: ({})          // icon name → file; empty: Quickshell's own lookup
    readonly property string want: SysLook.liveIcons.join("\n")
    onWantChanged: load()
    Component.onCompleted: load()

    // like Quickshell.iconPath(name, fallback): fallback = an icon name, or true ("" when there is none)
    function path(name: string, fallback: var): string {
        // (an Icon= that is a file: drawn once known to be there, the fallback meanwhile and when missing)
        const abs = L.absPath(name) ? L.absIcon(name, known) : "";   // (known read only for those: no re-draw of every icon)
        if (abs === "ask") ask(L.absPath(name));
        if (abs === "ask" || abs === "fallback") return typeof fallback === "string" ? path(fallback, true) : "";
        const f = L.iconFile(files, name);
        if (f) return f;
        if (typeof fallback !== "string" || !L.iconFile(files, fallback)) return Quickshell.iconPath(name, fallback);
        return Quickshell.iconPath(name, true) || L.iconFile(files, fallback);
    }
    // an icon url someone else made (the tray's image://icon/<name>)
    function source(url: string): string {
        return url.startsWith("image://icon/") ? L.iconFile(files, url) || url : url;
    }

    // absolute icon paths → whether the file is there (asked once each, a batch at a time — audit 11 R3#10)
    property var known: ({})
    property var _asking: ({})
    function ask(p: string): void {
        if (_asking[p]) return;
        _asking[p] = true;
        Qt.callLater(askNow);
    }
    function askNow(): void {
        if (existsProc.running) return;          // (the rest once it ends)
        const list = Object.keys(_asking).filter(p => known[p] === undefined);
        if (!list.length) return;
        existsProc.command = ["sh", "-c", "for f; do if [ -r \"$f\" ]; then echo \"1 $f\"; else echo \"0 $f\"; fi; done", "sh"].concat(list);
        existsProc.running = true;
    }
    Process {
        id: existsProc
        stdout: StdioCollector { onStreamFinished: root.known = Object.assign({}, root.known, L.parseExists(text)) }
        onRunningChanged: if (!running) Qt.callLater(root.askNow)
    }

    function load(): void {
        if (!want) { files = {}; return; }
        if (proc.running) { proc.again = true; return; }     // (picked again meanwhile: once more after)
        proc.asked = want;
        proc.command = Proc.run([Quickshell.shellDir + "/scripts/icon-index.sh"].concat(SysLook.liveIcons));
        proc.running = true;
    }
    Process {
        id: proc
        property string asked: ""
        property bool again: false
        stdout: StdioCollector { onStreamFinished: if (proc.asked === root.want) root.files = L.parseIconIndex(text) }
        onRunningChanged: if (!running && again) { again = false; Qt.callLater(root.load); }
    }
}
