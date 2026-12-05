pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/proc.js" as Proc

// Date & time (timedatectl; changes ask for authentication through polkit) and XDG autostart.
Singleton {
    id: root

    property string timezone: ""
    property bool ntp: false
    property var zones: []
    property var autostart: []          // [{ id, name, enabled, source, exec }]

    function refresh(): void { show.rerun(); if (!zones.length) zoneList.running = true; refreshAutostart(); }
    function setTimezone(z: string): void { if (zones.indexOf(z) >= 0) run(["timedatectl", "set-timezone", z]); }
    function setNtp(on: bool): void { run(["timedatectl", "set-ntp", on ? "true" : "false"]); }
    function run(cmd: var): void { act.command = cmd; act.running = true; }

    function refreshAutostart(): void { asList.running = true; }
    function asCmd(args: var): void { asAct.command = [Quickshell.shellDir + "/scripts/autostart.sh"].concat(args); asAct.running = true; }

    RerunProcess {
        id: show
        command: Proc.run(["timedatectl", "show", "-p", "Timezone", "-p", "NTP"])
        stdout: StdioCollector {
            onStreamFinished: {
                for (const l of text.split("\n")) {
                    if (l.startsWith("Timezone=")) root.timezone = l.slice(9);
                    if (l.startsWith("NTP=")) root.ntp = l.slice(4) === "yes";
                }
            }
        }
    }
    Process {
        id: zoneList
        command: Proc.run(["timedatectl", "list-timezones"])
        stdout: StdioCollector { onStreamFinished: root.zones = text.split("\n").filter(z => z) }
    }
    Process { id: act; onExited: show.rerun() }
    Process {
        id: asList
        command: [Quickshell.shellDir + "/scripts/autostart.sh", "list"]
        stdout: StdioCollector {
            onStreamFinished: root.autostart = text.split("\n").filter(l => l).map(l => {
                const f = l.split("\t");
                return { id: f[0], name: f[1], enabled: f[2] === "1", source: f[3], exec: f[4] ?? "" };
            })
        }
    }
    Process { id: asAct; onExited: root.refreshAutostart() }
}
