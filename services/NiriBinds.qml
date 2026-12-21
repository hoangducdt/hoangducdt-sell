pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/kdl.js" as Kdl
import "../lib/binds.js" as Binds
import "../lib/bindedit.js" as Be

Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    property var paths: []
    property bool requested: false
    function ensure(): void { if (!requested) { requested = true; lister.running = true; } else if (!lister.running) lister.running = true; }

    readonly property var fileMap: { const o = {}; paths.forEach((p, i) => o["f" + i] = p); return o; }
    readonly property var binds: {
        const out = [];
        for (const k of Object.keys(fileMap)) for (const b of Binds.listBinds(store.text(k), Kdl.parse)) out.push(Object.assign({ file: k }, b));
        return out;
    }
    readonly property alias message: store.message
    readonly property alias messageOk: store.messageOk
    readonly property alias busy: store.busy
    signal jobDone(string key)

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
