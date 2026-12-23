pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/cfgbackup.js" as B
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string dir: Paths.stateDir + "/config-backups"
    readonly property int every: B.every(Config.get("configBackup.every", 0))
    readonly property int keep: B.keep(Config.get("configBackup.keep", 10))
    property var list: []
    property bool listed: false
    property string message: ""
    property bool ready: true

    function refresh(): void { if (!lister.running) lister.running = true; }
    function backup(): bool {
        if (taker.running) return false;
        taker.thenRestore = "";
        taker.command = Proc.run(B.snapshotArgv(Paths.configFile, dir, B.fileName(new Date()), keep));
        taker.running = true;
        return true;
    }
    function restore(file: string): string {
        if (!B.NAME.test(file)) return I18n.tr("Không có bản sao lưu này");
        if (taker.running || reader.running) return I18n.tr("Đang sao lưu…");
        taker.thenRestore = file;
        taker.command = Proc.run(B.snapshotArgv(Paths.configFile, dir, B.fileName(new Date()), keep, file));
        taker.running = true;
        return "";
    }

    Process {
        id: lister
        command: ["sh", "-c", 'ls -1 -- "$1" 2>/dev/null', "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                root.list = B.parseList(text);
                const first = !root.listed;
                root.listed = true;
                if (first) root.check();
            }
        }
    }
    Process {
        id: taker
        property string thenRestore: ""
        stdout: StdioCollector { id: takeOut }
        onExited: code => {
            const out = takeOut.text.trim();
            if (code !== 0) root.message = thenRestore ? I18n.tr("Không sao lưu được config.json hiện tại nên chưa khôi phục") : I18n.tr("Không sao lưu được config.json");
            else if (!thenRestore) root.message = out === "same" ? I18n.tr("Không có gì đổi từ bản sao lưu gần nhất") : I18n.tr("Đã sao lưu: ") + out;
            root.refresh();
            const f = thenRestore;
            thenRestore = "";
            if (f && code === 0) { reader.file = f; reader.running = true; }
        }
    }
    Process {
        id: reader
        property string file: ""
        command: Proc.run(["cat", "--", root.dir + "/" + file])
        stdout: StdioCollector {
            onStreamFinished: {
                const o = B.parseBackup(text);
                if (!o) { root.message = I18n.tr("Bản sao lưu hỏng, không khôi phục"); return; }
                Config.replaceUser(o);
                root.message = I18n.tr("Đã khôi phục cấu hình từ ") + Qt.formatDateTime(new Date(B.timeOf(reader.file)), "dd/MM/yyyy hh:mm");
            }
        }
    }

    function check(): void { if (listed && B.due(list.length ? list[0].time : 0, Date.now(), every)) backup(); }
    onEveryChanged: check()
    Timer { running: root.every > 0; interval: 600000; repeat: true; onTriggered: root.check() }
    Component.onCompleted: refresh()
}
