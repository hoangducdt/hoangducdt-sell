pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root

    readonly property string dir: Paths.cacheDir + "/thumbs"
    readonly property var ready: ({})
    readonly property var queue: []
    readonly property var failed: ({})
    property int revision: 0

    function fileFor(path: string): string {
        return dir + "/" + Qt.md5(path) + ".jpg";
    }
    function get(path: string): string {
        if (revision < 0) return "";
        const out = fileFor(path);
        if (ready[out]) return "file://" + out;
        if (failed[out]) return "";
        if (queue.indexOf(path) < 0) {
            queue.push(path);
            Qt.callLater(pump);
        }
        return "";
    }
    function pump(): void {
        if (worker.running || queue.length === 0) return;
        const path = queue[0];
        worker.current = path;
        worker.command = ["bash", "-c", 'mkdir -p "$3" && { test -s "$2" || { . "$4/scripts/lib.sh" && sell_frame_of "$1" "$2" 480; }; }; test -s "$2"', "bash", path, fileFor(path), dir, Quickshell.shellDir];
        worker.running = true;
    }

    Process {
        id: worker

        property string current: ""
        onExited: code => {
            const out = root.fileFor(current);
            const i = root.queue.indexOf(current);
            if (i >= 0) root.queue.splice(i, 1);
            if (code === 0) {
                root.ready[out] = true;
                root.revision++;
            } else {
                root.failed[out] = true;
            }
            root.pump();
        }
    }
}
