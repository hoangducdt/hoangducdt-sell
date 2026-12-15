pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/recordings.js" as Rec
import "../lib/proc.js" as Proc

// Screen recording with gpu-screen-recorder (preferred: the GPU encoder) or wf-recorder. Region via slurp.
// Replay buffer (5.42, gsr only): the last N seconds kept in RAM, saved on demand into the same folder.
// Files go to <Videos folder>/Recordings. A bar indicator shows while recording.
// Pause / resume (5.75, gsr only: SIGUSR2) and discard (stop, then the file is removed).
Singleton {
    id: root

    // what the probe below found (Rec.parseProbe) and the tool it leads to (Rec.pickTool): on an NVIDIA card under
    // Wayland gsr captures no monitor — only the portal (5.95)
    property var probe: ({ gsr: false, wf: false, videos: "", capture: "" })
    readonly property var pick: Rec.pickTool(probe)
    readonly property string tool: pick.tool          // gpu-screen-recorder | wf-recorder | ""
    readonly property bool viaPortal: pick.portal     // gsr through the portal: a screen picker the first time
    // the replay buffer needs gsr, through the portal when that is all it has
    readonly property bool replayAvailable: probe.gsr && probe.capture !== ""
    readonly property string portalToken: Paths.stateDir + "/gsr-portal-token"
    property string videosDir: Paths.home + "/Videos"
    readonly property bool available: tool !== ""
    readonly property bool recording: proc.running
    property real startedAt: 0
    property string lastFile: ""
    // pause (5.75): gsr toggles on SIGUSR2; the shell keeps the state (gsr does not report it)
    // (once the recorder itself runs: before that — slurp choosing the area — the script's trap ate the
    // signal and the state went wrong, audit 8 R1#M3)
    readonly property bool canPause: Rec.canPause(tool) && armed
    property bool armed: false    // the recorder exec'd (its script said "@armed")
    property bool paused: false
    property real pausedAt: 0     // when the pause in progress began (0 = running)
    property real pausedMs: 0     // the pauses already over
    property bool discarding: false
    function elapsedMs(): real { return armed ? Rec.elapsedMs({ startedAt: startedAt, pausedMs: pausedMs, pausedAt: pausedAt, now: Date.now() }) : 0; }   // 0 while the area is chosen

    function start(mode: string): void {   // mode: screen | region
        if (!available || recording) return;
        const dir = root.videosDir + "/Recordings";
        lastFile = dir + "/rec-" + Qt.formatDateTime(new Date(), "yyyyMMdd-HHmmss") + ".mp4";
        // $1 dir · $2 file · $3 mode · $4 tool. Arguments are built with if/else (no expansion tricks);
        // the focused output is passed so wf-recorder never prompts on multi-monitor setups.
        // trap "": a pause asked while slurp still runs does not end the script, nor the recorder before
        // it sets its own handler — an ignored signal stays ignored through the exec, a handler would not
        // (audit 9 R1-L1); gpu-screen-recorder then takes SIGUSR2 for its pause
        // $5: "portal" — gsr sees no monitor (5.95): the portal picks the screen (asked once, then restored from
        // the token file $6); a region is chosen in that picker too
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
        proc.command = Proc.guarded(["sh", "-c", script, "sh", dir, lastFile, mode, tool, viaPortal ? "portal" : "", portalToken]);   // (exec: the recorder keeps it)
        startedAt = Date.now();
        paused = false; pausedAt = 0; pausedMs = 0; discarding = false; armed = false;
        proc.running = true;
    }
    // the files already recorded (lib/recordings.js), listed when the Quick settings page opens
    readonly property string recordingsDir: videosDir + "/Recordings"
    property var recordings: []
    function listRecordings(): void { if (!lister.running) { lister.command = Proc.run(Rec.listArgv(recordingsDir)); lister.running = true; } }
    Process {
        id: lister
        stdout: StdioCollector { onStreamFinished: root.recordings = Rec.parse(text, 30) }
    }

    // ── Replay buffer (5.42): runs only while Rec.replayWanted (turned on, gsr, unlocked, on AC, no
    // normal recording) — a lock, unplugging or a recording stops it, and it comes back by itself.
    readonly property bool replayEnabled: Config.get("recorder.replay", false)
    readonly property int replaySeconds: Config.get("recorder.replaySeconds", 30)
    readonly property bool replayAudio: Config.get("recorder.replayAudio", true)
    readonly property bool replayWanted: Rec.replayWanted({ enabled: replayEnabled, tool: replayAvailable ? "gpu-screen-recorder" : "", locked: ShellState.locked, onBattery: Battery.onBattery, recording: proc.running })
    readonly property bool replaying: replayProc.running
    onReplayWantedChanged: replayWanted ? startReplay() : stopReplay()
    // a new length / audio choice: started again with it (what was kept so far is dropped)
    onReplaySecondsChanged: restartReplay()
    onReplayAudioChanged: restartReplay()
    function restartReplay(): void { if (replayProc.running) { root.replayRestart = true; stopReplay(); } }
    property bool replayRestart: false
    function startReplay(): void {
        if (replayProc.running || !replayWanted) return;
        const portal = probe.capture === "portal";
        const argv = Rec.replayArgv({ seconds: replaySeconds, audio: replayAudio, output: "", dir: recordingsDir, portal: portal, token: portalToken });
        // $1 the folder, $2 "portal" or ""; the rest the argv, whose -w (3rd word) becomes the focused output when
        // niri names one (not through the portal: the portal asks)
        replayProc.command = Proc.guarded(["bash", "-c", 'mkdir -p -- "$1" || exit 1; p=$2; shift 2; a=("$@"); if [ "$p" != portal ]; then o=$(' + Proc.FOCUSED_OUTPUT_SH + '); [ -n "$o" ] && a[2]=$o; fi; exec "${a[@]}"', "bash", recordingsDir, portal ? "portal" : ""].concat(argv));
        replayProc.running = true;
    }
    function stopReplay(): void { if (replayProc.running) { replayStopping = true; replayProc.signal(2); } }   // SIGINT: stop, nothing saved
    property bool replayStopping: false
    property real replaySavedAt: 0
    function saveReplay(): void {
        if (!replayProc.running) return;
        replayProc.signal(10);   // SIGUSR1: write the buffer to Replay_<date>.mp4
        replaySavedAt = Date.now() - 1000;
        replayCheck.tries = 0;
        replayCheck.restart();
    }
    Process {
        id: replayProc
        // an end the shell did not ask for (it could not start: NVENC out of memory…) is said, not silent
        stderr: StdioCollector { id: replayErr }
        onExited: code => {
            const note = Rec.replayEndNote({ stopping: root.replayStopping, restarting: root.replayRestart, code: code, stderr: replayErr.text });
            root.replayStopping = false;
            if (note !== null) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Ghi lại liên tục đã dừng"), note || I18n.tr("Trình ghi màn hình thoát ngay khi chạy")));
            if (root.replayRestart) { root.replayRestart = false; Qt.callLater(root.startReplay); }
        }
    }
    // the file written: looked up once it is there (gsr writes it in a moment), then a notification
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

    function stop(): void { if (proc.running) proc.signal(2); }   // SIGINT → clean finalize (paused too)
    function toggle(mode: string): void { recording ? stop() : start(mode || "screen"); }
    function setPaused(on: bool): void {
        if (!recording || !canPause || paused === on) return;
        proc.signal(12);   // SIGUSR2: pause / unpause (a toggle)
        if (on) pausedAt = Date.now();
        else { pausedMs += Date.now() - pausedAt; pausedAt = 0; }
        paused = on;
    }
    function togglePause(): void { setPaused(!paused); }
    // stop and throw the file away (it is removed once the recorder has closed it)
    function discard(): void { if (proc.running) { discarding = true; proc.signal(2); } }

    Process {
        id: proc
        // (the time counts from the recorder's start, not from choosing the area)
        stdout: SplitParser { onRead: line => { if (line === "@armed") { root.armed = true; root.startedAt = Date.now(); } } }
        onExited: code => {
            // only report a file that was actually written (Rec.endAction)
            const act = Rec.endAction({ discard: root.discarding, ranMs: Date.now() - root.startedAt, code: code });
            root.paused = false; root.pausedAt = 0; root.discarding = false; root.armed = false;
            if (act === "discard") {
                Quickshell.execDetached(["rm", "-f", "--", root.lastFile]);
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã huỷ bản ghi màn hình"), ""));
            } else if (act === "saved")
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã lưu bản ghi màn hình"), root.lastFile));
        }
    }
    Process {
        running: true
        // both tools, the user's Videos folder (xdg-user-dir, translated names included) and what gsr can capture
        // (Rec.parseProbe; the tool is chosen from it: Rec.pickTool)
        command: ["sh", "-c", 'g=$(command -v gpu-screen-recorder); echo "gsr=$g"; echo "wf=$(command -v wf-recorder)"; '
            + 'echo "videos=$(xdg-user-dir VIDEOS 2>/dev/null)"; '
            + '[ -n "$g" ] && timeout 10 gpu-screen-recorder --list-capture-options 2>/dev/null | sed "s/^/cap=/"; true']
        stdout: StdioCollector { onStreamFinished: { const p = Rec.parseProbe(text); root.probe = p; if (p.videos) root.videosDir = p.videos; } }
    }
}
