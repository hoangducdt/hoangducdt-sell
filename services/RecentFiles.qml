pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/recentfiles.js" as R
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var list: []
    property bool requested: false
    readonly property int max: 80

    function ensure(): void {
        if (requested) file.reload();
        else requested = true;
    }
    property bool known: false
    property bool remember: true
    property int days: -1
    function loadPolicy(): void { ensure(); policy.rerun(); }
    function setRemember(v: bool): void { remember = v; _set("remember-recent-files", String(v)); }
    function setDays(n: int): void { days = n; _set("recent-files-max-age", String(n)); }
    function _set(key: string, v: string): void { Quickshell.execDetached(["gsettings", "set", R.SCHEMA, key, v]); }
    function clear(): void { if (list.length) { file.setText(R.EMPTY); list = []; } }
    function open(path: string): void {
        Quickshell.execDetached(R.openArgv(path));
    }
    function openFolder(path: string): void {
        Quickshell.execDetached(R.openArgv(path.slice(0, path.lastIndexOf("/")) || "/"));
    }

    FileView {
        id: file
        path: root.requested ? Paths.dataHome + "/recently-used.xbel" : ""
        printErrors: false
        atomicWrites: true
        onLoaded: root.list = R.parse(text(), root.max)
        onLoadFailed: root.list = []
    }
    RerunProcess {
        id: policy
        command: Proc.run(["gsettings", "list-recursively", R.SCHEMA])
        stdout: StdioCollector {
            onStreamFinished: {
                const p = R.parsePolicy(text);
                root.known = p !== null;
                if (p) { root.remember = p.remember; root.days = p.days; }
            }
        }
    }
}
