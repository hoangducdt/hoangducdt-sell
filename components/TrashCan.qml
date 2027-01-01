import QtQuick
import Qt.labs.folderlistmodel
import Quickshell
import Quickshell.Io
import qs.config
import qs.services
import "../lib/trash.js" as T

Scope {
    id: root

    readonly property string only: Quickshell.env("SELL_TRASH_DIR") || ""
    readonly property string dir: only || Paths.dataHome + "/Trash"
    property var roots: []
    property int count: 0
    property bool loaded: false
    property bool made: false
    property bool active: true
    property bool wanted: false
    property bool reload: false
    onCountChanged: if (loaded) load()
    property var entries: []
    property string error: ""
    property var queue: []
    property string doing: ""
    readonly property bool busy: doing !== ""
    signal finished(string what, bool ok)
    signal listed()

    function recount(): void {
        let n = 0;
        for (let i = 0; i < watchers.count; i++) n += watchers.objectAt(i)?.count ?? 0;
        count = n;
    }
    Instantiator {
        id: watchers
        model: root.roots
        onObjectAdded: root.recount()
        onObjectRemoved: Qt.callLater(root.recount)
        FolderListModel {
            required property var modelData
            folder: "file://" + modelData.dir.split("/").map(encodeURIComponent).join("/") + "/info"
            nameFilters: ["*.trashinfo"]
            showDirs: false
            showHidden: true
            onCountChanged: root.recount()
        }
    }

    function scan(): void { if (made && !finder.running) finder.running = true; }
    function load(): void { wanted = true; scan(); }
    function run(what: string, argvs: var): void {
        if (busy || !argvs.length) return;
        error = "";
        doing = what;
        queue = argvs;
        next();
    }
    function next(): void {
        if (queue.length) {
            act.command = queue[0];
            queue = queue.slice(1);
            act.running = true;
            return;
        }
        const what = doing;
        doing = "";
        load();
        finished(what, error === "");
    }
    function restore(list: var): void { run("restore", T.restoreArgvs(list)); }
    function purge(list: var): void { run("purge", T.purgeArgvs(list)); }
    function empty(): void {
        const a = T.emptyArgv(roots.map(r => r.dir));
        if (a) run("empty", [a]);
    }

    Timer {
        interval: 60000
        repeat: true
        running: root.made
        onTriggered: root.scan()
    }

    Process {
        running: root.active
        command: T.ensureArgv(root.dir) ?? ["true"]
        onExited: { root.made = true; root.scan(); }
    }
    Process {
        id: finder
        command: T.rootsArgv(root.dir, root.only ? "/dev/null" : "")
        stdout: StdioCollector {
            onStreamFinished: {
                const next = T.parseRoots(text);
                if (JSON.stringify(next) !== JSON.stringify(root.roots)) root.roots = next;
                if (!root.wanted) return;
                root.wanted = false;
                if (lister.running) { root.reload = true; return; }
                lister.command = ["sh", "-c", T.LIST_SH, "sh"].concat(T.listArgs(root.roots));
                lister.running = true;
            }
        }
        onExited: if (root.wanted) Qt.callLater(root.scan)
    }
    Process {
        id: lister
        stdout: StdioCollector {
            onStreamFinished: {
                root.entries = T.parse(text);
                root.loaded = true;
                if (root.reload) { root.reload = false; Qt.callLater(root.load); }
                root.listed();
            }
        }
    }
    Process {
        id: act
        stderr: StdioCollector { id: actErr }
        onExited: code => {
            if (code === 3) root.error = I18n.tr("Chỗ cũ đã có mục cùng tên");
            else if (code !== 0 && root.error === "") root.error = actErr.text.trim().split("\n").pop() || ("exit " + code);
            Qt.callLater(root.next);
        }
    }
}
