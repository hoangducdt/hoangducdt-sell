pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/wol.js" as W

Singleton {
    id: root

    readonly property string listKey: JSON.stringify(Config.get("wol.machines", []))
    readonly property var machines: W.cleanList(JSON.parse(listKey))
    property int pick: 0
    readonly property var current: machines.length ? machines[Math.min(pick, machines.length - 1)] : null
    property string sentTo: ""
    property bool failed: false

    function setList(list: var): void { Config.set("wol.machines", W.cleanList(list)); }
    function put(name: string, target: string): bool {
        const t = W.parseTarget(target), n = String(name).trim();
        if (!t || !n) return false;
        const l = machines.filter(m => m.name !== n);
        l.push(Object.assign({ name: n }, t));
        setList(l);
        return true;
    }
    function targetText(m: var): string { return W.targetText(m); }
    function remove(name: string): void { setList(machines.filter(m => m.name !== name)); }
    function next(): void { if (machines.length) pick = (Math.min(pick, machines.length - 1) + 1) % machines.length; }
    function wake(m: var): void {
        const a = W.sendArgv(m);
        if (!a || sender.running) return;
        sender.target = m.name;
        sender.command = a;
        sender.running = true;
    }
    Process {
        id: sender
        property string target: ""
        onExited: code => { root.failed = code !== 0; root.sentTo = target; clear.restart(); }
    }
    Timer { id: clear; interval: 4000; onTriggered: { root.sentTo = ""; root.failed = false; } }
}
