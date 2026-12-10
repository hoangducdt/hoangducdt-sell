pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Small preview copies of videos (480 px wide, first 10 s, no audio) in
// ~/.cache/hoangducdt/previews/<md5>.mp4, so settings previews can play the real video
// in several tiles at once without decoding a 4K file per tile. Same pattern as Thumbs:
// get(path) returns a file:// URL once ready ("" before); bindings re-evaluate via `revision`.
Singleton {
    id: root

    readonly property string dir: Paths.cacheDir + "/previews"
    readonly property var ready: ({})
    readonly property var queue: []
    readonly property var failed: ({})
    property int revision: 0

    function fileFor(path: string): string { return dir + "/" + Qt.md5(path) + ".mp4"; }
    function get(path: string): string {
        if (revision < 0 || !path) return "";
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
        // remade when the source is newer (replaced at the same path); no .tmp left on failure
        worker.command = ["sh", "-c", 'mkdir -p "$3" && { { test -s "$2" && ! test "$1" -nt "$2"; } || { ffmpeg -nostdin -v error -y -t 10 -i "$1" -an -vf "scale=480:-2" -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart -f mp4 "$2.tmp" && mv "$2.tmp" "$2" || { rm -f "$2.tmp"; false; }; }; }; test -s "$2"', "sh", path, fileFor(path), dir];
        worker.running = true;
    }

    // copies not used for 30 days are dropped
    Component.onCompleted: Quickshell.execDetached(["sh", "-c", 'test -d "$1" && find "$1" -maxdepth 1 -name "*.mp4*" -mtime +30 -atime +30 -delete', "sh", dir])

    Process {
        id: worker
        property string current: ""
        onExited: code => {
            const out = root.fileFor(current);
            const i = root.queue.indexOf(current);
            if (i >= 0) root.queue.splice(i, 1);
            if (code === 0) { root.ready[out] = true; root.revision++; }
            else root.failed[out] = true;
            root.pump();
        }
    }
}
