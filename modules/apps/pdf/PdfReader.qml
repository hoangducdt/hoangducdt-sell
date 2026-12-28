import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/pdf.js" as P

Scope {
    id: root

    property string file: ""
    property bool live: false
    property var broken: ({})
    property int falls: 0
    property var queue: []
    property var now: null
    property int serial: 0
    property bool wanted: false
    property bool refusedOnce: false
    property bool busy: false
    readonly property string folder: Paths.runtimeDir + "/sell-pdf-" + Quickshell.processId
    readonly property int pid: proc.processId ?? 0
    signal opened(var doc)
    signal refused(string why)
    signal heard(var message)
    signal stopped()

    function start(path: string): void {
        file = path;
        falls = 0;
        broken = {};
        restart();
    }
    function endPaper(): void { if (!busy) return; busy = false; watch(); heard({ ev: "failed", op: "paper" }); }
    function watch(): void { if (busy || now) slow.restart(); else slow.stop(); }
    function restart(): void {
        endPaper();
        live = false;
        now = null;
        queue = [];
        refusedOnce = false;
        wanted = true;
        if (proc.running) proc.running = false;
        else launch();
    }
    function launch(): void {
        wanted = false;
        proc.command = P.workerArgv(Quickshell.shellDir, file, folder);
        proc.running = true;
        slow.restart();
    }
    function send(m: var): void { if (proc.running) proc.write(JSON.stringify(m) + "\n"); }
    function stop(): void { wanted = false; refusedOnce = true; live = false; if (proc.running) proc.signal(15); else stopped(); }
    function unlock(secret: string): void { slow.restart(); send({ op: "open", secret }); }
    function paper(): void { busy = true; slow.restart(); send({ op: "paper" }); }

    function ask(who: var, job: var): void {
        forget(who);
        if (!live) return;
        if (broken[job.page]) { who.failed(); return; }
        queue.push(Object.assign({ who }, job));
        pump();
    }
    function forget(who: var): void {
        queue = queue.filter(j => j.who !== who);
        if (now && now.who === who) now.who = null;
    }
    function pump(): void {
        if (now || !queue.length) return;
        let k = 0;
        for (let i = 1; i < queue.length; i++) if (queue[i].rank < queue[k].rank) k = i;
        now = queue.splice(k, 1)[0];
        now.id = ++serial;
        slow.restart();
        send({ op: "render", id: now.id, page: now.page, scale: now.scale, clip: now.part, dark: now.dark });
    }
    function drop(id: int): void { send({ op: "drop", id }); }
    function answer(m: var): void {
        if (m.ev === "open") { slow.stop(); refusedOnce = false; live = true; opened(m); }
        else if (m.ev === "bad") { slow.stop(); refusedOnce = true; refused(m.why); }
        else if (m.ev === "image" || (m.ev === "failed" && now && m.id === now.id)) {
            const job = now && now.id === m.id ? now : null;
            if (job) { now = null; watch(); }
            if (job && job.who) { if (m.file) job.who.got(folder + "/" + m.file, m.id); else job.who.failed(); }
            else if (m.file) drop(m.id);
            pump();
        }
        else if (m.ev === "step") watch();
        else if (m.ev === "failed") { if (m.op === "paper") endPaper(); }
        else { if (m.ev === "paper") { busy = false; watch(); } heard(m); }
    }

    Timer { id: slow; interval: 30000; onTriggered: { proc.signal(15); hard.restart(); } }
    Timer { id: hard; interval: 2000; onTriggered: proc.signal(9) }
    Process {
        id: proc
        stdinEnabled: true
        onStarted: root.send({ op: "open" })
        stdout: SplitParser { onRead: line => { const m = P.message(line); if (m && !root.wanted) root.answer(m); } }
        stderr: SplitParser { onRead: line => console.warn("pdf:", line) }
        onExited: code => {
            slow.stop();
            hard.stop();
            if (root.wanted) { root.launch(); return; }
            const opening = !root.live;
            root.endPaper();
            slow.stop();
            root.live = false;
            if (root.refusedOnce) { root.stopped(); return; }
            if (root.now) root.broken = Object.assign({}, root.broken, { [root.now.page]: true });
            if (opening || ++root.falls > 8) { root.refused("fell"); return; }
            console.warn("pdf: the reader stopped with", code, root.now ? "on page " + (root.now.page + 1) : "");
            root.restart();
        }
    }
}
