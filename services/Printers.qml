pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/printers.js" as P
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool watching: false
    property bool chip: false
    property bool available: false
    property bool haveTool: false
    property bool running: true
    property var printers: []
    property var jobs: []
    property string error: ""

    function refresh(): void { if (available && !lister.running) lister.running = true; }
    function cancel(id: string): void { run(P.cancelArgv(id)); }
    function cancelAll(printer: string): void { run(P.cancelAllArgv(printer)); }
    function run(argv: var): void {
        if (!argv || canceller.running) return;
        error = "";
        canceller.command = argv;
        canceller.running = true;
    }
    function openAdmin(): void { Quickshell.execDetached(P.addArgv(haveTool)); }

    property bool helper: false
    property bool canFind: false
    property var found: []
    property bool looked: false
    readonly property bool finding: finder.running
    readonly property bool working: worker.running
    property string workingOn: ""
    property var options: ({})
    signal added(string printer)
    readonly property string noHelper: I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh")

    function find(): void { if (canFind && !finder.running) { looked = true; finder.running = true; } }
    function add(uri: string, title: string): void {
        const name = P.queueName(title, printers.map(p => p.name));
        manage(P.newArgv(name, uri, title), title);
    }
    function rename(printer: string, title: string): void { manage(P.titleArgv(printer, title), title); }
    function remove(printer: string): void { manage(P.removeArgv(printer), printer); }
    function manage(argv: var, what: string): void {
        if (!argv || worker.running) return;
        if (!helper) { error = noHelper; return; }
        error = "";
        notice = "";
        workingOn = what;
        worker.command = argv;
        worker.running = true;
    }
    function readOptions(printer: string): void {
        const a = P.optionsArgv(printer);
        if (!a || optioner.running) return;
        optioner.printer = printer;
        optioner.command = Proc.run(a);
        optioner.running = true;
    }
    function setPaper(printer: string, paper: string): void { choose(printer, P.paperArgv(printer, paper)); }
    function setSides(printer: string, side: string): void { choose(printer, P.sidesArgv(printer, side)); }
    function choose(printer: string, argv: var): void {
        if (!argv || chooser.running) return;
        error = "";
        chooser.printer = printer;
        chooser.command = argv;
        chooser.running = true;
    }
    property string notice: ""
    function setDefault(printer: string): void { run(P.defaultArgv(printer)); }
    function testPage(printer: string): void { notice = ""; run(P.testArgv(printer)); if (P.testArgv(printer)) notice = printer; }

    onWatchingChanged: refresh()

    Process {
        running: true
        command: Proc.haveArgv(["lpstat", "system-config-printer", "ippfind"])
        stdout: StdioCollector {
            onStreamFinished: {
                const s = Proc.present(text);
                root.available = !!s["lpstat"];
                root.canFind = !!s["ippfind"];
                root.haveTool = !!s["system-config-printer"];
                root.refresh();
            }
        }
    }
    readonly property int pollMs: P.pollMs({ watching: watching, chip: chip, printers: printers.length })
    Timer { interval: Math.max(1000, root.pollMs); repeat: true; running: root.pollMs > 0 && root.available; onTriggered: root.refresh() }
    Process {
        id: lister
        command: ["env", "LC_ALL=C.UTF-8", "lpstat", "-l", "-p", "-d", "-o", "-v"]
        stdout: StdioCollector { id: listOut }
        stderr: StdioCollector { id: listErr }
        onExited: {
            const r = P.parse(listOut.text + "\n" + listErr.text);
            root.running = r.running;
            if (JSON.stringify(r.printers) !== JSON.stringify(root.printers)) root.printers = r.printers;
            root.jobs = r.jobs;
        }
    }
    Process { running: true; command: ["test", "-x", P.HELPER]; onExited: code => root.helper = code === 0 }
    Process {
        id: finder
        command: P.findArgv()
        stdout: StdioCollector { onStreamFinished: root.found = P.found(text) }
    }
    Process {
        id: worker
        stderr: StdioCollector { id: workErr }
        onExited: code => {
            root.workingOn = "";
            if (code === 0 && command[2] === "add") root.added(command[3]);
            else if (code !== 0 && code !== 126) root.error = workErr.text.trim().split("\n").pop().replace(/^printers: (lpadmin: )?/, "") || ("printers: " + code);
            root.refresh();
        }
    }
    Process {
        id: optioner
        property string printer: ""
        stdout: StdioCollector { onStreamFinished: root.options = Object.assign({}, root.options, { [optioner.printer]: P.options(text) }) }
    }
    Process {
        id: chooser
        property string printer: ""
        stderr: StdioCollector { id: chooseErr }
        onExited: code => {
            if (code !== 0) root.error = chooseErr.text.trim().split("\n").pop() || ("lpoptions: " + code);
            root.readOptions(printer);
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
