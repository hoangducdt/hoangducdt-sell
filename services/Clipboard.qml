pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/proc.js" as Proc

// Clipboard history via cliphist. Watchers store new text/images while the shell runs. The list is
// read when the launcher opens (and on each copy while its clipboard view shows); image previews
// are decoded only for that view, once each, and decoded files cliphist no longer has are removed.
Singleton {
    id: root

    property bool available: false
    property var entries: [] // { line, id, preview, isImage }
    property bool viewing: false        // the launcher's clipboard view is open (Launcher binds it)
    property var decoded: ({})          // ids whose preview file was made this session

    function refresh(): void {
        if (available) lister.running = true;
    }
    function copy(entry: var): void {
        Quickshell.execDetached(["sh", "-c", 'printf "%s" "$1" | cliphist decode | wl-copy', "sh", entry.line]);
    }
    function remove(entry: var): void {
        Quickshell.execDetached(["sh", "-c", 'printf "%s" "$1" | cliphist delete', "sh", entry.line]);
        entries = entries.filter(e => e.id !== entry.id);
    }
    function wipe(): void {
        Quickshell.execDetached(["sh", "-c", 'cliphist wipe; rm -rf "$1"', "sh", Paths.cacheDir + "/clip"]);
        entries = [];
    }
    // Decoded image file for previews (generated on demand).
    function imageFile(entry: var): string {
        return Paths.cacheDir + "/clip/" + entry.id + ".img";
    }
    function ensureImage(entry: var): void {
        // Decode to a temp file then rename, so previews never see a half-written image.
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$(dirname "$2")"; test -s "$2" || { printf "%s" "$1" | cliphist decode > "$2.tmp.$$" && mv -f "$2.tmp.$$" "$2"; rm -f "$2.tmp.$$"; }', "sh", entry.line, imageFile(entry)]);
    }

    Process {
        running: true
        command: ["sh", "-c", "command -v cliphist && command -v wl-paste"]
        onExited: code => root.available = code === 0
    }

    // the watchers are started again when one dies (compositor reset, wl-clipboard updated, OOM):
    // else the history stopped silently until the next start (audit 3 R1#11)
    Process {
        id: textWatch
        running: root.available
        command: Proc.guarded(["wl-paste", "--type", "text", "--watch", "cliphist", "store"])
        onExited: relaunch.restart()
    }
    Process {
        id: imageWatch
        running: root.available
        command: Proc.guarded(["wl-paste", "--type", "image", "--watch", "cliphist", "store"])
        onExited: relaunch.restart()
    }
    Timer {
        id: relaunch
        interval: 3000
        onTriggered: if (root.available) for (const p of [textWatch, imageWatch]) if (!p.running) p.running = true
    }

    // Refresh the list shortly after every clipboard change (after cliphist stored it) — only while
    // the list is open (a wl-paste watching for nobody, all the time: audit 4 R5#P3)
    Process {
        id: changeWatch
        running: root.available && root.viewing
        command: Proc.guarded(["wl-paste", "--watch", "echo"])
        stdout: SplitParser {
            onRead: if (root.viewing) refreshLater.restart()
        }
    }
    Timer {
        id: refreshLater
        interval: 400
        onTriggered: root.refresh()
    }

    Process {
        id: lister

        command: Proc.run(["cliphist", "list"])
        stdout: StdioCollector {
            onStreamFinished: {
                root.entries = text.split("\n").filter(l => l.includes("\t")).slice(0, 200).map(l => {
                    const tab = l.indexOf("\t");
                    const preview = l.slice(tab + 1);
                    return { line: l, id: l.slice(0, tab), preview, isImage: /^\[\[ binary data .* (png|jpe?g|webp|gif|bmp)/i.test(preview) };
                });
                // previews only for the clipboard view, each image once (not from UI bindings)
                if (root.viewing) {
                    const d = Object.assign({}, root.decoded);
                    for (const e of root.entries.filter(e => e.isImage && !d[e.id]).slice(0, 50)) { root.ensureImage(e); d[e.id] = true; }
                    root.decoded = d;
                }
                // decoded files of entries cliphist has dropped
                pruner.keep = root.entries.filter(e => e.isImage).map(e => e.id + ".img").join("\n") + "\n";
                pruner.running = true;
            }
        }
    }
    Process {
        id: pruner
        property string keep: ""
        command: ["sh", "-c", 'cd "$1" 2>/dev/null || exit 0; k=$(cat); for f in *.img; do [ -e "$f" ] || continue; printf "%s\n" "$k" | grep -qxF -- "$f" || rm -f -- "$f"; done', "sh", Paths.cacheDir + "/clip"]
        stdinEnabled: true
        onStarted: { write(keep); stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
