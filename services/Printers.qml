pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/printers.js" as P
import "../lib/proc.js" as Proc

// Printers (6.68, CUPS): the printers, the default one and the print queue (`lpstat`, lib/printers.js);
// cancel a job / every job of a printer; add a printer with the system tool. Read only while someone
// looks (`watching`: the system panel's tiles or Printers page), every 3 s, and once after a cancel.
// Trying it without printers: dev/fake-cups (a fake lpstat / cancel).
Singleton {
    id: root

    property bool watching: false
    property bool chip: false             // 6.68.1: a bar has the "printing" chip (modules/bar/PrintIndicator.qml)
    property bool available: false        // lpstat installed
    property bool haveTool: false         // system-config-printer installed
    property bool running: true           // the CUPS scheduler answers
    property var printers: []             // [{ name, state: idle | printing | disabled, job, reason, isDefault }]
    property var jobs: []                 // [{ id, printer, user, size, printing }]
    property string error: ""             // the last cancel's error

    function refresh(): void { if (available && !lister.running) lister.running = true; }
    function cancel(id: string): void { run(P.cancelArgv(id)); }
    function cancelAll(printer: string): void { run(P.cancelAllArgv(printer)); }
    function run(argv: var): void {
        if (!argv || canceller.running) return;
        error = "";
        canceller.command = argv;
        canceller.running = true;
    }
    function add(): void { Quickshell.execDetached(P.addArgv(haveTool)); }
    // 6.157.9: Settings → Máy in
    property string notice: ""          // the last test page sent ("" = none)
    function setDefault(printer: string): void { run(P.defaultArgv(printer)); }
    function testPage(printer: string): void { notice = ""; run(P.testArgv(printer)); if (P.testArgv(printer)) notice = printer; }

    onWatchingChanged: refresh()

    Process {
        running: true
        command: Proc.haveArgv(["lpstat", "system-config-printer"])
        stdout: StdioCollector {
            onStreamFinished: {
                const s = Proc.present(text);
                root.available = !!s["lpstat"];
                root.haveTool = !!s["system-config-printer"];
                root.refresh();
            }
        }
    }
    readonly property int pollMs: P.pollMs({ watching: watching, chip: chip, printers: printers.length })
    Timer { interval: Math.max(1000, root.pollMs); repeat: true; running: root.pollMs > 0 && root.available; onTriggered: root.refresh() }
    Process {
        id: lister
        command: ["env", "LC_ALL=C", "lpstat", "-p", "-d", "-o"]
        stdout: StdioCollector { id: listOut }
        stderr: StdioCollector { id: listErr }
        onExited: {
            const r = P.parse(listOut.text + "\n" + listErr.text);
            root.running = r.running;
            root.printers = r.printers;
            root.jobs = r.jobs;
        }
    }
    Process {
        id: canceller
        stderr: StdioCollector { id: cancelErr }
        onExited: code => {
            if (code !== 0) { root.error = cancelErr.text.trim().split("\n").pop() || ("cancel: " + code); root.notice = ""; }
            root.refresh();
        }
    }
}
