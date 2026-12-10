pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/wallpaper.js" as W

// Video wallpapers at a chosen resolution (scripts/video-scale.sh). wallpaper.video.resolution:
// "auto" (the screen's physical size, default) | 720 | 1080 | 1440 | 2160 | "source". A video is
// converted once to ~/.cache/hoangducdt/wallpaper-scaled/<md5>-<W>x<H>[-fit].mp4 so the GPU no longer
// decodes and downscales 4K every frame; asking for more than the video has plays the original.
//   get(path, sw, sh, screen)   what to play on that screen (sw×sh px): "" while the quick cache
//                       check runs, then the copy, or the original until a conversion is done
//   still(path, sw, sh) the first frame at the screen size ("" until ready): the still frame shown
//                       while mpvpaper starts, so the hand-over doesn't jump
//   probe(path)         { w, h } of the video (null until known)
// Bindings re-evaluate via `revision`.
Singleton {
    id: root

    readonly property var choice: W.resolutionChoice(Config.get("wallpaper.video.resolution", null), Config.get("wallpaper.video.matchScreen", true))
    // by port (saved by monitor key: Config.byPort)
    readonly property var perScreen: Config.byPort(Config.get("wallpaper.video.resolutionPerScreen", ({})))
    // the choice for one screen (its own override, else the global one)
    function choiceFor(screenName: string): var { return W.resolutionFor(screenName, Config.get("wallpaper.video.resolution", null), perScreen, Config.get("wallpaper.video.matchScreen", true)); }
    // the global choice only (Settings' top row: the per-screen rows under it keep their own)
    function setGlobal(value: var): void { Config.set("wallpaper.video.resolution", value === "auto" ? null : value); }
    // set for some screens ([] = all: the global choice, per-screen overrides cleared — the picker)
    function setChoice(screens: var, value: var): void {
        if (!screens || screens.length === 0) {
            Config.set("wallpaper.video.resolution", value === "auto" ? null : value);
            Config.set("wallpaper.video.resolutionPerScreen", {});
            return;
        }
        // saved by monitor key; an old port entry of the same screen goes
        const p = Object.assign({}, Config.get("wallpaper.video.resolutionPerScreen", ({})));
        for (const n of screens) { delete p[n]; p[Config.screenKey(n)] = value; }
        Config.set("wallpaper.video.resolutionPerScreen", p);
    }
    // wallpaper.fit / wallpaper.fitPerScreen (by monitor key): cover | contain | blur (lib/wallpaper.js)
    readonly property var fitPerScreen: Config.byPort(Config.get("wallpaper.fitPerScreen", ({})))
    function fitFor(screenName: string): string { return W.fitFor(screenName, Config.get("wallpaper.fit", "cover"), fitPerScreen); }
    function setFit(screens: var, value: string): void {
        if (!screens || screens.length === 0) { Config.set("wallpaper.fit", value); Config.set("wallpaper.fitPerScreen", {}); return; }
        const p = Object.assign({}, Config.get("wallpaper.fitPerScreen", ({})));
        for (const n of screens) { delete p[n]; p[Config.screenKey(n)] = value; }
        Config.set("wallpaper.fitPerScreen", p);
    }
    readonly property string dir: Paths.cacheDir + "/wallpaper-scaled"
    readonly property string script: Qt.resolvedUrl("../scripts/video-scale.sh").toString().replace(/^file:\/\//, "")
    readonly property var done: ({})       // job key → true (ok) | false (failed)
    readonly property var info: ({})       // path → { w, h }
    readonly property var queue: []        // [{ key, kind, path, w, h, out }]
    property int revision: 0
    property string working: ""            // the video being converted (settings page)

    function fileFor(path: string, w: int, h: int, fit: string): string {
        return dir + "/" + Qt.md5(path) + "-" + w + "x" + h + (fit && fit !== "cover" ? "-" + fit : "") + ".mp4";
    }
    function _want(kind: string, path: string, w: int, h: int, out: string, fit: string): bool {
        const key = kind + ":" + out;
        if (done[key] !== undefined) return done[key];
        if (!queue.some(j => j.key === key)) {
            queue.push({ key, kind, path, w, h, out, fit: fit || "cover" });
            Qt.callLater(pump);
        }
        return false;
    }
    // done[] of a job, queueing it when unknown (undefined until it has run)
    function _state(kind: string, path: string, w: int, h: int, out: string, fit: string): var {
        _want(kind, path, w, h, out, fit);
        return done[kind + ":" + out];
    }
    function get(path: string, sw: int, sh: int, screenName: string): string {
        if (revision < 0 || !path) return path;
        const t = W.scaleTarget(screenName ? choiceFor(screenName) : choice, sw, sh);
        if (!t) return path;
        const fit = fitFor(screenName);
        const out = fileFor(path, t.w, t.h, fit);
        const scaled = done["scale:" + out];
        const cached = scaled === undefined ? _state("check", path, t.w, t.h, out, fit) : undefined;
        if (cached === false && scaled === undefined) _want("scale", path, t.w, t.h, out, fit);   // convert; the original meanwhile
        return W.scaledPick(path, out, cached, scaled);
    }
    function still(path: string, sw: int, sh: int, screenName: string): string {
        if (revision < 0 || !path || !(sw > 0 && sh > 0)) return "";
        const fit = fitFor(screenName ?? "");
        const out = fileFor(path, sw, sh, fit) + ".jpg";
        return _want("still", path, sw, sh, out, fit) ? "file://" + out : "";
    }
    function probe(path: string): var {
        if (revision < 0 || !path) return null;
        if (info[path]) return info[path];
        _want("probe", path, 0, 0, path);
        return null;
    }
    function pump(): void {
        if (worker.running || queue.length === 0) return;
        // prune first, then first frames and probes (quick), then long conversions
        const pi = queue.findIndex(j => j.kind === "prune");
        const i = pi >= 0 ? pi : Math.max(0, queue.findIndex(j => j.kind !== "scale"));
        const j = queue[i];
        worker.job = j;
        if (j.kind === "scale") root.working = j.path;
        worker.command = j.kind === "prune" ? ["bash", script, "--prune", dir, "30", "2048"]   // ≤ 2 GB (R5#3)
            : j.kind === "probe" ? ["bash", script, "--probe", j.path]
            : j.kind === "check" ? ["bash", script, "--check", j.path, j.out, String(j.w), String(j.h), j.fit]
            : j.kind === "still" ? ["bash", script, "--still", j.path, j.out, String(j.w), String(j.h), j.fit]
            : ["bash", script, j.path, j.out, String(j.w), String(j.h), j.fit];
        worker.running = true;
    }

    // copies not played for 30 days are dropped (a cache hit refreshes their date) — queued
    // first, so it never deletes a copy a job has just found
    Component.onCompleted: { queue.unshift({ key: "prune", kind: "prune", path: "", w: 0, h: 0, out: "" }); Qt.callLater(pump); }
    // a reload of the shell ends the job running (the shell stops it): not a failure to report
    property bool gone: false
    Component.onDestruction: gone = true
    // a failed job is retried when the wallpaper changes (e.g. NVENC was busy)
    Connections {
        target: Wallpaper
        function onCurrentChanged() {
            let any = false;
            for (const k in root.done) if (root.done[k] === false) { delete root.done[k]; any = true; }
            if (any) root.revision++;
        }
    }

    Process {
        id: worker
        property var job: null
        stdout: StdioCollector { id: out }
        stderr: StdioCollector { id: err }
        onExited: code => {
            if (root.gone) return;
            const j = job;
            const i = root.queue.indexOf(j);
            if (i >= 0) root.queue.splice(i, 1);
            if (j.kind === "probe") {
                const m = /^(\d+)x(\d+)/.exec(out.text.trim());
                if (code === 0 && m) root.info[j.path] = { w: parseInt(m[1], 10), h: parseInt(m[2], 10) };
            }
            if (j.kind !== "prune") root.done[j.key] = code === 0;
            if (code !== 0 && j.kind !== "check") console.warn("video-scale", j.kind, "failed:", j.path, err.text.trim());
            root.revision++;
            if (j.kind === "scale") root.working = "";
            root.pump();
        }
    }
}
