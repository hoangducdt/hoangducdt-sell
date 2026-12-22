pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/kdl.js" as Kdl
import "../lib/outputs.js" as Out
import "../lib/proc.js" as Proc

Singleton {
    id: root
    readonly property int seconds: 15
    property int left: 0
    property var pending: null
    property var saving: null
    property var expected: null
    property bool resave: false
    property string message: ""
    readonly property bool busy: saving !== null
    readonly property string text: store.text("outputs")

    function start(cmds: var, undo: var, outs: var, risky: bool): void {
        message = "";
        expected = null;
        DisplayProfiles.run(cmds);
        const job = { undo: pending ? pending.undo.concat(undo) : undo, outs };
        if (risky) { pending = job; left = seconds; settle.restart(); }
        else _write(job);
    }
    function keep(): void {
        if (!pending) return;
        const job = pending;
        pending = null;
        _write(job);
    }
    function revert(): void {
        if (!pending) return;
        const u = pending.undo;
        pending = null;
        DisplayProfiles.run(u);
        settle.restart();
    }
    function _write(job: var): void {
        saving = job;
        prepare.running = true;
    }
    function _failed(why: string): void {
        if (!saving) return;
        const u = saving.undo;
        saving = null;
        message = I18n.tr("Chưa lưu được, đã trở về như cũ: ") + why;
        DisplayProfiles.run(u);
        settle.restart();
    }
    function _saved(): void {
        if (!saving) return;
        expected = saving.outs.filter(o => !o.keep);
        saving = null;
        resave = DisplayProfiles.saved;
        settle.restart();
    }

    Process {
        id: prepare
        command: Proc.run([Quickshell.shellDir + "/scripts/niri-include.sh", "--outputs"])
        stdout: StdioCollector { id: said }
        onExited: code => {
            if (code !== 0) { root._failed(said.text.trim() || "niri-include.sh: " + code); return; }
            store.message = "";
            store.messageOk = true;
            const outs = root.saving?.outs ?? [];
            store.edit("outputs", t => Out.toKdl(outs, t, Kdl, NiriConf.userKdl));
        }
    }
    CfgStore {
        id: store
        files: ({ outputs: Paths.configHome + "/niri/sell-outputs.kdl" })
        writeCommand: (k, md5) => [Quickshell.shellDir + "/scripts/niri-cfg-write.sh", files[k], "--expect", md5]
        displayName: k => "sell-outputs.kdl"
        invalidPrefix: I18n.tr("niri báo lỗi, không lưu: ")
        onJobDone: if (store.messageOk) root._saved(); else root._failed(store.message)
    }
    Connections {
        target: DisplayProfiles
        function onRawChanged() {
            if (!root.expected || settle.running) return;
            const off = Out.notInEffect(root.expected, DisplayProfiles.raw);
            root.expected = null;
            if (off.length) root.message = I18n.tr("Đã lưu, nhưng niri vẫn dùng thiết lập khác cho %1: màn này còn được khai báo ở tệp niri khác").arg(off.join(", "));
        }
    }
    Timer { interval: 1000; repeat: true; running: root.pending !== null; onTriggered: if (--root.left <= 0) root.revert() }
    Timer {
        id: settle; interval: 800
        onTriggered: {
            if (root.resave) DisplayProfiles.save(); else DisplayProfiles.refresh();
            root.resave = false;
        }
    }
}
