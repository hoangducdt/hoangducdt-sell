pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/recordings.js" as Rec
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var probe: ({ gsr: false, wf: false, slurp: false, videos: "", capture: "" })
    readonly property var pick: Rec.pickTool(probe)
    readonly property string tool: pick.tool
    readonly property bool viaPortal: pick.portal
    readonly property bool replayAvailable: probe.gsr && probe.capture !== ""
    readonly property string portalToken: Paths.stateDir + "/gsr-portal-token"
    property string videosDir: Paths.home + "/Videos"
    readonly property bool available: tool !== ""
    readonly property bool canRegion: available && probe.slurp
    readonly property bool recording: proc.running
    property real startedAt: 0
    property string lastFile: ""
    readonly property bool canPause: Rec.canPause(tool) && armed
    property bool armed: false
    property bool paused: false
    property real pausedAt: 0
    property real pausedMs: 0
    property bool discarding: false
    function elapsedMs(): real { return armed ? Rec.elapsedMs({ startedAt: startedAt, pausedMs: pausedMs, pausedAt: pausedAt, now: Date.now() }) : 0; }

    function start(mode: string): void {
        if (!available || recording) return;
        if (mode === "region" && !canRegion) { Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Chưa cài %1").arg("slurp"))); return; }
        const dir = root.videosDir + "/Recordings";
        lastFile = dir + "/rec-" + Qt.formatDateTime(new Date(), "yyyyMMdd-HHmmss") + ".mp4";
        const script = 'trap "" USR2; mkdir -p "$1" || exit 1; '
            + 'out=$(' + Proc.FOCUSED_OUTPUT_SH + '); '
            + 'if [ "$5" = portal ]; then echo @armed; exec gpu-screen-recorder -w portal -restore-portal-session yes -portal-session-token-filepath "$6" -f 60 -o "$2"; fi; '
            + 'if [ "$4" = wf-recorder ]; then '
            + '  if [ "$3" = region ]; then geo=$(slurp) || exit 1; echo @armed; exec wf-recorder -g "$geo" -f "$2"; '
            + '  else echo @armed; exec wf-recorder ${out:+-o "$out"} -f "$2"; fi; '
            + 'else '
            + '  if [ "$3" = region ]; then geo=$(slurp -f "%wx%h+%x+%y") || exit 1; echo @armed; exec gpu-screen-recorder -w region -region "$geo" -f 60 -o "$2"; '
            + '  else echo @armed; exec gpu-screen-recorder -w "${out:-screen}" -f 60 -o "$2"; fi; '
            + 'fi';
        proc.command = Proc.guarded(["sh", "-c", script, "sh", dir, lastFile, mode, tool, viaPortal ? "portal" : "", portalToken]);
        startedAt = Date.now();
        paused = false; pausedAt = 0; pausedMs = 0; discarding = false; armed = false;
        proc.running = true;
    }
    readonly property string recordingsDir: videosDir + "/Recordings"
    property var recordings: []
    function listRecordings(): void { if (!lister.running) { lister.command = Proc.run(Rec.listArgv(recordingsDir)); lister.running = true; } }
    Process {
        id: lister
        stdout: StdioCollector { onStreamFinished: root.recordings = Rec.parse(text, 30) }
    }

    readonly property bool replayEnabled: Config.get("recorder.replay", false)
    readonly property int replaySeconds: Config.get("recorder.replaySeconds", 30)
    readonly property bool replayAudio: Config.get("recorder.replayAudio", true)
    readonly property bool replayWanted: Rec.replayWanted({ enabled: replayEnabled, tool: replayAvailable ? "gpu-screen-recorder" : "", locked: ShellState.locked, onBattery: Battery.onBattery, recording: proc.running })
    readonly property bool replaying: replayProc.running
    onReplayWantedChanged: replayWanted ? startReplay() : stopReplay()
    onReplaySecondsChanged: restartReplay()
    onReplayAudioChanged: restartReplay()
    function restartReplay(): void { if (replayProc.running) { root.replayRestart = true; stopReplay(); } }
    property bool replayRestart: false
    function startReplay(): void {
        if (replayProc.running || !replayWanted) return;
        const portal = probe.capture === "portal";
        const argv = Rec.replayArgv({ seconds: replaySeconds, audio: replayAudio, output: "", dir: recordingsDir, portal: portal, token: portalToken });
        replayProc.command = Proc.guarded(["bash", "-c", 'mkdir -p -- "$1" || exit 1; p=$2; shift 2; a=("$@"); if [ "$p" != portal ]; then o=$(' + Proc.FOCUSED_OUTPUT_SH + '); [ -n "$o" ] && a[2]=$o; fi; exec "${a[@]}"', "bash", recordingsDir, portal ? "portal" : ""].concat(argv));
        replayProc.running = true;
    }
    function stopReplay(): void { if (replayProc.running) { replayStopping = true; replayProc.signal(2); } }
    property bool replayStopping: false
    property real replaySavedAt: 0
    function saveReplay(): void {
        if (!replayProc.running) return;
        replayProc.signal(10);
        replaySavedAt = Date.now() - 1000;
        replayCheck.tries = 0;
        replayCheck.restart();
    }
    Process {
        id: replayProc
        stderr: StdioCollector { id: replayErr }
        onExited: code => {
            const note = Rec.replayEndNote({ stopping: root.replayStopping, restarting: root.replayRestart, code: code, stderr: replayErr.text });
            root.replayStopping = false;
            if (note !== null) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Ghi lại liên tục đã dừng"), note || I18n.tr("Trình ghi màn hình thoát ngay khi chạy")));
            if (root.replayRestart) { root.replayRestart = false; Qt.callLater(root.startReplay); }
        }
    }
    Timer {
        id: replayCheck
        property int tries: 0
        interval: 1500
        onTriggered: { if (!replayFind.running) { replayFind.command = Proc.run(Rec.listArgv(root.recordingsDir)); replayFind.running = true; } }
    }
    Process {
        id: replayFind
        stdout: StdioCollector {
            onStreamFinished: {
                const r = Rec.newestReplay(Rec.parse(text, 0), root.replaySavedAt);
                if (r) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã lưu đoạn vừa qua"), r.path));
                else if (++replayCheck.tries < 4) replayCheck.restart();
                else Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không lưu được đoạn vừa qua"), root.recordingsDir));
            }
        }
    }

    function stop(): void { if (proc.running) proc.signal(2); }
    function toggle(mode: string): void { recording ? stop() : start(mode || "screen"); }
    function setPaused(on: bool): void {
        if (!recording || !canPause || paused === on) return;
        proc.signal(12);
        if (on) pausedAt = Date.now();
        else { pausedMs += Date.now() - pausedAt; pausedAt = 0; }
        paused = on;
    }
    function togglePause(): void { setPaused(!paused); }
    function discard(): void { if (proc.running) { discarding = true; proc.signal(2); } }

    Process {
        id: proc
        stdout: SplitParser { onRead: line => { if (line === "@armed") { root.armed = true; root.startedAt = Date.now(); } } }
        onExited: code => {
            const act = Rec.endAction({ discard: root.discarding, armed: root.armed, ranMs: Date.now() - root.startedAt, code: code });
            root.paused = false; root.pausedAt = 0; root.discarding = false; root.armed = false;
            if (act === "discard") {
                Quickshell.execDetached(["rm", "-f", "--", root.lastFile]);
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã huỷ bản ghi màn hình"), ""));
            } else if (act === "saved")
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã lưu bản ghi màn hình"), root.lastFile));
            else if (act === "failed")
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Quay màn hình đã dừng vì lỗi (mã %1)").arg(code), I18n.tr("Phần đã quay, nếu có: %1").arg(root.lastFile)));
        }
    }
    Process {
        running: true
        command: ["sh", "-c", 'g=$(command -v gpu-screen-recorder); echo "gsr=$g"; echo "wf=$(command -v wf-recorder)"; echo "slurp=$(command -v slurp)"; '
            + 'echo "videos=$(xdg-user-dir VIDEOS 2>/dev/null)"; '
            + '[ -n "$g" ] && timeout 10 gpu-screen-recorder --list-capture-options 2>/dev/null | sed "s/^/cap=/"; true']
        stdout: StdioCollector { onStreamFinished: { const p = Rec.parseProbe(text); root.probe = p; if (p.videos) root.videosDir = p.videos; } }
    }
}
