pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/firewall.js" as F
import "../lib/onedrive.js" as O

// 6.157.5: the firewall (docs/6.157.5-firewall.md; lib/firewall.js) — Settings → Mạng & Bluetooth →
// "Tường lửa", only when ufw is installed. Read without root (ufw.conf, user.rules) while the tab shows;
// changed only through the root helper (pkexec /usr/lib/hoangducdt/firewall).
Singleton {
    id: root

    property bool installed: false
    property bool helper: false         // /usr/lib/hoangducdt/firewall installed (scripts/install.sh)
    property bool watching: false
    property bool on: false
    property bool readable: true        // the rules files could be read
    property var rules: []
    readonly property var groups: F.groups(rules)
    property string error: ""
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching) refresh()
    function refresh(): void { if (installed) reader.rerun(); }

    // → "" when started, else why not (the words for the row)
    function run(op: string, specs: var): string {
        if (!helper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        const argv = F.helperArgv(op, specs);
        if (!argv) return I18n.tr("Cổng 1–65535 (hoặc khoảng, vd 6000:6010)");
        if (runner.running) return I18n.tr("Đang thực hiện…");
        error = "";
        runner.command = argv;
        runner.running = true;
        return "";
    }

    Process {
        running: true
        command: ["sh", "-c", '{ command -v ufw || [ -x /usr/bin/ufw ]; } >/dev/null && echo ufw; [ -x "$1" ] && echo helper; true', "sh", F.HELPER]
        stdout: StdioCollector {
            onStreamFinished: { root.installed = text.indexOf("ufw") >= 0; root.helper = text.indexOf("helper") >= 0; if (root.watching) root.refresh(); }
        }
    }
    RerunProcess {
        id: reader
        command: ["sh", "-c", 'echo @@CONF; cat "$1" 2>/dev/null; echo @@RULES; cat "$2" "$3" 2>/dev/null || echo @@UNREADABLE', "sh", F.CONF].concat(F.RULES)
        stdout: StdioCollector {
            onStreamFinished: {
                const s = O.sections(text);
                root.on = F.enabled(s.CONF);
                root.readable = s.UNREADABLE === undefined;
                root.rules = F.parseRules(s.RULES);
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            // (126 / 127: the password asked was cancelled / refused — nothing changed, nothing to say)
            if (code !== 0 && code !== 126) root.error = runErr.text.trim().split("\n").pop() || ("firewall: " + code);
            root.refresh();
        }
    }
    Timer {
        interval: 10000
        repeat: true
        running: root.watching && root.installed
        onTriggered: root.refresh()
    }
}
