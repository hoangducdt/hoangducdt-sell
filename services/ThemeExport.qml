pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/export.js" as Export
import "../lib/palette.js" as P

// Keeps colours in sync outside the shell:
//  - wallpaper changes (colorSource = wallpaper) → scripts/gen-colors.sh → colors.json → Theme
//  - Theme.colors changes → kitty + niri + GTK + Qt colour files (only rewritten when content changes),
//    and kitty.conf / gtk.css / starship.toml made to use them (AppWire, through app-cfg-write.sh);
//    with the kitty colours, fastfetch's animated logos (scripts/gen-fetch-logos.py)
Singleton {
    id: root

    readonly property bool fromWallpaper: Config.get("appearance.colorSource", "wallpaper") === "wallpaper"
    readonly property string scheme: Config.get("appearance.scheme", "scheme-tonal-spot")
    readonly property int sourceIndex: P.sourceIndex(Config.get("appearance.sourceIndex", 0))
    readonly property string kittyFile: Paths.configHome + "/kitty/sell-theme.conf"
    readonly property string niriFile: Paths.configHome + "/niri/sell-colors.kdl"
    property string lastKitty: ""
    property string lastNiri: ""
    property string lastGtk: ""
    property string lastQt: ""

    function regenerate(): void {
        if (!fromWallpaper || !Wallpaper.current) return;
        gen.wanted = [Quickshell.shellDir + "/scripts/gen-colors.sh", Wallpaper.current, scheme, Paths.colorsFile, String(sourceIndex)];
        if (gen.running) gen.running = false; // restarted from onExited
        else gen.startWanted();
    }

    // Started by shell.qml so the singleton is instantiated.
    function init(): void {}

    Connections {
        target: Wallpaper
        function onChanged(path) { root.regenerate(); }
        function onStateLoadedChanged() {
            // First run or colours made from another wallpaper → regenerate.
            if (Wallpaper.stateLoaded && ((Theme.scheme?.source ?? "") !== Wallpaper.current || (Theme.scheme?.index ?? 0) !== root.sourceIndex))
                root.regenerate();
        }
    }
    onSchemeChanged: regenerate()
    onSourceIndexChanged: regenerate()
    // an export turned on / off takes effect now, not at the next colour change
    readonly property string exportSet: JSON.stringify(Config.get("appearance.export", ({})))
    onExportSetChanged: exportTimer.restart()
    onFromWallpaperChanged: regenerate()

    Process {
        id: gen

        property var wanted: null
        function startWanted(): void {
            if (!wanted) return;
            command = wanted;
            wanted = null;
            running = true;
        }
        onExited: startWanted()

        stderr: StdioCollector {
            onStreamFinished: if (text.trim()) console.warn("[sell] gen-colors:", text.trim())
        }
    }

    // Debounced export on palette change
    Connections {
        target: Theme
        function onColorsChanged() { exportTimer.restart(); }
    }
    Timer {
        id: exportTimer

        interval: 300
        running: true
        // (each file is compared with what is already on disk: a restart with the same colours writes
        // nothing — no kitty reload, no niri config reload)
        onTriggered: {
            // the apps' own configs pick the colours up (only what's missing is added)
            if (Config.get("appearance.export.kitty", true)) kittyWire.apply();
            if (Config.get("appearance.export.gtk", true)) { gtk3Wire.apply(); gtk4Wire.apply(); }
            // 6.15.1: VS Code, Firefox / Zen (off by default; also run when off: to take the colours out)
            BrowserColors.apply();
            // starship: a coloured copy of the user's starship.toml in the cache (the user's file is never
            // rewritten); config.fish is told once to use it when it exists
            if (Config.get("appearance.export.starship", true)) { fishWire.apply(); starshipSrc.reload(); }
            else { root.lastStarship = ""; starshipOff.running = true; }      // (also a copy left from before)
            if (Config.get("appearance.export.kitty", true)) {
                const k = Export.kitty(Theme.colors, Theme.mode);
                if (k !== root.lastKitty && k !== kittyOut.text()) {
                    root.lastKitty = k;
                    kittyOut.setText(k);
                    kittyReload.running = true;
                }
                fetchLogos.make();
            } else if (root.neutralise(kittyOut, "kitty")) {
                root.lastKitty = "";
                kittyReload.running = true;
            }
            if (Config.get("appearance.export.gtk", true)) {
                const g = Export.gtk(Theme.colors);
                if (g !== root.lastGtk && (g !== gtk3Out.text() || g !== gtk4Out.text())) {
                    root.lastGtk = g;
                    gtk3Out.setText(g);
                    gtk4Out.setText(g);
                }
            } else if (root.neutralise(gtk3Out, "gtk") | root.neutralise(gtk4Out, "gtk")) root.lastGtk = "";
            if (Config.get("appearance.export.qt", true)) {
                const q = Export.qtct(Theme.colors);
                if (q !== root.lastQt && (q !== qt5Out.text() || q !== qt6Out.text())) {
                    root.lastQt = q;
                    qt5Out.setText(q);
                    qt6Out.setText(q);
                }
            } else if (root.neutralise(qt5Out, "qt") | root.neutralise(qt6Out, "qt")) root.lastQt = "";
            if (Config.get("appearance.export.niri", true)) {
                const n = Export.niri(Theme.colors);
                if (n !== root.lastNiri && n !== niriOut.text()) {
                    root.lastNiri = n;
                    niriOut.setText(n);
                }
            } else if (root.neutralise(niriOut, "niri")) root.lastNiri = "";
            // colour templates of your own (5.83): ~/.config/hoangducdt/templates → their outputs
            // (off: their outputs taken away, like the exports above — audit 7 R4#F2)
            if (Config.get("appearance.export.templates", true)) Templates.run();
            else Templates.prune();
        }
    }

    // export off: our file → a neutral one (lib/export.js), the user's include lines left as they are
    function neutralise(view: var, kind: string): bool {
        const w = Export.offWrite(view.text(), kind);
        if (w === null) return false;
        view.setText(w);
        return true;
    }

    AppWire { id: kittyWire; kind: "kitty"; file: Paths.configHome + "/kitty/kitty.conf"; needFile: true; edit: t => Export.kittyInclude(t); onWritten: kittyReload.running = true }
    AppWire { id: gtk3Wire; kind: "gtk3"; file: Paths.configHome + "/gtk-3.0/gtk.css"; edit: t => Export.gtkImport(t) }
    AppWire { id: gtk4Wire; kind: "gtk4"; file: Paths.configHome + "/gtk-4.0/gtk.css"; edit: t => Export.gtkImport(t) }
    readonly property string starshipCopy: Paths.cacheDir + "/starship.toml"
    property string lastStarship: ""
    AppWire { id: fishWire; kind: "fish"; file: Paths.configHome + "/fish/config.fish"; needFile: true
              edit: t => Export.fishStarship(t, root.starshipCopy.replace(Paths.home + "/", "~/")) }
    // the user's starship.toml (followed when edited) → the copy with palette 'sell'
    FileView {
        id: starshipSrc
        // the user's own file: $STARSHIP_CONFIG when it names one (not our copy), else the default place
        path: { const e = Quickshell.env("STARSHIP_CONFIG") || ""; return e && e !== root.starshipCopy ? e : Paths.configHome + "/starship.toml"; }
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: {
            if (!Config.get("appearance.export.starship", true)) return;
            const t = Export.starshipApply(text(), Theme.colors);
            if (t !== root.lastStarship) { root.lastStarship = t; starshipOut.setText(t); }
        }
    }
    FileView { id: starshipOut; path: root.starshipCopy; printErrors: false; atomicWrites: true }
    Process { id: starshipOff; command: ["rm", "-f", root.starshipCopy] }

    FileView { id: kittyOut; path: root.kittyFile; printErrors: false; blockLoading: true; atomicWrites: true }
    FileView { id: niriOut; path: root.niriFile; printErrors: false; blockLoading: true; atomicWrites: true }   // niri never reads half a file
    // Only our own files; import them yourself (gtk.css: @import 'sell.css'; qt6ct: palette "sell").
    FileView { id: gtk3Out; path: Paths.configHome + "/gtk-3.0/sell.css"; printErrors: false; blockLoading: true }
    FileView { id: gtk4Out; path: Paths.configHome + "/gtk-4.0/sell.css"; printErrors: false; blockLoading: true }
    FileView { id: qt5Out; path: Paths.configHome + "/qt5ct/colors/sell.conf"; printErrors: false; blockLoading: true }
    FileView { id: qt6Out; path: Paths.configHome + "/qt6ct/colors/sell.conf"; printErrors: false; blockLoading: true }

    // fastfetch's animated logos in the theme's colours (~/.cache/hoangducdt/fetch-logos/*.gif, picked by
    // the fish fastfetch function): drawn again only when the colours change (the script checks), at
    // the lowest priority; a change while drawing → once more after
    Process {
        id: fetchLogos

        property var wanted: null
        function make(): void {
            const c = Theme.colors;
            wanted = ["nice", "-n", "19", "python3", "-I", Quickshell.shellDir + "/scripts/gen-fetch-logos.py",
                      Paths.cacheDir + "/fetch-logos", c.m3primary, c.m3secondary, c.m3tertiary, c.m3surface];
            if (!running) startWanted();
        }
        function startWanted(): void {
            if (!wanted) return;
            command = wanted;
            wanted = null;
            code = -1; errText = null;
            running = true;
        }
        // stderr is said only when the script failed (ImageMagick's own chatter on a good run is not
        // a warning — audit 6 R1#L2); exit and end of stream come in either order
        property int code: -1
        property var errText: null
        function report(): void {
            if (code < 0 || errText === null) return;
            if (code !== 0 && errText.trim()) console.warn("[sell] fetch logos (exit " + code + "):", errText.trim());
            code = -1; errText = null;
        }
        onExited: c => { code = c; report(); startWanted(); }
        stderr: StdioCollector {
            onStreamFinished: { fetchLogos.errText = text; fetchLogos.report(); }
        }
    }

    // Reload kitty only if its config actually includes our theme file.
    Process {
        id: kittyReload

        command: ["sh", "-c", 'grep -qsE "^[[:space:]]*include[[:space:]]+.*sell-theme\\.conf" "$1" && pkill -USR1 -x kitty; true', "sh", Paths.configHome + "/kitty/kitty.conf"]
    }
}
