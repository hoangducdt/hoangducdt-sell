pragma Singleton
import QtQuick
import Qt.labs.folderlistmodel
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/trash.js" as T
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string dir: Paths.dataHome + "/Trash"
    readonly property int count: info.count
    property bool loaded: false
    property bool made: false
    property bool reload: false
    onCountChanged: if (loaded) load()
    readonly property int autoDays: Math.max(0, Math.min(365, Config.get("trash.autoDays", 0)))
    property var entries: []
    property string error: ""
    readonly property bool busy: act.running

    FolderListModel {
        id: info
        folder: "file://" + root.dir + (root.made ? "/info" : "/.none")
        nameFilters: ["*.trashinfo"]
        showDirs: false
        showHidden: true
    }

    function open(): void { if (!opener.running) opener.running = true; }
    function showList(): void { ShellState.settingsPage = "Chung › Thùng rác"; ShellState.settingsOpen = true; }
    function load(): void { if (lister.running) reload = true; else lister.running = true; }
    function run(argv: var): void {
        if (!argv || act.running) return;
        error = "";
        act.command = argv;
        act.running = true;
    }
    function restore(e: var): void { run(T.restoreArgv(dir, e)); }
    function empty(): void { run(T.emptyArgv(dir)); }
    function purgeOld(): void { const n = T.expired(entries, Date.now(), autoDays); if (n.length) run(T.purgeArgv(dir, n)); }

    property bool purgeAfterLoad: false
    onAutoDaysChanged: if (autoDays > 0) { purgeAfterLoad = true; load(); }
    Component.onCompleted: if (autoDays > 0) { purgeAfterLoad = true; load(); }
    Timer {
        interval: 86400000
        repeat: true
        running: root.autoDays > 0
        onTriggered: { root.purgeAfterLoad = true; root.load(); }
    }

    Process {
        running: true
        command: T.ensureArgv(root.dir) ?? ["true"]
        onExited: root.made = true
    }
    Process {
        id: opener
        command: ["sh", "-c", T.OPEN_SH]
        stdout: StdioCollector { onStreamFinished: if (text.trim() === "settings") root.showList() }
    }
    Process {
        id: lister
        command: ["sh", "-c", T.LIST_SH, "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                root.entries = T.parse(text);
                root.loaded = true;
                if (root.reload) { root.reload = false; Qt.callLater(root.load); }
                if (root.purgeAfterLoad) { root.purgeAfterLoad = false; root.purgeOld(); }
            }
        }
    }
    Process {
        id: act
        stderr: StdioCollector { id: actErr }
        onExited: code => {
            if (code !== 0) root.error = actErr.text.trim().split("\n").pop() || ("exit " + code);
            root.load();
        }
    }
}
