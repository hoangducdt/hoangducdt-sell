pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/onedrive.js" as O
import "../lib/proc.js" as Proc

// 6.157.3: OneDrive (docs/6.157.3-onedrive.md; lib/onedrive.js) — Settings → Ngày giờ & khởi động →
// "OneDrive", only when the `onedrive` client is installed. Read while the page shows (watching).
Singleton {
    id: root

    property bool installed: false
    property bool watching: false
    property bool signedIn: false
    property bool syncing: false        // the client or OneDriveGUI running
    property bool hasGui: false
    property string dir: ""
    property var kept: []               // sync_list: folders kept on this computer ([] = everything)
    property var every: ({ n: 5, unit: "min" })
    property bool mountUnit: false      // rclone-onedrive.service exists
    property bool mountEnabled: false
    property bool mountActive: false
    property string mountAt: ""
    property string error: ""
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching) refresh()
    function refresh(): void { if (installed) reader.rerun(); }
    function openGui(): void { Quickshell.execDetached(["onedrivegui"]); }
    function mount(action: string): void {
        const argv = O.mountArgv(action);
        if (!argv || runner.running) return;
        error = "";
        runner.command = argv;
        runner.running = true;
    }

    Process {
        running: true
        command: ["sh", "-c", "command -v onedrive >/dev/null"]
        onExited: code => { root.installed = code === 0; if (root.watching) root.refresh(); }
    }
    RerunProcess {
        id: reader
        command: Proc.run(["sh", "-c",
            'c="$HOME/.config/onedrive"; echo @@HOME; echo "$HOME"; echo @@CONFIG; cat "$c/config" 2>/dev/null; echo @@LIST; cat "$c/sync_list" 2>/dev/null; '
            + 'echo @@STATE; find "$HOME/.config" -maxdepth 5 -path "*onedrive*" -name refresh_token -size +0c 2>/dev/null | grep -q . && echo signed; '
            + '{ pgrep -x onedrive || pgrep -x onedrivegui; } >/dev/null && echo syncing; command -v onedrivegui >/dev/null && echo gui; '
            + 'u=' + O.MOUNT_UNIT + '; systemctl --user cat "$u" >/dev/null 2>&1 && echo unit; systemctl --user is-enabled --quiet "$u" 2>/dev/null && echo enabled; '
            + 'systemctl --user is-active --quiet "$u" 2>/dev/null && echo active; echo @@MOUNT; findmnt -rn -t fuse.rclone -o SOURCE,TARGET 2>/dev/null'])
        stdout: StdioCollector {
            onStreamFinished: {
                const s = O.sections(text), st = (s.STATE || "").split("\n");
                const cfg = O.parseConfig(s.CONFIG);
                root.dir = O.syncDir(cfg, (s.HOME || "").trim());
                root.kept = O.syncList(s.LIST);
                root.every = O.interval(cfg);
                root.signedIn = st.indexOf("signed") >= 0;
                root.syncing = st.indexOf("syncing") >= 0;
                root.hasGui = st.indexOf("gui") >= 0;
                root.mountUnit = st.indexOf("unit") >= 0;
                root.mountEnabled = st.indexOf("enabled") >= 0;
                root.mountActive = st.indexOf("active") >= 0;
                root.mountAt = O.mountPoint(s.MOUNT);
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) root.error = runErr.text.trim().split("\n").pop() || ("systemctl: " + code);
            root.refresh();
        }
    }
    Timer {
        interval: 20000
        repeat: true
        running: root.watching && root.installed
        onTriggered: root.refresh()
    }
}
