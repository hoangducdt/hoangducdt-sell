pragma Singleton
import QtQuick
import QtMultimedia
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/sounds.js" as L

// UI sound effects: a pack (assets/sounds/<pack>, made by scripts/gen-sounds.py) and, per event, the
// user's own file (Settings → Âm thanh). Events and packs: lib/sounds.js.
// Sounds.play("click" | "toggle" | "switch" | "connect" | "disconnect" | "powerOn" | "powerOff" | "notification" | "swoosh" | "tick")
Singleton {
    id: root

    readonly property bool enabled: Config.get("sounds.enabled", true)
    readonly property real volume: Math.max(0, Math.min(1, Config.get("sounds.volume", 0.5)))
    readonly property string pack: L.packOf(Config.get("sounds.pack", "soft"))
    // (keyed by content: any Config.set gave a new object and dropped every loaded sound — audit 7)
    readonly property string customKey: JSON.stringify(Config.get("sounds.custom", ({})) ?? {})
    readonly property var custom: JSON.parse(customKey)
    property var effects: ({})          // file → SoundEffect
    property real lastAt: 0
    property real lastNotifAt: 0
    property string converting: ""      // the event whose file is being converted
    property string lastError: ""

    // the pack or a file changed: effects made again on their next play
    onPackChanged: drop()
    onCustomKeyChanged: drop()
    function drop(): void {
        for (const k in effects) effects[k].destroy();
        effects = {};
    }

    function effect(file: string): var {
        let fx = effects[file];
        if (!fx) {
            fx = sfx.createObject(root, { source: "file://" + file });
            effects[file] = fx;
        }
        return fx;
    }

    function play(name: string): void {
        const file = L.sourceOf(name, pack, custom, Quickshell.shellDir, Paths.stateDir);
        if (!enabled || !file) return;
        // Avoid stacked sounds (e.g. a switch click + its power sound) and notification floods.
        const now = Date.now();
        if (now - lastAt < 120) return;
        if (name === "notification" && now - lastNotifAt < 1000) return;
        lastAt = now;
        if (name === "notification") lastNotifAt = now;
        const fx = effect(file);
        fx.volume = volume;
        fx.play();
    }

    // An alarm (6.14.1): rings even with UI sounds off, never quieter than 60 %
    function ring(name: string): void {
        const file = L.sourceOf(name, pack, custom, Quickshell.shellDir, Paths.stateDir);
        if (!file) return;
        const fx = effect(file);
        fx.volume = Math.max(volume, 0.6);
        fx.play();
    }

    // Settings: hear an event (in a pack other than the current one too), even with sounds off
    function preview(name: string, inPack: string): void {
        const file = L.sourceOf(name, inPack || pack, inPack ? {} : custom, Quickshell.shellDir, Paths.stateDir);
        if (!file) return;
        const fx = effect(file);
        fx.volume = Math.max(volume, 0.3);
        fx.play();
    }

    // the user's file for an event: converted to WAV first (any format ffmpeg reads); set when that worked
    function setCustom(name: string, src: string): void {
        if (!L.eventOf(name) || !src) return;
        jobs = jobs.concat([{ name: name, src: src, force: true }]);
        next();
    }
    function clearCustom(name: string): void { Config.set("sounds.custom." + name, ""); }

    // after a start: a chosen file whose WAV copy is gone (state cleared) is converted again
    Timer {
        interval: 4000
        running: true
        onTriggered: {
            const c = root.custom || {};
            for (const k in c) if (c[k] && L.eventOf(k)) root.jobs = root.jobs.concat([{ name: k, src: c[k], force: false }]);
            root.next();
        }
    }

    property var jobs: []
    property var job: null
    function next(): void {
        if (conv.running || jobs.length === 0) return;
        job = jobs[0];
        jobs = jobs.slice(1);
        converting = job.name;
        const out = L.customWav(Paths.stateDir, job.name);
        conv.command = ["sh", "-c", 'out="$1"; force="$2"; shift 2; mkdir -p "${out%/*}" || exit 1; [ "$force" = 0 ] && [ -s "$out" ] && exit 0; exec "$@"',
                        "sh", out, job.force ? "1" : "0"].concat(L.convertCmd(job.src, out));
        conv.running = true;
    }
    Process {
        id: conv
        stderr: StdioCollector { id: convErr }
        onExited: code => {
            const j = root.job;
            root.converting = "";
            if (j && code === 0) {
                root.lastError = "";
                if (j.force) Config.set("sounds.custom." + j.name, j.src);
                root.drop();     // the same WAV path, new content
                if (j.force) root.preview(j.name, "");
            } else if (j) {
                root.lastError = j.src;
                console.warn("[sell] sounds: không đọc được tệp âm thanh", j.src, convErr.text.trim());
            }
            root.job = null;
            root.next();
        }
    }

    Component {
        id: sfx
        SoundEffect {}
    }
}
