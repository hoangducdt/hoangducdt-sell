pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/storage.js" as St
import "../lib/widgets.js" as W
import "../lib/diskwarn.js" as D
import "../lib/proc.js" as Proc

// 6.82: what the dashboard's "Ổ đĩa" tab shows (lib/storage.js): the mounts' use (findmnt + df), the
// home's biggest folders and files (du / find, low priority, on demand — scan()), the cleanups and their
// sizes. Read when the tab is shown, nothing in the background.
Singleton {
    id: root

    property var mounts: []              // [{ path, label, total, used, avail, usage }]
    property var folders: []
    property var files: []
    property bool scanned: false
    readonly property bool scanning: du.running || big.running
    property var sizes: ({})             // kind → bytes (-1: not read)
    property string cleaning: ""         // kind being cleaned
    property string error: ""

    function refresh(): void {
        if (!mountsProc.running) mountsProc.running = true;
        for (const k of St.CLEANS) sizeOf(k);
        if (!scanned) scan();
    }
    function scan(): void {
        if (du.running || big.running) return;
        const a = St.duArgv(Paths.home), b = St.bigArgv(Paths.home);
        if (!a || !b) return;
        du.command = Proc.run(a);    // (Proc.run: ends even when a program is missing — 4.20.1)
        big.command = Proc.run(b);
        scanned = true;
        du.running = true;
        big.running = true;
    }
    function sizeOf(kind: string): void {
        const c = sizeComp.createObject(root, { kind, command: St.sizeArgv(kind, Paths.home) });
        c.running = true;
    }
    function clean(kind: string): void {
        if (cleaner.running) return;
        if (kind === "trash") { Trash.empty(); return; }
        const argv = St.cleanArgv(kind, Paths.home);
        if (!argv) return;
        error = "";
        cleaning = kind;
        cleaner.command = argv;
        cleaner.running = true;
    }
    function openDir(p: string): void { if (p) Quickshell.execDetached(["xdg-open", p]); }

    Process {
        id: mountsProc
        command: Proc.run(["findmnt", "-rn", "--real", "-o", "TARGET,SOURCE,FSTYPE,LABEL"])
        stdout: StdioCollector {
            onStreamFinished: {
                root.mountList = W.parseMounts(text);
                df.command = Proc.run(["df", "-B1", "--output=file,size,used,avail", "--"].concat(root.mountList.map(m => m.path)));
                if (root.mountList.length && !df.running) df.running = true;
            }
        }
    }
    property var mountList: []
    Process {
        id: df
        stdout: StdioCollector {
            onStreamFinished: {
                const d = D.parseDf(text);
                root.mounts = root.mountList.filter(m => d[m.path]).map(m => Object.assign({ path: m.path, label: m.label }, d[m.path]));
            }
        }
    }
    Process { id: du; stdout: StdioCollector { onStreamFinished: root.folders = St.parseDu(text, Paths.home) } }
    Process { id: big; stdout: StdioCollector { onStreamFinished: root.files = St.parseBig(text) } }
    Component {
        id: sizeComp
        Process {
            id: sp
            property string kind
            stdout: StdioCollector { id: so }
            // (the collected text is there by exited — as services/ScriptSearch.qml reads it)
            onExited: {
                const s = Object.assign({}, root.sizes);
                s[sp.kind] = sp.kind === "journal" ? St.parseJournal(so.text) : St.parseSize(so.text);
                root.sizes = s;
                sp.destroy();
            }
        }
    }
    Process {
        id: cleaner
        stderr: StdioCollector { id: cerr }
        onExited: code => {
            // pkexec: 126 = the password dialog dismissed, 127 = not allowed
            if (code !== 0 && code !== 126) root.error = cerr.text.trim().split("\n").pop() || ("exit " + code);
            const k = root.cleaning;
            root.cleaning = "";
            root.sizeOf(k);
            if (!mountsProc.running) mountsProc.running = true;
        }
    }
}
