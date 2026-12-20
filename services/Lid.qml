pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/lid.js" as D

// 6.157.7: what closing the lid does (docs/6.157.7-lid.md; lib/lid.js) — Settings → Thông báo & Nguồn →
// Nguồn & nghỉ, laptops only (a lid switch or a battery). Read from logind over D-Bus while shown; written by
// the root helper (pkexec /usr/lib/hoangducdt/lid), which reloads logind.
Singleton {
    id: root

    property bool laptop: false
    property bool helper: false
    property bool watching: false
    property var cur: null              // { battery, ac, docked, canHibernate } (null: logind not read)
    property string error: ""
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching && laptop) reader.rerun()
    // → "" when started, else why not
    function set(battery: string, ac: string, docked: string): string {
        if (!helper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        const a = D.argv(battery, ac, docked);
        if (!a || runner.running) return "";
        error = "";
        runner.command = a;
        runner.running = true;
        return "";
    }

    Process {
        running: true
        // (a lid switch: logind's own LidClosed property answers only when there is one; a battery as a fallback)
        command: ["sh", "-c", '{ ls /proc/acpi/button/lid/* || ls /sys/class/power_supply/BAT*; } >/dev/null 2>&1 && echo laptop; [ -x "$1" ] && echo helper; true', "sh", D.HELPER]
        stdout: StdioCollector {
            onStreamFinished: { root.laptop = /^laptop$/m.test(text); root.helper = /^helper$/m.test(text); if (root.watching && root.laptop) reader.rerun(); }
        }
    }
    RerunProcess {
        id: reader
        command: ["sh", "-c", 'm="org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager"; '
            + 'busctl get-property $m HandleLidSwitch HandleLidSwitchExternalPower HandleLidSwitchDocked 2>/dev/null; busctl call $m CanHibernate 2>/dev/null; true']
        stdout: StdioCollector { onStreamFinished: root.cur = D.parse(text) }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0 && code !== 126) root.error = runErr.text.trim().split("\n").pop() || ("lid: " + code);
            // (saved as the system installer's option too: its --repair laptop applied the older pick again — audit 11 R1#11)
            const o = code === 0 ? D.dotOptions(runner.command[3], runner.command[4]) : null;
            if (o) Quickshell.execDetached(["bash", Quickshell.shellDir + "/scripts/dot-options.sh", "set", "LID_ACTION=" + o.LID_ACTION, "LID_ACTION_AC=" + o.LID_ACTION_AC]);
            reader.rerun();
        }
    }
}
