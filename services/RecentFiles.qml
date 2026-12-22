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
    property int total: 0
    property string error: ""
    function setRemember(v: bool): void { _set("remember-recent-files", String(v)); }
    function setDays(n: int): void { _set("recent-files-max-age", String(n)); }
    function _set(key: string, v: string): void {
        if (setter.running) return;
        error = "";
        setter.command = Proc.run(["gsettings", "set", R.SCHEMA, key, v]);
        setter.running = true;
    }
    Process {
        id: setter
        stderr: StdioCollector { id: setErr }
        onExited: code => { if (code !== 0) root.error = setErr.text.trim().split("\n").pop() || "gsettings: " + code; policy.rerun(); }
    }
    function clear(): void { if (total > 0) { error = ""; file.setText(R.EMPTY); } }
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
        onLoaded: { root.list = R.parse(text(), root.max); root.total = R.count(text()); }
        onLoadFailed: { root.list = []; root.total = 0; }
        onSaved: { root.list = []; root.total = 0; }
        onSaveFailed: e => { root.error = I18n.tr("Không ghi được: ") + path; reload(); }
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
