pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/syslook.js" as L
import "../lib/proc.js" as Proc

// System appearance outside the shell: GTK theme, colour scheme, icon/cursor themes, fonts
// (org.gnome.desktop.interface via gsettings; cursor also mirrored to niri via NiriConf).
Singleton {
    id: root

    property var themes: ({ gtk: [], icon: [], cursor: [] })
    property var cur: ({})            // key → current value
    readonly property var keys: ["gtk-theme", "icon-theme", "cursor-theme", "cursor-size", "font-name", "monospace-font-name", "color-scheme"]

    function refresh(): void { listProc.running = true; getProc.running = true; if (!samplesProc.running && !Object.keys(samples).length) samplesProc.running = true; if (!cursorProc.running && !Object.keys(cursorSamples).length) cursorProc.running = true; }

    // Icon themes: primary + optional secondary for icons the primary lacks (lib/syslook.js).
    // Kept in the shell config; apps get the primary, or a wrapper theme inheriting both.
    property var samples: ({})        // theme → { icon name: file } (Settings previews)
    readonly property string iconPrimary: Config.get("look.iconPrimary", "") || (cur["icon-theme"] === L.ICON_WRAPPER ? "" : (cur["icon-theme"] ?? ""))
    readonly property string iconSecondary: Config.get("look.iconSecondary", "")
    function setIcons(primary: string, secondary: string): void {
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
            const c = Object.assign({}, cur); c["icon-theme"] = name; cur = c;
        } else set("icon-theme", name);
    }
    Process { id: wrapProc }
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
        const c = Object.assign({}, cur); c[key] = v; cur = c;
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
        command: ["sh", "-c", 'for k in "$@"; do printf "%s\\t%s\\n" "$k" "$(gsettings get org.gnome.desktop.interface "$k" 2>/dev/null)"; done', "sh"].concat(root.keys)
        stdout: StdioCollector {
            onStreamFinished: {
                const c = {};
                for (const line of text.split("\n")) {
                    const i = line.indexOf("\t");
                    if (i > 0) c[line.slice(0, i)] = L.unquote(line.slice(i + 1));
                }
                root.cur = c;
            }
        }
    }
}
