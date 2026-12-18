pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/fcitx.js" as F
import "../lib/lotus.js" as LO

// The fcitx5 input method and its Lotus (Vietnamese) engine, for Settings → Bàn phím & chuột → Bộ gõ.
// Reads ~/.config/fcitx5/config, conf/lotus.conf and Lotus's list files (defaults are comments
// there); changes go to fcitx5 itself over D-Bus (scripts/fcitx-set.py: backup first), which applies
// and saves them — through a dotfiles symlink too.
Singleton {
    id: root

    property bool installed: false
    property bool hasLotus: false
    readonly property string dir: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/fcitx5"
    property string message: ""

    function check(): void { probe.running = true; }
    Component.onCompleted: check()

    // the files as last read or as we last changed them: each change builds on the one before, even
    // while that one is still being written (quick switches never undo each other)
    property string cfgText: ""
    property string lotusText: ""
    function cfg(section: string, key: string, fb: var): string { return F.get(cfgText, section, key, fb); }
    function lotus(key: string, fb: var): string { return F.get(lotusText, "", key, fb); }
    // a change goes to fcitx5 itself (it checks, applies and saves it); the text here follows at once
    function setCfg(section: string, key: string, value: string): void {
        cfgText = F.set(cfgText, section, key, value);
        // "Hotkey/TriggerKeys" + "0" → { Hotkey: { TriggerKeys: { 0: value } } }
        const v = {}; let o = v;
        for (const p of section.split("/").filter(x => x)) { o[p] = {}; o = o[p]; }
        o[key] = value;
        send("fcitx://config/global", v);
    }
    // left Shift alone toggling the input method (fcitx5's default): on/off (lib/fcitx.js altShift)
    readonly property bool altShift: F.altShift(cfgText)
    function setAltShift(on: bool): void {
        cfgText = F.setAltShift(cfgText, on);
        send("fcitx://config/global", F.altShiftValue(on));
    }
    function setLotus(key: string, value: string): void {
        lotusText = F.set(lotusText, "", key, value);
        const v = {}; v[key] = value;
        send("fcitx://config/addon/lotus", v);
    }
    // Lotus's lists (macros, custom keymap, app rules): [{ field: value }]
    property var lists: ({ macro: [], keymap: [], apps: [] })
    readonly property var listUri: ({ macro: "fcitx://config/addon/lotus/lotus-macro", keymap: "fcitx://config/addon/lotus/custom_keymap", apps: "fcitx://config/addon/lotus/app_rules" })
    function setList(id: string, items: var): void {
        const l = Object.assign({}, lists); l[id] = items; lists = l;
        const entries = {};
        items.forEach((it, i) => entries[String(i)] = it);
        const v = {}; v[LO.LISTS[id].name] = entries;
        send(listUri[id], v);
    }
    // a "keys" option (fcitx key list): its first key, in the option's own section
    function lotusKey(key: string, fb: string): string { return F.get(lotusText, key, "0", F.get(lotusText, "", key, fb)); }
    function setLotusKey(key: string, value: string): void {
        lotusText = F.set(lotusText, key, "0", value);
        const v = {}; v[key] = value ? { "0": value } : {};
        send("fcitx://config/addon/lotus", v);
    }
    function openLotus(): void { Quickshell.execDetached(["fcitx5-lotus-settings"]); }
    function openTool(): void { Quickshell.execDetached(["fcitx5-configtool"]); }

    // (changes that come while one is being sent are gathered per settings page and sent next)
    function send(uri: string, values: var): void {
        if (writer.running) {
            const q = Object.assign({}, writer.queued ?? {});
            q[uri] = Object.assign({}, q[uri] ?? {}, values);
            writer.queued = q;
        } else run(uri, values);
    }
    function run(uri: string, values: var): void {
        writer.command = ["sh", "-c", 'printf "%s" "$1" | python3 -I "$2" "$3"', "sh", JSON.stringify(values), Quickshell.shellDir + "/scripts/fcitx-set.py", uri];
        writer.running = true;
    }

    Process {
        id: probe
        command: ["sh", "-c", 'command -v fcitx5 >/dev/null && echo fcitx; ls /usr/share/fcitx5/addon/lotus.conf /usr/local/share/fcitx5/addon/lotus.conf 2>/dev/null | grep -q . && echo lotus']
        stdout: StdioCollector { onStreamFinished: { root.installed = text.indexOf("fcitx") >= 0; root.hasLotus = text.indexOf("lotus") >= 0; } }
    }
    Process {
        id: writer
        property var queued: null
        stderr: StdioCollector { onStreamFinished: root.message = text.trim() }
        onExited: {
            const k = Object.keys(queued ?? {})[0];
            if (k) { const q = Object.assign({}, queued); const v = q[k]; delete q[k]; queued = Object.keys(q).length ? q : null; root.run(k, v); }
            else { cfgFile.reload(); lotusFile.reload(); }
        }
    }
    // (taken from the files only when none of our writes is pending: never over a newer change)
    FileView { id: cfgFile; path: root.dir + "/config"; watchChanges: true; printErrors: false; onFileChanged: reload()
               onLoaded: if (!writer.running && !writer.queued) root.cfgText = text() }
    Instantiator {
        model: ["macro", "keymap", "apps"]
        FileView {
            required property string modelData
            path: root.dir + "/conf/" + LO.LISTS[modelData].file
            watchChanges: true; printErrors: false
            onFileChanged: reload()
            onLoaded: if (!writer.running && !writer.queued) { const l = Object.assign({}, root.lists); l[modelData] = LO.readList(text(), LO.LISTS[modelData].name); root.lists = l; }
        }
    }
    FileView { id: lotusFile; path: root.dir + "/conf/lotus.conf"; watchChanges: true; printErrors: false; onFileChanged: reload()
               onLoaded: if (!writer.running && !writer.queued) root.lotusText = text() }
}
