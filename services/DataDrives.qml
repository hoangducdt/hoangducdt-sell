pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/fstab.js" as T

// 6.157.8: data drives mounted at every start (docs/6.157.8-data-drives.md; lib/fstab.js) — Settings → Ngày giờ
// & khởi động → "Ổ đĩa". /etc/fstab + lsblk read while shown; a drive added / removed through the root helper
// (pkexec /usr/lib/hoangducdt/drives), only lines of the installer's form.
Singleton {
    id: root

    property bool watching: false
    property bool helper: false
    property var entries: []            // fstab lines (ours: the ones the shell / the installer added)
    property var parts: []              // drives that could be added
    property string error: ""
    property string busyMount: ""       // the mount point being added / removed
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching) reader.rerun()
    function refresh(): void { reader.rerun(); }
    // → "" when started, else why not
    function act(argv: var, mp: string): string {
        if (!helper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!argv) return I18n.tr("Nơi gắn: /mnt/<tên> hoặc /media/<tên> (chữ, số, . _ -), chưa dùng");
        if (runner.running) return I18n.tr("Đang thực hiện…");
        error = "";
        busyMount = mp;
        runner.command = argv;
        runner.running = true;
        return "";
    }
    function add(part: var, mp: string): string { return act(T.addArgv(part.uuid, mp, entries), mp); }
    function remove(entry: var): string { return act(T.removeArgv(entry), entry.mount); }

    RerunProcess {
        id: reader
        command: ["sh", "-c", 'echo @@FSTAB; cat /etc/fstab 2>/dev/null; echo @@LSBLK; "$@" 2>/dev/null; echo; echo @@HELPER; [ -x ' + T.HELPER + ' ] && echo yes; true', "sh"].concat(T.LIST_ARGV)
        stdout: StdioCollector {
            onStreamFinished: {
                const a = text.indexOf("@@FSTAB\n"), b = text.indexOf("@@LSBLK\n"), c = text.lastIndexOf("@@HELPER\n");
                root.entries = T.parseFstab(text.slice(a + 8, b));
                root.parts = T.candidates(text.slice(b + 8, c), root.entries);
                root.helper = /yes/.test(text.slice(c));
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0 && code !== 126) root.error = runErr.text.trim().split("\n").pop() || ("drives: " + code);
            else if (code === 0 && runErr.text.trim()) root.error = runErr.text.trim().split("\n").pop();   // (added, not mounted now)
            root.busyMount = "";
            reader.rerun();
        }
    }
}
