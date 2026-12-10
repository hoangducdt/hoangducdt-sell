pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/wallpaper.js" as W

// Colour bucket per wallpaper for the picker's colour filter. Sampled in the background
// (scripts/wall-colors.sh, lowest priority) in batches; cached in ~/.cache/hoangducdt/wallcolors.json.
Singleton {
    id: root

    property var colors: ({})          // path → bucket
    property bool loaded: false
    readonly property int missing: Wallpaper.files.filter(p => colors[p] === undefined).length
    readonly property bool busy: proc.running

    // Start sampling a little after startup, or right away when the picker asks.
    // asked while a batch runs: remembered, so a failed batch is tried again (lib/wallpaper.js colorsNext)
    property bool pending: false
    function ensure(): void {
        if (!loaded) return;
        if (proc.running) pending = true;
        else startBatch();
    }

    function startBatch(): void {
        const todo = Wallpaper.files.filter(p => root.colors[p] === undefined && !/[\n\t]/.test(p)).slice(0, 150);
        if (todo.length === 0) return;
        proc.batch = todo;
        proc.input = todo.join("\n") + "\n";
        proc.running = true;
    }

    FileView {
        id: cache
        path: Paths.cacheDir + "/wallcolors.json"
        printErrors: false   // none yet on a fresh install: built below, no warning
        atomicWrites: true
        onLoaded: {
            try { root.colors = JSON.parse(text()) || {}; } catch (e) { root.colors = {}; }
            root.loaded = true;
        }
        onLoadFailed: root.loaded = true
    }

    Timer {
        running: root.loaded && Wallpaper.files.length > 0
        interval: 20000
        onTriggered: root.ensure()
    }

    Process {
        id: proc
        property string input: ""
        property var batch: []
        command: ["setpriv", "--pdeathsig", "KILL", Quickshell.shellDir + "/scripts/wall-colors.sh"]
        stdinEnabled: true
        onStarted: {
            write(input);
            stdinEnabled = false; // EOF ends the script's read loop
        }
        stdout: StdioCollector {
            onStreamFinished: {
                const got = W.parseColorLines(text);
                // Every path of the batch gets a bucket (unreadable → gray) so the loop always
                // makes progress; entries for deleted files are pruned.
                const merged = {};
                const live = new Set(Wallpaper.files);
                for (const k in root.colors) if (live.size === 0 || live.has(k)) merged[k] = root.colors[k];
                for (const p of proc.batch) merged[p] = got[p] ?? "gray";
                root.colors = merged;
                cache.setText(JSON.stringify(merged));
            }
        }
        onExited: code => {
            stdinEnabled = true;
            // Continue with the next batch unless the script itself failed (then once more when asked meanwhile).
            const again = W.colorsNext(code, root.pending);
            root.pending = false;
            if (again) next.start();
        }
    }
    Timer { id: next; interval: 500; onTriggered: root.startBatch() }
}
