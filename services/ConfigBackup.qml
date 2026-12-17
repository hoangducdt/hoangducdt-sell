pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/cfgbackup.js" as B
import "../lib/proc.js" as Proc

// 6.91: versions of config.json in <state>/config-backups (lib/cfgbackup.js): taken every
// configBackup.every hours (checked every 10 min while the shell runs), by hand in Settings → General,
// or by command (qs ipc call config backup); the newest configBackup.keep stay. Restoring one keeps
// the current config as a version first, then replaces the whole config with it.
Singleton {
    id: root

    readonly property string dir: Paths.stateDir + "/config-backups"
    readonly property int every: B.every(Config.get("configBackup.every", 0))
    readonly property int keep: B.keep(Config.get("configBackup.keep", 10))
    property var list: []          // [{ file, time }] newest first
    property bool listed: false
    property string message: ""
    property bool ready: true      // (shell.qml touches it to start the timer)

    function refresh(): void { if (!lister.running) lister.running = true; }
    // → false when one is being taken already
    function backup(): bool {
        if (taker.running) return false;
        taker.thenRestore = "";
        taker.command = Proc.run(B.snapshotArgv(Paths.configFile, dir, B.fileName(new Date()), keep));
        taker.running = true;
        return true;
    }
    // → "" or why not
    function restore(file: string): string {
        if (!B.NAME.test(file)) return I18n.tr("Không có bản sao lưu này");
        if (taker.running || reader.running) return I18n.tr("Đang sao lưu…");
        taker.thenRestore = file;
        taker.command = Proc.run(B.snapshotArgv(Paths.configFile, dir, B.fileName(new Date()), keep));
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
            if (code !== 0) root.message = I18n.tr("Không sao lưu được config.json");
            else if (!thenRestore) root.message = out === "same" ? I18n.tr("Không có gì đổi từ bản sao lưu gần nhất") : I18n.tr("Đã sao lưu: ") + out;
            root.refresh();
            const f = thenRestore;
            thenRestore = "";
            if (f) { reader.file = f; reader.running = true; }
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

    // automatic: due when `every` hours passed since the newest version
    function check(): void { if (listed && B.due(list.length ? list[0].time : 0, Date.now(), every)) backup(); }
    onEveryChanged: check()
    Timer { running: root.every > 0; interval: 600000; repeat: true; onTriggered: root.check() }
    Component.onCompleted: refresh()
}
