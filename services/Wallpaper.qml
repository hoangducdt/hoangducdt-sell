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

Singleton {
    id: root

    readonly property string dirsKey: JSON.stringify(Config.get("wallpaper.dirs", []).map(d => d.replace(/^~(?=\/|$)/, Paths.home)))
    readonly property var dirs: JSON.parse(dirsKey)
    property var files: []
    property var folded: ({})
    property bool hasMpvpaper: false
    property bool mpvProbed: false
    property string current: ""
    property var favorites: []
    property var history: []
    property var shown: []
    property bool stateLoaded: false
    readonly property string currentKind: W.kind(current) ?? ""

    signal changed(string path)

    function trySet(path: string): void {
        if (!path || W.kind(path) === null) return;
        checker.command = ["test", "-f", path];
        checker.target = path;
        checker.running = true;
    }
    property var perScreen: ({})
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
        const rule = rules[ruleIdx];
        const list = rule ? R.pool(rule.walls, files) : files;
        const r = W.nextRotation(list.length ? list : files, shown, Math.random);
        if (!r.pick) return;
        shown = r.shown;
        set(r.pick);
    }
    function refresh(): void {
        const ds = JSON.parse(dirsKey);
        if (ds.length === 0) { files = []; return; }
        const args = ["find", "-L", ...ds, "-maxdepth", "3", "-type", "f", "("];
        const exts = W.IMAGE_EXT.concat(W.VIDEO_EXT);
        exts.forEach((e, i) => {
            if (i > 0) args.push("-o");
            args.push("-iname", "*." + e);
        });
        args.push(")");
        if (lister.running) { lister.queued = Proc.run(args); lister.running = false; return; }
        lister.command = Proc.run(args);
        lister.running = true;
    }
    function save(): void {
        if (!stateLoaded) return;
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
        onRunningChanged: if (!running && queued) { command = queued; queued = null; running = true; }
        stdout: StdioCollector {
            onStreamFinished: {
                if (lister.queued) return;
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
                console.warn("[sell] wallpaper.json lỗi, không ghi đè:", e);
            }
        }
        onLoadFailed: root.stateLoaded = true
    }

    readonly property var rules: R.normalize(Config.get("wallpaper.rules", []))
    readonly property bool usesWeather: rules.some(r => !r.off && r.conds.some(c => c.kind === "weather"))
    readonly property string weatherNow: R.weatherKind(Weather.forecast?.icon ?? "")
    readonly property var outputs: Quickshell.screens.map(s => (s.name + " " + (Config.screenIds[s.name] ?? "")).trim())
    property int ruleIdx: -1
    property string ruleKey: ""
    property string beforeRule: ""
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
            if (back) trySet(back);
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

    Timer {
        running: root.stateLoaded && Config.get("wallpaper.rotate.enabled", false)
        repeat: true
        interval: P.periodMs(Config.get("wallpaper.rotate.minutes", 30), 60000, 30, 1, 10080)
        onTriggered: root.next()
    }
}
