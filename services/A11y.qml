pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/a11y.js" as A
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool reduceMotion: Config.get("appearance.reduceMotion", false) === true
    readonly property bool highContrast: Config.get("appearance.highContrast", false) === true
    readonly property bool largeText: Config.get("appearance.largeText.on", false) === true
    readonly property var on: A.active({ reduceMotion, highContrast, largeText, orca: orca.running })

    function setMotion(v: bool): void { Config.set("appearance.reduceMotion", v); }
    function setContrast(v: bool): void { Config.set("appearance.highContrast", v); }
    function setLarge(v: bool): void {
        if (v === largeText || gtkGet.running) return;
        if (v) { gtkGet.running = true; return; }
        const r = A.largeOff(Config.get("appearance.largeText", ({})));
        Config.set("appearance.font.scale", r.shell);
        Quickshell.execDetached(A.gtkArgv(r.gtk));
        Config.set("appearance.largeText", { on: false, shell: 1, gtk: 1 });
    }
    property var orca: ({ running: false, wanted: false, installed: false })
    property bool orcaStarted: false
    function checkOrca(): void { orcaCheck.running = true; }
    function setOrca(v: bool): void {
        if (v && !orca.installed) return;
        Quickshell.execDetached(A.orcaArgv(v));
        orca = Object.assign({}, orca, { running: v, wanted: v });
        orcaRecheck.restart();
    }
    function toggleOrca(): void { setOrca(!orca.running); }
    Component.onCompleted: checkOrca()
    Process {
        id: orcaCheck
        command: ["sh", "-c", A.ORCA_CHECK]
        stdout: StdioCollector {
            onStreamFinished: {
                root.orca = A.parseOrca(text);
                if (!root.orcaStarted) {
                    root.orcaStarted = true;
                    if (root.orca.wanted && !root.orca.running && root.orca.installed) root.setOrca(true);
                }
            }
        }
    }
    Timer { id: orcaRecheck; interval: 2000; onTriggered: root.checkOrca() }
    Timer { interval: 15000; repeat: true; running: root.orca.running; onTriggered: root.checkOrca() }

    Process {
        id: gtkGet
        command: Proc.run(["gsettings", "get", "org.gnome.desktop.interface", "text-scaling-factor"])
        stdout: StdioCollector {
            onStreamFinished: {
                const s = A.largeOn(Config.get("appearance.font.scale", 1.0), text);
                Config.set("appearance.largeText", { on: true, shell: s.shell, gtk: s.gtk });
                Config.set("appearance.font.scale", s.set.shell);
                Quickshell.execDetached(A.gtkArgv(s.set.gtk));
            }
        }
    }
}
