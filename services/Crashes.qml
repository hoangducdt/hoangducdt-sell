pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/crash.js" as C
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool available: false
    readonly property bool on: Config.get("crash.notify", true) === true
    readonly property var ignored: Config.get("crash.ignore", [])
    readonly property bool want: available && on
    property var groups: ({})

    function nameOf(lookups: var): var {
        for (const id of lookups) { const e = Apps.lookup(id); if (e) return { name: e.name, icon: e.icon }; }
        return { name: lookups[0], icon: "" };
    }
    function ignore(key: string): void { Config.set("crash.ignore", C.addIgnore(ignored, key)); }
    function unignore(key: string): void { Config.set("crash.ignore", ignored.filter(k => k !== key)); }
    function details(pid: int): void {
        const argv = C.infoArgv(pid);
        if (argv) Quickshell.execDetached(L.terminalArgv(Config.terminal(), argv));
    }
    function tell(n: var): void {
        const app = nameOf(n.lookups);
        const body = (n.count > 1 ? I18n.tr("%1 lần").arg(n.count) + " · " : "") + I18n.tr("Tín hiệu %1").arg(n.signal || "?");
        notice.createObject(root, { key: n.key, pid: n.pid, command: Proc.guarded(Proc.notifyArgv(I18n.tr("%1 bị sập").arg(app.name), body,
            { icon: app.icon || "dialog-error", actions: ["info=" + I18n.tr("Xem chi tiết"), "ignore=" + I18n.tr("Bỏ qua ứng dụng này")] })) }).running = true;
    }
    onWantChanged: watcher.running = want

    Process {
        running: true
        command: Proc.haveArgv(["coredumpctl", "journalctl"])
        stdout: StdioCollector { onStreamFinished: { const p = Proc.present(text); root.available = !!p.coredumpctl && !!p.journalctl; } }
    }
    Process {
        id: watcher
        command: Proc.guarded(["sh", "-c", C.WATCH_SH])
        stdout: SplitParser {
            onRead: line => {
                const hit = C.judge(C.parseLine(line), { runtime: Paths.runtimeDir, ignore: root.ignored });
                if (!hit) return;
                root.groups = C.add(root.groups, hit);
                if (!settle.running) settle.start();
            }
        }
        property double since: 0
        property int fails: 0
        onStarted: since = Date.now()
        onExited: {
            if (!root.want) return;
            const r = Proc.restartPlan({ fails, since }, Date.now(), { base: 60000, cap: 3600000 });
            fails = r.fails;
            retry.interval = r.delay;
            retry.restart();
        }
    }
    Timer { id: retry; onTriggered: if (root.want) watcher.running = true }
    Timer {
        id: settle
        interval: 5000
        onTriggered: {
            const r = C.flush(root.groups, Date.now());
            root.groups = r.groups;
            for (const n of r.notices) if (root.ignored.indexOf(n.key) < 0) root.tell(n);
        }
    }
    Component {
        id: notice
        Process {
            id: np
            property string key
            property int pid
            stdout: StdioCollector { id: picked }
            onExited: {
                const a = picked.text.trim();
                if (a === "info") root.details(np.pid);
                else if (a === "ignore") root.ignore(np.key);
                np.destroy();
            }
        }
    }
}
