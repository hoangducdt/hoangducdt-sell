pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/wallpaper.js" as W
import "../lib/period.js" as P
import "../lib/proc.js" as Proc
import "../lib/wallrules.js" as R
import "../lib/automode.js" as A

// Wallpaper library + current selection. State persists in ~/.local/state/hoangducdt/wallpaper.json.
Singleton {
    id: root

    // JSON key so `find` only re-runs when the directory list really changes.
    readonly property string dirsKey: JSON.stringify(Config.get("wallpaper.dirs", []).map(d => d.replace(/^~(?=\/|$)/, Paths.home)))
    readonly property var dirs: JSON.parse(dirsKey)
    property var files: []
    property var folded: ({}) // path → folded base name, for fast search
    property bool hasMpvpaper: false
    property bool mpvProbed: false          // the check below has returned
    property string current: ""
    property var favorites: []
    property var history: []
    property var shown: []
    property bool stateLoaded: false
    readonly property string currentKind: W.kind(current) ?? ""

    signal changed(string path)

    // For external callers (IPC): only accept existing files.
    function trySet(path: string): void {
        if (!path || W.kind(path) === null) return;
        checker.command = ["test", "-f", path];
        checker.target = path;
        checker.running = true;
    }
    // Per-screen overrides ({ screenName: path }); screens without one show `current`.
    property var perScreen: ({})
    // per-screen playback state reported by Background (IPC: wallpaper status)
    property var playback: ({})
    function reportPlayback(screenName: string, st: var): void { const p = Object.assign({}, playback); p[screenName] = st; playback = p; }
    function currentFor(screenName: string): string { return W.currentFor({ current: current, perScreen: perScreen }, screenName, Config.screenKey(screenName), Config.screenIds[screenName] ?? ""); }
    function kindFor(screenName: string): string { return W.kind(currentFor(screenName)) ?? ""; }
    function set(path: string, screens: var): void {
        if (!path || W.kind(path) === null) return;
        const names = Quickshell.screens.map(s => s.name);
        const st = W.applyTo({ current: current, perScreen: perScreen }, path, screens ?? [], names, Config.screenKeys(names), Config.screenIds);
        perScreen = st.perScreen;
        current = st.current;
        history = W.pushHistory(history, path, 50);
        save();
        changed(path);
    }
    function toggleFavorite(path: string): void {
        favorites = favorites.indexOf(path) >= 0 ? favorites.filter(p => p !== path) : favorites.concat([path]);
        save();
    }
    function isFavorite(path: string): bool {
        return favorites.indexOf(path) >= 0;
    }
    function next(): void {
        // 6.99: while a rule holds, rotate inside its playlist
        const rule = rules[ruleIdx];
        const list = rule ? R.pool(rule.walls, files) : files;
        const r = W.nextRotation(list.length ? list : files, shown, Math.random);
        if (!r.pick) return;
        shown = r.shown;
        set(r.pick);
    }
    function refresh(): void {
        // from dirsKey itself: called from onDirsKeyChanged, `dirs` (bound to it) may not be updated yet and
        // the old directories were listed — a custom wallpaper.dirs showed the default folders' files
        const ds = JSON.parse(dirsKey);
        if (ds.length === 0) { files = []; return; }
        const args = ["find", "-L", ...ds, "-maxdepth", "3", "-type", "f", "("];
        const exts = W.IMAGE_EXT.concat(W.VIDEO_EXT);
        exts.forEach((e, i) => {
            if (i > 0) args.push("-o");
            args.push("-iname", "*." + e);
        });
        args.push(")");
        // still listing the old directories (at start: the defaults, before config.json is read) → stop that
        // run and start this one when it exits; its output is dropped (it used to win: the old list stayed)
        if (lister.running) { lister.queued = Proc.run(args); lister.running = false; return; }
        lister.command = Proc.run(args);
        lister.running = true;
    }
    function save(): void {
        if (!stateLoaded) return; // never overwrite favourites/history we haven't read yet
        stateFile.setText(JSON.stringify({ current, perScreen, favorites, history, shown, ruleKey, beforeRule }, null, 1));
    }

    onDirsKeyChanged: refresh()
    Component.onCompleted: refresh()

    Process {
        id: checker
        property string target: ""
        onExited: code => { if (code === 0) root.set(target); }
    }
    Process {
        running: true
        command: Proc.haveArgv(["mpvpaper"])
        stdout: StdioCollector { onStreamFinished: { root.hasMpvpaper = !!Proc.present(text)["mpvpaper"]; root.mpvProbed = true; } }
    }

    Process {
        id: lister

        property var queued: null
        // (running turns false only after exited: restarting from onExited would be ignored)
        onRunningChanged: if (!running && queued) { command = queued; queued = null; running = true; }
        stdout: StdioCollector {
            onStreamFinished: {
                if (lister.queued) return;   // a superseded run
                const list = text.split("\n").filter(l => l.length > 0).sort((a, b) => a.localeCompare(b));
                const f = {};
                for (const p of list) f[p] = W.fold(W.baseName(p));
                root.folded = f;
                root.files = list;
            }
        }
    }

    FileView {
        id: stateFile

        path: Paths.stateDir + "/wallpaper.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            try {
                const d = JSON.parse(text());
                root.current = typeof d.current === "string" ? d.current : "";
                root.perScreen = d.perScreen && typeof d.perScreen === "object" ? d.perScreen : {};
                root.favorites = Array.isArray(d.favorites) ? d.favorites : [];
                root.history = Array.isArray(d.history) ? d.history : [];
                root.shown = Array.isArray(d.shown) ? d.shown : [];
                root.ruleKey = typeof d.ruleKey === "string" ? d.ruleKey : "";
                root.beforeRule = typeof d.beforeRule === "string" ? d.beforeRule : "";
                root.stateLoaded = true;
            } catch (e) {
                // Leave stateLoaded false: don't overwrite a file we couldn't parse.
                console.warn("[sell] wallpaper.json lỗi, không ghi đè:", e);
            }
        }
        onLoadFailed: root.stateLoaded = true
    }

    // ── 6.99: rules (lib/wallrules.js) — the first that holds picks from its playlist; none → back to
    // the wallpaper that was there before. Checked each minute and when the weather / power / screens change.
    readonly property var rules: R.normalize(Config.get("wallpaper.rules", []))
    readonly property bool usesWeather: rules.some(r => !r.off && r.conds.some(c => c.kind === "weather"))
    readonly property string weatherNow: R.weatherKind(Weather.forecast?.icon ?? "")
    readonly property var outputs: Quickshell.screens.map(s => (s.name + " " + (Config.screenIds[s.name] ?? "")).trim())   // name + make model serial
    property int ruleIdx: -1
    property string ruleKey: ""          // JSON of the rule that picked the current wallpaper ("" = none)
    property string beforeRule: ""       // the wallpaper to come back to when no rule holds
    function ruleCtx(): var {
        const c = Config.get("weather.coords", null);
        const now = new Date();
        return {
            now, weather: weatherNow, onBattery: Battery.onBattery, battery: Battery.present ? Battery.level : 1, outputs,
            sun: c && typeof c.lat === "number" && typeof c.lon === "number" ? A.sunTimes(now, c.lat, c.lon) : null
        };
    }
    function checkRules(): void {
        if (!stateLoaded || !files.length) return;
        const i = R.active(rules, ruleCtx());
        ruleIdx = i;
        const key = i >= 0 ? JSON.stringify(rules[i]) : "";
        if (key === ruleKey) return;
        if (i < 0) {
            const back = beforeRule;
            ruleKey = "";
            beforeRule = "";
            save();
            if (back) trySet(back);   // (still there: it may be outside the library — a download, a file picked by hand)
            return;
        }
        if (!ruleKey) beforeRule = current;
        ruleKey = key;
        const r = W.nextRotation(R.pool(rules[i].walls, files), shown, Math.random);
        if (r.pick) { shown = r.shown; set(r.pick); } else save();
    }
    onUsesWeatherChanged: usesWeather ? Weather.acquire() : Weather.release()
    readonly property string ruleInputs: JSON.stringify([rules, weatherNow, Battery.onBattery, Math.floor(Battery.level * 100), outputs, stateLoaded, files.length])
    onRuleInputsChanged: ruleKick.restart()
    Timer { id: ruleKick; interval: 1500; onTriggered: root.checkRules() }
    Timer { running: root.rules.length > 0 && root.stateLoaded; interval: 60000; repeat: true; onTriggered: root.checkRules() }

    // Auto rotation
    Timer {
        running: root.stateLoaded && Config.get("wallpaper.rotate.enabled", false)
        repeat: true
        interval: P.periodMs(Config.get("wallpaper.rotate.minutes", 30), 60000, 30, 1, 10080)
        onTriggered: root.next()
    }
}
