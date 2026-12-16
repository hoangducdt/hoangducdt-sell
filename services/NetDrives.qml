pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/netdrives.js" as N
import "../lib/proc.js" as Proc

// 6.78: network / cloud drives (netdrives, lib/netdrives.js): GVFS locations through `gio mount`,
// rclone remotes through `rclone mount` under ~/Cloud/<name>. Mounted or not is read when the system
// panel shows the list (refresh), nothing in the background. A location that needs a password not in
// the keyring fails here (no prompt in the shell): open it once in the file manager to save it.
Singleton {
    id: root

    readonly property var list: N.clean(Config.get("netdrives", []))
    property var state: ({})       // url → true when mounted
    property string busy: ""       // url being mounted / unmounted
    property string error: ""

    function refresh(): void { if (!reader.running) reader.running = true; }
    function isMounted(d: var): bool { return state[d.url] === true; }
    function mount(d: var): void { run(d, N.mountArgv(Paths.home, d)); }
    function unmount(d: var): void { run(d, N.unmountArgv(Paths.home, d)); }
    function open(d: var): void { Quickshell.execDetached(["xdg-open", N.openTarget(Paths.home, d)]); }
    function toggle(d: var): void { if (isMounted(d)) unmount(d); else mount(d); }
    function run(d: var, argv: var): void {
        if (!argv || runner.running) return;
        error = "";
        busy = d.url;
        // (stdin closed: gio would wait for a password on it; 60 s at most)
        runner.command = Proc.guarded(Proc.run(["timeout", "60"].concat(argv)));
        runner.running = true;
    }
    function add(name: string, url: string): bool {
        const next = N.clean(list.concat([{ name, url }]));
        if (next.length === list.length) return false;
        Config.set("netdrives", next);
        return true;
    }
    function remove(url: string): void { Config.set("netdrives", list.filter(d => d.url !== url)); }

    // rclone's configured remotes, for adding one in Settings ("onedrive", "gdrive"…)
    property var remotes: []
    function listRemotes(): void { if (!remoteLister.running) remoteLister.running = true; }
    Process {
        id: remoteLister
        command: Proc.run(["rclone", "listremotes"])
        stdout: StdioCollector { onStreamFinished: root.remotes = text.split("\n").map(l => l.trim().replace(/:$/, "")).filter(l => /^[A-Za-z0-9_][A-Za-z0-9_ .-]*$/.test(l)) }
    }
    Process {
        id: reader
        command: ["sh", "-c", 'gio mount -l 2>/dev/null; echo "@@proc@@"; cat /proc/mounts']
        stdout: StdioCollector {
            onStreamFinished: {
                const i = text.indexOf("@@proc@@");
                root.state = N.mounted(root.list, text.slice(0, Math.max(0, i)), text.slice(i + 8), Paths.home);
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: err }
        onExited: code => {
            if (code !== 0) root.error = code === 124 ? I18n.tr("Quá thời gian (cần mật khẩu? mở một lần trong trình quản lý tệp để lưu)")
                                                      : (err.text.trim().split("\n").pop() || ("exit " + code));
            root.busy = "";
            root.refresh();
        }
    }
}
