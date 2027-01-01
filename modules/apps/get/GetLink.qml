import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/downloads.js" as D
import "../../../lib/proc.js" as Proc

Item {
    id: root

    property var jobs: []
    property var settings: ({ dir: "", active: 3, parts: 8, limit: 0, torrent: {} })
    property string failure: ""
    property bool ready: false
    property bool unsaved: false
    property string after: ""
    property int leaving: 0
    property bool started: false
    property var pending: []
    property int falls: 0
    signal refused(string why, string op)
    signal looked(var m)
    signal filed(var m)
    signal detailed(var m)
    signal parted(var m)

    function send(o: var): void {
        const line = JSON.stringify(o);
        if (started) proc.write(line + "\n");
        else pending = pending.concat([line]);
    }
    function restart(): void { failure = ""; falls = 0; proc.running = true; }

    Process {
        id: proc
        running: true
        stdinEnabled: true
        command: Proc.helperArgv(Quickshell.shellDir + "/scripts/get-build.sh", Proc.binDir(Quickshell.env("SELL_GET_BINDIR"), Paths.home) + "/sell-get", ["talk"])
        stderr: StdioCollector { id: err }
        stdout: SplitParser {
            onRead: line => {
                const m = D.parse(line);
                if (!m) return;
                if (m.ev === "jobs") { root.jobs = m.jobs || []; root.settings = m.settings; root.unsaved = m.unsaved === true; root.after = m.after || ""; root.leaving = m.leaving || 0; root.ready = true; root.falls = 0; }
                else if (m.ev === "bye") Qt.quit();
                else if (m.ev === "tick") root.jobs = D.ticked(root.jobs, m.jobs);
                else if (m.ev === "looked") root.looked(m);
                else if (m.ev === "files") root.filed(m);
                else if (m.ev === "detail") root.detailed(m);
                else if (m.ev === "parts") root.parted(m);
                else if (m.ev === "refused") root.refused(m.why, m.op || "");
            }
        }
        onStarted: {
            write(JSON.stringify({ op: "set", words: { done: I18n.tr("Đã tải xong"), failed: I18n.tr("Tải không xong"), name: I18n.tr("Tải xuống"), idle: I18n.tr("Không có lượt tải nào đang chạy"), busy: I18n.tr("Đang tải"), open: I18n.tr("Mở Tải xuống"), folder: I18n.tr("Mở thư mục tải về"), pauseAll: I18n.tr("Tạm dừng tất cả"), resumeAll: I18n.tr("Tiếp tục tất cả"), quit: I18n.tr("Thoát") } }) + "\n" + JSON.stringify({ op: "list" }) + "\n");
            const l = root.pending;
            root.pending = [];
            root.started = true;
            for (const x of l) write(x + "\n");
        }
        onExited: code => {
            root.started = false;
            root.ready = false;
            const last = err.text.trim().split("\n").pop();
            if (code === 0 && root.falls++ < 5) { again.restart(); return; }
            root.failure = code === 4 ? I18n.tr("Chưa build được chương trình nền (cần Go)") + (last ? ": " + last : "") : I18n.tr("Chương trình nền đã dừng") + (last ? ": " + last : "");
        }
    }
    Timer { id: again; interval: 400; onTriggered: proc.running = true }
}
