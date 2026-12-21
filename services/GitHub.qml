pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/github.js" as G
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property int minutes: Config.get("github.minutes", 5)
    readonly property bool notify: Config.get("github.notify", true)
    property bool installed: false
    property bool signedIn: false
    readonly property bool ready: installed && signedIn
    property var prs: []
    property var alerts: ({})
    readonly property var sum: G.summary(prs, alerts)
    property double at: 0
    property var lastRed: null
    property int users: 0

    function acquire(): void { users++; if (users === 1) check.running = true; }
    function release(): void { users = Math.max(0, users - 1); }
    function refresh(): void { if (ready && !lister.running && !alerter.running) lister.running = true; }

    Process {
        id: check
        command: ["sh", "-c", 'command -v gh >/dev/null 2>&1 || exit 2; gh auth status >/dev/null 2>&1']
        onExited: code => {
            root.installed = code !== 2;
            root.signedIn = code === 0;
            root.refresh();
        }
    }
    Timer {
        interval: Math.max(1, root.minutes) * 60000; repeat: true
        running: root.users > 0 && root.ready
        onTriggered: root.refresh()
    }
    Process {
        id: lister
        command: Proc.run(G.listArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                root.prs = G.parse(text);
                const a = G.alertsArgv(root.prs);
                if (a) { alerter.command = Proc.run(a); alerter.running = true; }
                else root.settle({});
            }
        }
        onExited: code => { if (code !== 0) check.running = true; }
    }
    Process {
        id: alerter
        stdout: StdioCollector { onStreamFinished: root.settle(G.parseAlerts(text)) }
    }
    function settle(a: var): void {
        alerts = a;
        at = Date.now();
        for (const p of G.newlyRed(lastRed, prs, a))
            if (notify) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("PR đỏ: %1#%2").arg(p.repo).arg(p.number), p.title, { icon: "dialog-warning" }));
        lastRed = G.redKeys(prs, a);
    }
}
