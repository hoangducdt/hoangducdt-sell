pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/syslook.js" as L
import "../lib/merge.js" as Merge
import "../lib/proc.js" as Proc

// System appearance outside the shell: GTK theme, colour scheme, icon/cursor themes, fonts
// (org.gnome.desktop.interface via gsettings; cursor also mirrored to niri via NiriConf).
Singleton {
    id: root

    property var themes: ({ gtk: [], icon: [], cursor: [] })
    property var cur: ({})            // key → current value
    readonly property var keys: ["gtk-theme", "icon-theme", "cursor-theme", "cursor-size", "font-name", "monospace-font-name", "color-scheme"]

    function refresh(): void { listProc.running = true; readNow(); if (!samplesProc.running && !Object.keys(samples).length) samplesProc.running = true; if (!cursorProc.running && !Object.keys(cursorSamples).length) cursorProc.running = true; }

    // Icon themes: primary + optional secondary for icons the primary lacks (lib/syslook.js).
    // Kept in the shell config; apps get the primary, or a wrapper theme inheriting both.
    // bitmap-only font families (fontconfig): left out of the font pickers (lib/syslook.js usableFonts)
    property var bitmapFonts: []
    Process {
        running: true
        command: Proc.run(["fc-list", ":scalable=false", "family"])
        stdout: StdioCollector { onStreamFinished: root.bitmapFonts = L.familyLines(text) }
    }
    property var samples: ({})        // theme → { icon name: file } (Settings previews)
    readonly property string iconPrimary: Config.get("look.iconPrimary", "") || (cur["icon-theme"] === L.ICON_WRAPPER ? "" : (cur["icon-theme"] ?? ""))
    readonly property string iconSecondary: Config.get("look.iconSecondary", "")
    // (the theme qs started with: scripts/run.sh) → services/Icons.qml
    readonly property string iconStarted: Quickshell.env("QS_ICON_THEME") ?? ""
    property bool iconsPicked: false
    // key → when the shell last set it (ms): a gsettings read started before that does not take it back
    property var setAt: ({})
    // a gsettings read, timed from when it is asked: the process starts some 100+ ms later, after a set
    // made meanwhile — timed from its start, the read looked newer than that set and took it back
    function readNow(): void {
        if (!getProc.running) getProc.askedAt = Date.now();
        getProc.running = true;
    }
    function markSet(key: string, value: string): void {
        const c = Object.assign({}, cur); c[key] = value; cur = c;
        const t = Object.assign({}, setAt); t[key] = Date.now(); setAt = t;
    }
    readonly property var liveIcons: L.liveIcons(iconStarted, cur["icon-theme"], Config.get("look.iconPrimary", ""), iconSecondary, iconsPicked)
    // a reload of the shell keeps the environment, not cur: read the system's theme once more
    readonly property bool iconsDiffer: Config.loadedOk && iconPrimary !== "" && L.iconTheme(iconPrimary, iconSecondary) !== iconStarted
    onIconsDifferChanged: checkStartedIcons()
    function checkStartedIcons(): void { if (iconsDiffer && cur["icon-theme"] === undefined) readNow(); }
    function setIcons(primary: string, secondary: string): void {
        iconsPicked = true;
        Config.set("look.iconPrimary", primary);
        Config.set("look.iconSecondary", secondary);
        const name = L.iconTheme(primary, secondary);
        if (name === L.ICON_WRAPPER) {
            // write the wrapper theme first, then point gsettings at it
            const dir = Quickshell.env("HOME") + "/.local/share/icons/" + L.ICON_WRAPPER;
            // (via the main theme for a moment: setting the same name again would not tell running
            // apps that the wrapper's fallback changed)
            wrapProc.command = ["sh", "-c", 'mkdir -p "$1" && printf "%s" "$2" > "$1/index.theme" && gsettings set org.gnome.desktop.interface icon-theme "$4" && sleep 0.3 && gsettings set org.gnome.desktop.interface icon-theme "$3"',
                "sh", dir, L.iconIndex(primary, secondary), name, primary];
            wrapProc.running = true;
            markSet("icon-theme", name);
        } else set("icon-theme", name);
    }
    Process { id: wrapProc }
    // Default icons (lib/syslook.js defaultIcons): once per start, while the user never picked icons in
    // the shell; setIcons writes the choice, so after that this never runs again. Apps that are open
    // follow gsettings at once, the shell's own icons through services/Icons.qml.
    readonly property bool wantDefaultIcons: Config.loadedOk && Merge.getPath(Config.user, "look.iconPrimary", undefined) === undefined
    property bool defaultsChecked: false
    function checkDefaultIcons(): void {
        if (wantDefaultIcons && !defaultsChecked) { defaultsChecked = true; defaultsProc.running = true; }
    }
    onWantDefaultIconsChanged: checkDefaultIcons()
    Component.onCompleted: { checkDefaultIcons(); checkStartedIcons(); }
    Process {
        id: defaultsProc
        command: ["sh", "-c", 'printf "now\\t%s\\n" "$(gsettings get org.gnome.desktop.interface icon-theme 2>/dev/null)"; "$1"', "sh", Quickshell.shellDir + "/scripts/sys-look.sh"]
        stdout: StdioCollector {
            onStreamFinished: {
                const line = text.split("\n").find(l => l.startsWith("now\t")) ?? "now\t";
                const d = L.defaultIcons(Merge.getPath(Config.user, "look.iconPrimary", undefined), L.unquote(line.slice(4)), L.parseLook(text).icon);
                if (d) root.setIcons(d.primary, d.secondary);
            }
        }
    }
    // cursor themes: their real cursors as pictures (scripts/cursor-samples.py, cached)
    property var cursorSamples: ({})   // theme → { pointer, hand, text, busy: png }
    Process {
        id: cursorProc
        command: Proc.run(["python3", "-I", Quickshell.shellDir + "/scripts/cursor-samples.py", Paths.cacheDir + "/cursors"])
        stdout: StdioCollector { onStreamFinished: root.cursorSamples = L.parseSamples(text) }
    }
    Process {
        id: samplesProc
        command: [Quickshell.shellDir + "/scripts/icon-samples.sh"]
        stdout: StdioCollector { onStreamFinished: root.samples = L.parseSamples(text) }
    }
    function set(key: string, value: var): void {
        const v = key === "cursor-size" ? String(Math.round(value)) : String(value);
        Quickshell.execDetached(["gsettings", "set", "org.gnome.desktop.interface", key, v]);
        markSet(key, v);
        if (key === "cursor-theme") NiriConf.set("input.cursor.theme", v);
        if (key === "cursor-size") NiriConf.set("input.cursor.size", Number(v));
    }
    function font(key: string): var { return L.splitFont(cur[key] ?? ""); }
    // Debounced: sliders emit on every drag step; apps re-render on each gsettings change.
    property var pendingFont: null
    function setFont(key: string, family: string, size: real): void {
        pendingFont = { key: key, value: L.joinFont(family, size) };
        const c = Object.assign({}, cur); c[key] = pendingFont.value; cur = c;   // UI follows immediately
        fontTimer.restart();
    }
    Timer { id: fontTimer; interval: 350; onTriggered: if (root.pendingFont) { root.set(root.pendingFont.key, root.pendingFont.value); root.pendingFont = null; } }

    Process {
        id: listProc
        command: [Quickshell.shellDir + "/scripts/sys-look.sh"]
        stdout: StdioCollector { onStreamFinished: root.themes = L.parseLook(text) }
    }
    Process {
        id: getProc
        property real askedAt: 0
        command: ["sh", "-c", 'for k in "$@"; do printf "%s\\t%s\\n" "$k" "$(gsettings get org.gnome.desktop.interface "$k" 2>/dev/null)"; done', "sh"].concat(root.keys)
        stdout: StdioCollector {
            onStreamFinished: {
                const c = {};
                for (const line of text.split("\n")) {
                    const i = line.indexOf("\t");
                    if (i > 0) c[line.slice(0, i)] = L.unquote(line.slice(i + 1));
                }
                root.cur = L.mergeRead(c, root.cur, root.setAt, getProc.askedAt);
            }
        }
    }
}
