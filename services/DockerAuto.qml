pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/dockerauto.js" as A
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/docker-auto.sh"
    readonly property var set: Config.get("docker.auto", {})
    readonly property string conf: A.conf(set, s => I18n.tr(s))
    property var st: A.parseStatus("")
    property int users: 0
    property string error: ""
    readonly property bool running: st.running || starter.running

    function acquire(): void { users++; refresh(); }
    function release(): void { users = Math.max(0, users - 1); }
    function refresh(): void { reader.rerun(); }
    function put(key: string, value: var): void { Config.set("docker.auto." + key, value); later.restart(); }
    function toggle(key: string, value: string): void { put(key, A.toggled(set[key], value)); }
    function runNow(): void { if (!running) starter.running = true; }

    Component.onCompleted: if (A.any(set)) refresh()
    property bool _checked: false
    function _moved(): void {
        if (_checked) return;
        _checked = true;
        if (A.any(set) && st.exec !== script) later.restart();
    }

    Timer { id: later; interval: 600; onTriggered: { root.error = ""; applier.ask(["sh", "-c", 'printf %s "$2" | "$1" apply', "sh", root.script, root.conf]); } }
    Timer { interval: root.running ? 2000 : 10000; repeat: true; running: root.users > 0; onTriggered: root.refresh() }
    RerunProcess {
        id: reader
        command: Proc.run([root.script, "status"])
        stdout: StdioCollector { onStreamFinished: { root.st = A.parseStatus(text); root._moved(); } }
    }
    QueuedProcess {
        id: applier
        stderr: StdioCollector { onStreamFinished: root.error = text.trim().split("\n").pop() }
        onExited: root.refresh()
    }
    Process {
        id: starter
        command: Proc.run(["systemctl", "--user", "start", "sell-docker-daily.service"])
        onExited: root.refresh()
    }
}
