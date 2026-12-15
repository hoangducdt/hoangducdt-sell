pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/fprint.js" as F
import "../lib/proc.js" as Proc

// Fingerprints in Settings (5.87, lib/fprint.js): the reader and enrolled fingers (`fprintd-list`), enrol a
// finger or scan it again (`fprintd-enroll -f`, which replaces that finger's print), delete one
// (scripts/fprint-delete-finger.py) or all (`fprintd-delete`). polkit asks for the password to enrol / delete.
// The lock screen (modules/lock/Lock.qml) reads the list again on every lock.
Singleton {
    id: root

    property string device: ""
    property var fingers: []
    property string state: "unknown"     // unknown | ok | nodevice | missing | error
    property bool busy: lister.running || enroller.running || deleter.running
    // enrolling: the finger, scans so far, the last thing to tell the user
    property string enrolling: ""
    property int stages: 0
    property string note: ""
    property bool noteIsError: false

    function refresh(): void { if (!lister.running) lister.running = true; }
    function enroll(finger: string): void {
        const argv = F.enrollArgv(Paths.user, finger);
        if (!argv || busy) return;
        enrolling = finger; stages = 0; noteIsError = false;
        note = I18n.tr("Đặt ngón tay lên cảm biến, nhấc lên rồi đặt lại đến khi xong");
        enroller.failed = ""; enroller.done = false; enroller.cancelled = false;
        // setpriv --pdeathsig: a shell crash must not leave fprintd-enroll holding the reader
        enroller.command = Proc.guarded(Proc.run(argv));
        enroller.running = true;
    }
    function cancel(): void { if (enroller.running) { enroller.cancelled = true; enroller.signal(15); note = I18n.tr("Đã huỷ"); noteIsError = false; } }
    // the lock screen's own scan needs the reader: an enrolment in progress stops when the screen locks
    Connections {
        target: ShellState
        function onLockedChanged() { if (ShellState.locked) root.cancel(); }
    }
    function remove(finger: string): void {
        const argv = F.deleteArgv(Quickshell.shellDir, finger);
        if (!argv || busy) return;
        deleter.command = Proc.run(argv);
        deleter.after = I18n.tr("Đã xoá vân tay");
        deleter.running = true;
    }
    function removeAll(): void {
        if (busy) return;
        deleter.command = Proc.run(["fprintd-delete", Paths.user]);
        deleter.after = I18n.tr("Đã xoá mọi vân tay");
        deleter.running = true;
    }

    Process {
        id: lister
        command: Proc.run(["timeout", "10", "fprintd-list", Paths.user])
        // fprintd-list prints its errors ("Impossible to get devices: GDBus.Error…") and sh its "not found" on
        // either stream: both are read as one text, whichever stream ends last decides
        property string out: ""
        property string err: ""
        function parse(): void {
            const r = F.parseList(out + "\n" + err);
            root.device = r.device; root.fingers = r.fingers; root.state = r.state;
        }
        onStarted: { out = ""; err = ""; }
        stdout: StdioCollector { onStreamFinished: { lister.out = text; lister.parse(); } }
        stderr: StdioCollector { onStreamFinished: { lister.err = text; lister.parse(); } }
    }
    Process {
        id: enroller
        property string failed: ""
        property bool done: false
        property bool cancelled: false
        stdout: SplitParser {
            onRead: line => {
                const e = F.enrollLine(line);
                if (!e) return;
                if (e.kind === "stage") { root.stages++; root.note = I18n.tr("Tốt — nhấc ngón lên rồi đặt lại"); root.noteIsError = false; }
                else if (e.kind === "retry") { root.note = I18n.tr("Chưa nhận rõ — đặt lại ngón, phủ kín cảm biến"); root.noteIsError = true; }
                else if (e.kind === "done") { enroller.done = true; root.note = I18n.tr("Đã lưu vân tay"); root.noteIsError = false; }
                else if (e.kind === "fail") enroller.failed = e.why;
            }
        }
        onExited: code => {
            if (!enroller.done && !enroller.cancelled) {
                root.note = enroller.failed === "duplicate" ? I18n.tr("Vân tay này đã được lưu cho một ngón khác")
                    : enroller.failed === "data-full" ? I18n.tr("Bộ nhớ của cảm biến đã đầy — xoá bớt vân tay")
                    : I18n.tr("Không lưu được vân tay (mã ") + code + ")";
                root.noteIsError = true;
            }
            root.enrolling = "";
            root.refresh();
        }
    }
    Process {
        id: deleter
        property string after: ""
        stderr: StdioCollector { id: delErr }
        onExited: code => {
            root.note = code === 0 ? deleter.after
                : code === 3 ? I18n.tr("Cần gói python-gobject để xoá từng ngón (hoặc dùng Xoá tất cả)")
                : I18n.tr("Không xoá được: ") + (delErr.text.trim() || code);
            root.noteIsError = code !== 0;
            root.refresh();
        }
    }
}
