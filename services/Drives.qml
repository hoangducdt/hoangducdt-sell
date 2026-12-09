pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/drives.js" as D
import "../lib/proc.js" as P
import "../lib/opener.js" as Open

// Removable drives (USB sticks, SD cards, USB disks). udisks tells us when devices or mount points
// change (`gdbus monitor` on the system bus: a blocked reader, no polling); each change re-runs
// lsblk once. Mount / unmount / eject go through udisksctl as the user (polkit allow_active).
Singleton {
    id: root

    property var volumes: []     // [{ path, disk, name, fstype, size, mount, ro }]
    property string busy: ""     // device being mounted / unmounted / ejected
    property string error: ""    // last failure, shown under the list
    property bool listed: false

    function refresh(): void {
        if (lister.running) again = true;
        else lister.running = true;
    }
    property bool again: false

    function mount(v: var, openAfter: bool): void {
        const argv = D.mountArgv(v.path);
        if (!argv || act.running) return;
        start(v.path, argv, openAfter);
    }
    function unmount(v: var): void {
        const argv = D.unmountArgv(v.path);
        if (argv && !act.running) start(v.path, argv, false);
    }
    // unmount every mounted volume of the drive, then power it off
    function eject(v: var): void {
        const argv = D.ejectArgv(v.disk, volumes.filter(x => x.disk === v.disk && x.mount).map(x => x.path));
        if (argv && !act.running) start(v.disk, argv, false);
    }
    function open(v: var): void {
        if (v.mount) Quickshell.execDetached(Open.dirArgv(v.mount));
        else mount(v, true);
    }

    function start(dev: string, argv: var, openAfter: bool): void {
        busy = dev;
        error = "";
        act.openAfter = openAfter;
        act.command = argv;
        act.running = true;
    }

    Process {
        id: act
        property bool openAfter: false
        stdout: StdioCollector { id: actOut }
        stderr: StdioCollector { id: actErr }
        onExited: code => {
            if (code === 0) {
                const at = D.mountedAt(actOut.text);
                if (act.openAfter && at) Quickshell.execDetached(Open.dirArgv(at));
            } else {
                const k = D.errorKind(actErr.text);
                root.error = k === "busy" ? I18n.tr("Ổ đang được dùng: đóng các tệp / cửa sổ trên ổ rồi thử lại")
                           : k === "auth" ? I18n.tr("Không có quyền (udisks/polkit)")
                           : (actErr.text.trim().split("\n").pop() || I18n.tr("Lỗi không rõ"));
            }
            root.busy = "";
            root.refresh();
        }
    }

    Process {
        id: lister
        command: D.LIST_ARGV
        stdout: StdioCollector {
            onStreamFinished: {
                const next = D.parse(text);
                const fresh = root.listed ? D.added(root.volumes, next) : [];   // (not the drives present at login)
                root.volumes = next;
                root.listed = true;
                if (fresh.length && !notice.running && Config.get("drives.notify", true)) {
                    notice.vol = fresh[0];
                    notice.command = P.run(D.noticeArgv(fresh[0], I18n.tr("Hoàng Đức Sell"), I18n.tr("Đã cắm ổ"), I18n.tr("Mở")));
                    notice.running = true;
                }
            }
        }
        onExited: if (root.again) { root.again = false; running = true; }
    }

    // "a drive was plugged in": Open mounts it (if needed) and opens it
    Process {
        id: notice
        property var vol: null
        stdout: StdioCollector { onStreamFinished: if (text.trim() === "open" && notice.vol) root.open(root.volumes.find(x => x.path === notice.vol.path) ?? notice.vol) }
    }

    // a burst of udisks signals (one per interface/partition) → one listing
    Timer { id: settle; interval: 400; onTriggered: root.refresh() }

    Process {
        id: monitor
        running: true
        command: P.guarded(["gdbus", "monitor", "--system", "--dest", "org.freedesktop.UDisks2"])
        stdout: SplitParser { onRead: line => { if (D.isChange(line)) settle.restart(); } }
        // udisks restarted / not there yet: try again later (5 times in a row; a run that lasted
        // starts the count again — else 5 udisks restarts over a session stopped it for good, 5.66)
        property var st: ({ fails: 0, since: 0 })
        onStarted: st = { fails: st.fails, since: Date.now() }
        onExited: {
            const r = P.restartPlan(st, Date.now(), { base: 15000, cap: 15000, max: 5 });
            st = { fails: r.fails, since: st.since };
            if (r.delay >= 0) retry.start();
        }
    }
    Timer { id: retry; interval: 15000; onTriggered: monitor.running = true }

    Component.onCompleted: refresh()
}
