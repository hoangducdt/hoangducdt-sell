pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/dockerauto.js" as A
import "../lib/dockerstack.js" as K
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/docker-auto.sh"
    readonly property var set: Config.get("docker.auto", {})
    readonly property string conf: A.conf(Object.assign({}, set, { backupDir: K.cleanDir(set.backupDir, Paths.home) }), s => I18n.tr(s))
    property var st: A.parseStatus("")
    property int users: 0
    property string error: ""
    readonly property bool running: st.running || starter.running
    property string asked: ""
    readonly property string restoring: asked || st.restoring

    function acquire(): void { users++; refresh(); }
    function release(): void { users = Math.max(0, users - 1); }
    function refresh(): void { reader.rerun(); }
    function put(key: string, value: var): void { Config.set("docker.auto." + key, value); later.restart(); }
    function toggle(key: string, value: string): void { put(key, A.toggled(set[key], value)); }
    function setBackupDir(path: string): bool {
        const d = K.cleanDir(path, Paths.home);
        if (path.trim() !== "" && !d) { error = I18n.tr("Đường dẫn phải bắt đầu bằng / hoặc ~: %1").arg(path); return false; }
        error = "";
        if (d !== (set.backupDir ?? "")) put("backupDir", d);
        return true;
    }
    function runNow(): void { if (!running) starter.running = true; }

    function restore(name: string, stamp: string): void {
        if (running || restoring) return;
        asked = name;
        Quickshell.execDetached(["setsid", "nice", "-n", "10", script, "restore", name, stamp]);
        forget.restart();
    }

    Component.onCompleted: refresh()
    property bool _read: false
    property bool _checked: false
    property bool _settled: false
    readonly property bool stuck: _settled && A.stuck(set, st)
    readonly property bool _wanted: A.any(set) || st.watch || st.timer
    onConfChanged: if (_checked && _wanted && !Config.parseError) later.restart()
    function _renew(): void {
        if (_checked || !_read || !Config.loadedOk || Config.parseError) return;
        _checked = true;
        if (_wanted) later.restart(); else _settled = true;
    }
    Connections { target: Config; function onLoadedOkChanged(): void { root._renew(); } }

    Timer { id: later; interval: 600; onRunningChanged: if (running) root._settled = false; onTriggered: { root.error = ""; applier.ask(["sh", "-c", 'printf %s "$2" | "$1" apply', "sh", root.script, root.conf]); } }
    Timer { id: forget; interval: 3000; onTriggered: { root.asked = ""; root.refresh(); } }
    Timer { interval: root.running || root.restoring ? 2000 : 10000; repeat: true; running: root.users > 0; onTriggered: root.refresh() }
    RerunProcess {
        id: reader
        command: Proc.run([root.script, "status"])
        stdout: StdioCollector { onStreamFinished: { root.st = A.parseStatus(text); root._read = true; root._renew(); if (root._checked && !later.running && !applier.running) root._settled = true; } }
    }
    QueuedProcess {
        id: applier
        stderr: StdioCollector { onStreamFinished: { const l = text.trim().split("\n").pop(); if (l) root.error = I18n.tr("Không áp dụng được Docker tự động") + ": " + l; } }
        onExited: root.refresh()
    }
    Process {
        id: starter
        command: Proc.run(["systemctl", "--user", "start", "sell-docker-daily.service"])
        onExited: root.refresh()
    }
}
