import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import "../../../lib/playengine.js" as E
import "../../../lib/proc.js" as Proc

Item {
    id: root

    property var s: E.empty()
    property bool ready: false
    property bool up: false
    property bool gone: false
    property string pictures: ""
    property string videos: ""
    property bool hdr: true
    property real mark: 0
    property real markAt: 0
    property real position: 0
    readonly property int pid: mpv.processId ?? 0
    readonly property string sock: Paths.runtimeDir + "/sell-play-" + Quickshell.processId + ".sock"
    property string queue: ""
    property var facts: ({})
    signal asked(string verb, string arg)
    signal opened
    signal finished(string reason, string error)
    signal died(string why)

    function run(args: var): void { const line = E.command(args); if (link.connected) { link.write(line); link.flush(); } else queue += line; }
    function put(name: string, value: var): void { run(["set_property", name, value]); }
    function osd(text: string): void { run(["show-text", text, 2200]); }
    function load(paths: var, first: int): void {
        paths.forEach((p, i) => run(["loadfile", p, i === 0 ? "replace" : "append"]));
        if (first > 0) put("playlist-pos", first);
        put("pause", false);
    }
    function around(before: var, after: var): void {
        before.forEach((p, i) => run(["loadfile", p, "insert-at", i]));
        after.forEach(p => run(["loadfile", p, "append"]));
    }
    function now(): real { return s.playing ? Math.min(s.length || Infinity, mark + (Date.now() - markAt) * s.rate) : mark; }
    function place(ms: real): void { mark = ms; markAt = Date.now(); position = ms; }
    function shuffle(on: bool): void { if (!on) run(["playlist-unshuffle"]); else if (link.connected) { link.write(E.shuffled()); link.flush(); } }
    function learn(): void { if (link.connected) { link.write(E.learn()); link.flush(); } }
    function sync(): void { if (link.connected) { link.write(E.command(["get_property", "time-pos"], 1)); link.flush(); } }
    function seek(ms: real): void { run(["seek", ms / 1000, "absolute+exact"]); place(ms); }

    function halt(broken: bool): void {
        place(now());
        s = Object.assign({}, s, { playing: false, video: s.video && !broken });
        gone = true;
        link.connected = false;
    }
    function revive(): void {
        if (!gone) return;
        queue = "";
        s = E.empty();
        facts = ({});
        place(0);
        ready = false;
        up = false;
        gone = false;
        mpv.running = true;
    }

    function made(): var {
        const c = Theme.colors, hex = x => String(x).slice(-6);
        const col = x => "#" + hex(x);
        return E.files({ tr: t => I18n.tr(t), font: Theme.fontFamily, langs: ({ vi: ["vi", "vie", "en", "eng"], en: ["en", "eng"], zh: ["zh", "chi", "zho", "en", "eng"] })[I18n.lang] || ["en"], pictures: pictures, ytdl: true, hdr: hdr,
            colors: { surface: col(c.m3surface), text: col(c.m3onSurface), primary: col(c.m3primary), onPrimary: col(c.m3onPrimary), outline: col(c.m3outline), faint: col(c.m3outline) } });
    }
    Process {
        running: true
        command: Proc.run(["sh", "-c", 'for k in PICTURES VIDEOS; do d=$(xdg-user-dir $k 2>/dev/null); [ -d "$d" ] || d=$HOME; printf "%s\\n" "$d"; done; "$1"; [ $? != 1 ] || echo none', "sh", Quickshell.shellDir + "/scripts/wayland-hdr.py"])
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.split("\n");
                root.pictures = l[0] || Paths.home;
                root.videos = l[1] || Paths.home;
                root.hdr = l[2] !== "none";
                mpv.command = Proc.guarded(E.startArgv(Paths.cacheDir + "/player", root.sock, root.made(), "dev.hoangducdt.sell.play", Quickshell.shellDir + "/scripts/player-volume.lua"));
                mpv.running = true;
            }
        }
    }
    Process {
        id: mpv
        stderr: StdioCollector { id: err }
        onStarted: wait.running = true
        onExited: code => { root.halt(code !== 0); root.died(code === 0 ? "" : err.text.trim().split("\n").pop() || "mpv: " + code); }
    }
    Process {
        id: wait
        command: ["sh", "-c", 'for _ in $(seq 250); do [ -S "$1" ] && exit 0; sleep 0.04; done; exit 1', "sh", root.sock]
        onExited: root.up = true
    }
    Timer { interval: 40; repeat: true; triggeredOnStart: true; running: root.up && !root.gone && !root.ready; onTriggered: { link.connected = false; link.connected = true; } }
    Socket {
        id: link
        path: root.sock
        parser: SplitParser { onRead: line => root.hear(line) }
        onConnectionStateChanged: {
            if (!connected) return;
            write(E.hello() + root.queue);
            flush();
            root.queue = "";
            root.ready = true;
        }
    }
    function hear(line: string): void {
        const m = E.heard(line);
        if (!m) return;
        if (m.kind === "change") {
            const was = s, at = now();
            s = E.reduce(s, m.name, m.data);
            if (was.playing !== s.playing || was.rate !== s.rate) { place(at); sync(); }
        }
        else if (m.kind === "reply" && m.id === E.PLACE) { if (m.data > 0) run(["playlist-move", m.data, 0]); }
        else if (m.kind === "reply" && E.factOf(m.id)) facts = Object.assign({}, facts, { [E.factOf(m.id)]: m.ok ? m.data : null });
        else if (m.kind === "reply" && m.ok && typeof m.data === "number") place(m.data * 1000);
        else if (m.kind === "ask") asked(m.verb, m.arg);
        else if (m.kind === "end") finished(m.reason, m.error);
        else if (m.kind === "event") {
            if (m.name === "file-loaded") { place(0); opened(); }
            else if (m.name === "playback-restart") sync();
        }
    }
    Timer { interval: 5000; repeat: true; running: root.s.playing; onTriggered: root.sync() }
    Timer { interval: 250; repeat: true; running: root.s.playing; onTriggered: root.position = root.now() }
}
