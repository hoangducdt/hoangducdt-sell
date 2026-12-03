pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/recordings.js" as Rec
import "../lib/proc.js" as Proc

// Screen recording with wf-recorder (preferred) or gpu-screen-recorder. Region via slurp.
// Files go to <Videos folder>/Recordings. A bar indicator shows while recording.
Singleton {
    id: root

    property string tool: ""            // gpu-screen-recorder | wf-recorder | ""
    property string videosDir: Paths.home + "/Videos"
    readonly property bool available: tool !== ""
    readonly property bool recording: proc.running
    property real startedAt: 0
    property string lastFile: ""

    function start(mode: string): void {   // mode: screen | region
        if (!available || recording) return;
        const dir = root.videosDir + "/Recordings";
        lastFile = dir + "/rec-" + Qt.formatDateTime(new Date(), "yyyyMMdd-HHmmss") + ".mp4";
        // $1 dir · $2 file · $3 mode · $4 tool. Arguments are built with if/else (no expansion tricks);
        // the focused output is passed so wf-recorder never prompts on multi-monitor setups.
        const script = 'mkdir -p "$1" || exit 1; '
            + 'out=$(niri msg --json focused-output 2>/dev/null | sed -n \'s/.*"name": *"\\([^"]*\\)".*/\\1/p\' | head -1); '
            + 'if [ "$4" = wf-recorder ]; then '
            + '  if [ "$3" = region ]; then geo=$(slurp) || exit 1; exec wf-recorder -g "$geo" -f "$2"; '
            + '  else exec wf-recorder ${out:+-o "$out"} -f "$2"; fi; '
            + 'else '
            + '  if [ "$3" = region ]; then geo=$(slurp -f "%wx%h+%x+%y") || exit 1; exec gpu-screen-recorder -w region -region "$geo" -f 60 -o "$2"; '
            + '  else exec gpu-screen-recorder -w "${out:-screen}" -f 60 -o "$2"; fi; '
            + 'fi';
        proc.command = Proc.guarded(["sh", "-c", script, "sh", dir, lastFile, mode, tool]);   // (exec: the recorder keeps it)
        startedAt = Date.now();
        proc.running = true;
    }
    // the files already recorded (lib/recordings.js), listed when the Quick settings page opens
    readonly property string recordingsDir: videosDir + "/Recordings"
    property var recordings: []
    function listRecordings(): void { if (!lister.running) { lister.command = Rec.listArgv(recordingsDir); lister.running = true; } }
    Process {
        id: lister
        stdout: StdioCollector { onStreamFinished: root.recordings = Rec.parse(text, 30) }
    }

    function stop(): void { if (proc.running) proc.signal(2); }   // SIGINT → clean finalize
    function toggle(mode: string): void { recording ? stop() : start(mode || "screen"); }

    Process {
        id: proc
        onExited: code => {
            // SIGINT stop → wf-recorder exits 0/130; only report a file that was actually written.
            if (Date.now() - root.startedAt > 1500 && (code === 0 || code === 130 || code === 2))
                Quickshell.execDetached(["notify-send", "-a", "sell", I18n.tr("Đã lưu bản ghi màn hình"), root.lastFile]);
        }
    }
    Process {
        running: true
        // gpu-screen-recorder first (the GPU's encoder); wf-recorder (CPU x264) only without it.
        // Second line: the user's Videos folder (xdg-user-dir), translated names included
        command: ["sh", "-c", "command -v gpu-screen-recorder || command -v wf-recorder; xdg-user-dir VIDEOS 2>/dev/null"]
        stdout: StdioCollector { onStreamFinished: { const l = text.trim().split("\n"); root.tool = (l[0] ?? "").split("/").pop(); if (l[1]) root.videosDir = l[1]; } }
    }
}
