pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/backup.js" as B
import "../lib/onedrive.js" as O
import "../lib/proc.js" as Proc
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L

// 6.157.4: the scheduled restic backup (docs/6.157.4-backup.md; lib/backup.js) — Settings → Ngày giờ &
// khởi động → "Sao lưu", only when restic is installed. Set up by hoangducdt-dot (part "backup"): the
// shell reads its units, runs / stops it, owns the schedule's drop-in (scripts/backup.sh), lists the
// snapshots and restores one into a new folder. Read while the tab shows (watching).
Singleton {
    id: root

    property bool installed: false      // restic on the machine
    property bool watching: false
    property bool setUp: false          // the installer's service exists
    property string repo: ""
    property string key: ""
    property var keep: ({})
    property var state: ({ running: false, failed: false, last: 0, next: 0, enabled: false })
    property var schedule: ({ freq: "daily", hour: 0 })
    property string dot: ""             // hoangducdt-dot's folder (the set-up / folder change runs its part)
    property string picked: ""          // the folder saved for it (options.env BACKUP_REPO)
    property string home: ""
    property var snapshots: []
    property bool snapshotsLoaded: false
    property string snapError: ""
    property string error: ""
    readonly property bool busy: runner.running
    readonly property bool listing: lister.running

    onWatchingChanged: if (watching) refresh()
    function refresh(): void { if (installed) reader.rerun(); }
    function listSnapshots(): void {
        const argv = B.snapshotsArgv(repo, key);
        if (!argv || lister.running) return;
        snapError = "";
        lister.command = argv;
        lister.running = true;
    }

    function act(argv: var): void {
        if (!argv || runner.running) return;
        error = "";
        runner.command = argv;
        runner.running = true;
    }
    function unit(action: string): void { act(B.unitArgv(action)); }
    function setSchedule(freq: string, hour: int): void {
        const cal = freq === "default" ? "default" : B.calendar(freq, hour);
        if (cal) act([Quickshell.shellDir + "/scripts/backup.sh", "schedule", cal]);
    }
    function term(argv: var): void {
        Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), argv, L.terminalArgv));
    }
    // the folder saved, then the installer's own part run again in a terminal (it may ask the password
    // for its packages): it makes the repository, the key, the units — or says why not
    function setUpIn(dir: string): bool {
        if (!dot || dir.charAt(0) !== "/") return false;
        const l = ["vi", "en", "zh"].includes(I18n.lang) ? ["--lang", I18n.lang] : [];
        term(["sh", "-c", '"$1" set-repo "$2" && shift 2 && exec "$@"', "sh", Quickshell.shellDir + "/scripts/backup.sh", dir, dot + "/install.sh"].concat(l, ["--repair", "backup"]));
        return true;
    }
    function restore(snap: var, target: string, include: string): bool {
        const argv = B.restoreArgv(repo, key, snap.id, target, include);
        if (!argv) return false;
        term(argv);
        return true;
    }
    function showLog(): void { term(["journalctl", "--user", "-u", B.UNIT + ".service", "-n", "80", "--no-pager"]); }

    Process {
        running: true
        command: ["sh", "-c", "command -v restic >/dev/null"]
        onExited: code => { root.installed = code === 0; if (root.watching) root.refresh(); }
    }
    RerunProcess {
        id: reader
        command: ["sh", "-c",
            'c="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"; s="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt-dot"; u=' + B.UNIT + '; '
            + 'echo @@HOME; echo "$HOME"; echo @@SERVICE; cat "$c/$u.service" 2>/dev/null; echo @@DROPIN; cat "$c/' + B.DROPIN + '" 2>/dev/null; '
            + 'echo @@SVC; systemctl --user show -p ActiveState,Result,ExecMainExitTimestamp --timestamp=unix "$u.service" 2>/dev/null; '
            + 'echo @@TIMER; systemctl --user show -p NextElapseUSecRealtime,LastTriggerUSec,UnitFileState --timestamp=unix "$u.timer" 2>/dev/null; '
            + 'echo @@DOT; d="$(cat "$s/dot-dir" 2>/dev/null)"; [ -x "$d/install.sh" ] && echo "$d"; echo @@PICK; sed -n "s/^BACKUP_REPO=//p" "$s/options.env" 2>/dev/null; true']
        stdout: StdioCollector {
            onStreamFinished: {
                const s = O.sections(text), svc = B.parseService(s.SERVICE);
                const was = root.repo, ran = root.state.running;
                root.home = (s.HOME || "").trim();
                root.setUp = svc !== null;
                root.repo = svc ? svc.repo : "";
                root.key = svc ? svc.key : "";
                root.keep = svc ? svc.keep : {};
                root.state = B.status(B.parseShow(s.SVC), B.parseShow(s.TIMER));
                root.schedule = B.parseSchedule(s.DROPIN);
                root.dot = (s.DOT || "").trim();
                // (printf %q quoting left as is: only shown, never run)
                root.picked = (s.PICK || "").trim().replace(/^'(.*)'$/, "$1").replace(/\\(.)/g, "$1");
                // (a run that just ended: its snapshot listed)
                if (root.setUp && (root.repo !== was || !root.snapshotsLoaded || (ran && !root.state.running))) root.listSnapshots();
            }
        }
    }
    Process {
        id: lister
        stdout: StdioCollector { id: listOut }
        stderr: StdioCollector { id: listErr }
        onExited: code => {
            const l = code === 0 ? B.parseSnapshots(listOut.text) : null;
            root.snapshots = l || [];
            root.snapshotsLoaded = true;
            root.snapError = l ? "" : (listErr.text.trim().split("\n").pop() || ("restic: " + code));
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) root.error = runErr.text.trim().split("\n").pop() || ("exit " + code);
            root.refresh();
        }
    }
    Timer {
        interval: 15000
        repeat: true
        running: root.watching && root.installed && root.setUp
        onTriggered: root.refresh()
    }
}
