pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/kdl.js" as Kdl
import "../lib/binds.js" as Binds
import "../lib/bindedit.js" as Be

// 6.53.1: the user's own niri binds, file by file (scripts/niri-cat.sh --files: config.kdl and its
// includes inside the niri dir), so Settings can give one a new key in the file that holds it.
// Writes: components/CfgStore.qml → scripts/niri-cfg-write.sh (validated on a copy, backed up,
// --expect: a file changed elsewhere meanwhile is read again first).
Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    property var paths: []
    property bool requested: false
    function ensure(): void { if (!requested) { requested = true; lister.running = true; } else if (!lister.running) lister.running = true; }

    readonly property var fileMap: { const o = {}; paths.forEach((p, i) => o["f" + i] = p); return o; }
    // every user bind with the file it is in (key "f<n>" of fileMap)
    readonly property var binds: {
        const out = [];
        for (const k of Object.keys(fileMap)) for (const b of Binds.listBinds(store.text(k), Kdl.parse)) out.push(Object.assign({ file: k }, b));
        return out;
    }
    readonly property alias message: store.message
    readonly property alias messageOk: store.messageOk
    readonly property alias busy: store.busy
    signal jobDone(string key)      // NiriConf reads the user's binds again (the shell may take a freed key)

    function rekey(b: var, key: string): void {
        store.edit(b.file, t => {
            const r = Be.rekey(t, Binds.listBinds(t, Kdl.parse).find(x => x.key === b.key), key);
            if (r === null) throw I18n.tr("phím này đã đổi ở nơi khác");
            return r;
        });
    }

    Process {
        id: lister
        command: [Quickshell.shellDir + "/scripts/niri-cat.sh", "--files", root.dir]
        // only files inside the niri dir: niri-cfg-write.sh writes nothing else
        stdout: StdioCollector { onStreamFinished: root.paths = text.split("\n").filter(p => p && p.indexOf(root.dir + "/") === 0) }
    }
    CfgStore {
        id: store
        files: root.fileMap
        writeCommand: (k, md5) => [Quickshell.shellDir + "/scripts/niri-cfg-write.sh", root.fileMap[k], "--expect", md5]
        displayName: k => root.fileMap[k].slice(root.dir.length + 1)
        invalidPrefix: I18n.tr("niri báo lỗi, không lưu: ")
        onJobDone: key => root.jobDone(key)
    }
}
