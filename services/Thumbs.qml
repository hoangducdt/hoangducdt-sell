pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Cached video thumbnails in ~/.cache/hoangducdt/thumbs/<md5>.jpg, generated one at a time.
// get(path) returns a file:// URL once ready ("" before); bindings re-evaluate via `revision`.
Singleton {
    id: root

    readonly property string dir: Paths.cacheDir + "/thumbs"
    // Mutated in place (no change signals) so get() is safe inside bindings;
    // `revision` is the only notifying property.
    readonly property var ready: ({})
    readonly property var queue: []
    readonly property var failed: ({})
    property int revision: 0

    function fileFor(path: string): string {
        return dir + "/" + Qt.md5(path) + ".jpg";
    }
    function get(path: string): string {
        if (revision < 0) return ""; // binding dependency on revision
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
        worker.command = ["sh", "-c", 'mkdir -p "$3" && { test -s "$2" || ffmpegthumbnailer -i "$1" -o "$2" -s 480 -t 10% >/dev/null 2>&1; }; test -s "$2"', "sh", path, fileFor(path), dir];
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
