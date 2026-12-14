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
        const f = L.iconFile(files, name);
        if (f) return f;
        if (typeof fallback !== "string" || !L.iconFile(files, fallback)) return Quickshell.iconPath(name, fallback);
        return Quickshell.iconPath(name, true) || L.iconFile(files, fallback);
    }
    // an icon url someone else made (the tray's image://icon/<name>)
    function source(url: string): string {
        return url.startsWith("image://icon/") ? L.iconFile(files, url) || url : url;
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
