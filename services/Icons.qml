pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/syslook.js" as L
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var files: ({})
    readonly property string want: SysLook.liveIcons.join("\n")
    onWantChanged: load()
    Component.onCompleted: load()

    function path(name: string, fallback: var): string {
        if (!name && typeof fallback === "string") return path(fallback, true);
        const abs = L.absPath(name) ? L.absIcon(name, known) : "";
        if (abs === "ask") ask(L.absPath(name));
        if (abs === "ask" || abs === "fallback") return typeof fallback === "string" ? path(fallback, true) : "";
        const f = L.iconFile(files, name);
        if (f) return f;
        if (typeof fallback !== "string" || !L.iconFile(files, fallback)) return Quickshell.iconPath(name, fallback);
        return Quickshell.iconPath(name, true) || L.iconFile(files, fallback);
    }
    function source(url: string): string {
        return url.startsWith("image://icon/") ? L.iconFile(files, url) || url : url;
    }

    property var known: ({})
    property var _asking: ({})
    function ask(p: string): void {
        if (_asking[p]) return;
        _asking[p] = true;
        Qt.callLater(askNow);
    }
    function askNow(): void {
        if (existsProc.running) return;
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
        if (proc.running) { proc.again = true; return; }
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
