import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/playlan.js" as L
import "../../../lib/proc.js" as Proc

Item {
    id: root

    property bool wanted: false
    property var devices: []
    property bool searching: false
    property var cast: ({ state: "off" })
    property var trail: []
    property var items: []
    property bool listing: false
    property string problem: ""
    readonly property bool casting: cast.state !== "off"
    property bool started: false
    property var pending: []

    function send(o: var): void {
        const line = JSON.stringify(o) + "\n";
        wanted = true;
        if (started) proc.write(line);
        else pending = pending.concat([line]);
    }
    function find(): void { problem = ""; devices = []; searching = true; send({ op: "find" }); }
    function enter(id: string, folder: string, title: string): void { problem = ""; trail = trail.concat([{ id, folder, title }]); listing = true; items = []; send({ op: "list", id, folder }); }
    function up(): void {
        const rest = trail.slice(0, -1), to = rest[rest.length - 1];
        items = [];
        trail = rest;
        if (to) { listing = true; send({ op: "list", id: to.id, folder: to.folder }); }
    }
    function play(id: string, path: string, title: string, at: real): void {
        problem = "";
        cast = { state: "loading", id };
        send(path.startsWith("/") ? { op: "cast", id, path, title, at: Math.round(at) } : { op: "cast", id, url: path, title, at: Math.round(at) });
    }
    function stop(): void { send({ op: "stop" }); }

    Process {
        id: proc
        running: root.wanted
        stdinEnabled: true
        command: Proc.helperArgv(Quickshell.shellDir + "/scripts/files-build.sh", Proc.binDir(Quickshell.env("SELL_FILES_BINDIR"), Paths.home) + "/sell-files", ["lan"])
        stderr: StdioCollector { id: err }
        stdout: SplitParser {
            onRead: line => {
                const m = L.heard(line);
                if (!m) return;
                if (m.t === "device") root.devices = L.joined(root.devices, m.device);
                else if (m.t === "found") root.searching = false;
                else if (m.t === "list") { const now = root.trail[root.trail.length - 1]; if (now && now.id === m.id && now.folder === m.folder) { root.items = m.items || []; root.listing = false; } }
                else if (m.t === "status") root.cast = m;
                else {
                    root.problem = I18n.tr(L.fault(m.code)) + (m.text ? ": " + m.text : "");
                    root.listing = false;
                    if (m.code !== "lost" && root.cast.state === "loading") root.cast = { state: "off" };
                }
            }
        }
        onStarted: { root.started = true; for (const l of root.pending) write(l); root.pending = []; }
        onExited: code => {
            root.started = false;
            root.wanted = false;
            root.searching = false;
            root.listing = false;
            root.cast = { state: "off" };
            if (code !== 0) root.problem = I18n.tr("Phần tìm thiết bị trong mạng không chạy được") + ": " + err.text.trim().split("\n").pop();
        }
    }
}
