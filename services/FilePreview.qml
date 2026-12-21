pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/filepreview.js" as Fp
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property string path: ""
    property var info: Fp.parse("")
    property bool busy: false
    property string _want: ""

    function kindOf(p: string): string { return Fp.kindOf(p); }
    function show(p: string): void {
        _want = Fp.kindOf(p) ? p : "";
        if (_want === "") { path = ""; info = Fp.parse(""); return; }
        if (_want !== path) settle.restart();
    }

    Timer {
        id: settle
        interval: 150
        onTriggered: {
            if (reader.running) { restart(); return; }
            const a = Fp.argv(root._want, Paths.cacheDir + "/previews");
            if (!a) return;
            root.path = root._want;
            root.busy = true;
            reader.command = Proc.run(a);
            reader.running = true;
        }
    }
    Process {
        id: reader
        stdout: StdioCollector {
            onStreamFinished: {
                root.info = Fp.parse(text);
                root.busy = false;
                if (root._want !== root.path && root._want !== "") settle.restart();
            }
        }
    }
}
