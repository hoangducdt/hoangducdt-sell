pragma Singleton
import QtQuick
import Quickshell
import qs.components
import "../lib/kdl.js" as K

// The user's niri config files (cfg/*.kdl, usually symlinks into dotfiles), read and edited in
// place from Settings. Writes go through scripts/niri-cfg-write.sh (backup + `niri validate` on a
// copy before writing); queue, retry and messages: components/CfgStore.qml.
Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    // key → file (relative to the niri dir)
    readonly property var files: ({ input: "cfg/input.kdl", layout: "cfg/layout.kdl", animation: "cfg/animation.kdl", rules: "cfg/rules.kdl", misc: "cfg/misc.kdl", autostart: "cfg/autostart.kdl" })

    readonly property alias texts: store.texts
    readonly property alias message: store.message
    readonly property alias messageOk: store.messageOk
    readonly property alias busy: store.busy
    readonly property alias queue: store.queue
    signal jobDone(string key)

    function text(key: string): string { return store.text(key); }
    function tree(key: string): var { return K.parse(text(key)); }
    function load(key: string): void { store.load(key); }
    function edit(key: string, fn: var): void { store.edit(key, fn); }
    function setValue(key: string, path: var, raw: string): void { edit(key, t => K.setValue(t, path, raw)); }
    function remove(key: string, path: var): void { edit(key, t => K.remove(t, path)); }
    function add(key: string, parentPath: var, line: string): void { edit(key, t => parentPath.length ? K.add(t, parentPath, line) : t.replace(/\s*$/, "\n") + line + "\n"); }

    CfgStore {
        id: store
        files: { const o = {}; for (const k of Object.keys(root.files)) o[k] = root.dir + "/" + root.files[k]; return o; }
        writeCommand: (k, md5) => [Quickshell.shellDir + "/scripts/niri-cfg-write.sh", root.dir + "/" + root.files[k], "--expect", md5]
        displayName: k => root.files[k]
        invalidPrefix: I18n.tr("niri báo lỗi, không lưu: ")
        onJobDone: key => root.jobDone(key)
    }
}
