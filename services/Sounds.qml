pragma Singleton
import QtQuick
import QtMultimedia
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/sounds.js" as L

Singleton {
    id: root

    readonly property bool enabled: Config.get("sounds.enabled", true)
    readonly property real volume: Math.max(0, Math.min(1, Config.get("sounds.volume", 0.5)))
    readonly property string pack: L.packOf(Config.get("sounds.pack", "soft"))
    readonly property string customKey: JSON.stringify(Config.get("sounds.custom", ({})) ?? {})
    readonly property var custom: JSON.parse(customKey)
    property var effects: ({})
    property real lastAt: 0
    property real lastNotifAt: 0
    property string converting: ""
    property string lastError: ""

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
        const now = Date.now();
        if (now - lastAt < 120) return;
        if (name === "notification" && now - lastNotifAt < 1000) return;
        lastAt = now;
        if (name === "notification") lastNotifAt = now;
        const fx = effect(file);
        fx.volume = volume;
        fx.play();
    }

    function ring(name: string): void {
        const file = L.sourceOf(name, pack, custom, Quickshell.shellDir, Paths.stateDir);
        if (!file) return;
        const fx = effect(file);
        fx.volume = Math.max(volume, 0.6);
        fx.play();
    }

    function preview(name: string, inPack: string): void {
        const file = L.sourceOf(name, inPack || pack, inPack ? {} : custom, Quickshell.shellDir, Paths.stateDir);
        if (!file) return;
        const fx = effect(file);
        fx.volume = Math.max(volume, 0.3);
        fx.play();
    }

    function setCustom(name: string, src: string): void {
        if (!L.eventOf(name) || !src) return;
        jobs = jobs.concat([{ name: name, src: src, force: true }]);
        next();
    }
    function clearCustom(name: string): void { Config.set("sounds.custom." + name, ""); }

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
                root.drop();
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
