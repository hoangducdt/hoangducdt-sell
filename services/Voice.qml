pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/ai.js" as AiLib

Singleton {
    id: root

    readonly property string engine: Config.get("ai.voice.engine", "local")
    readonly property string lang: Config.get("ai.voice.lang", "auto")
    readonly property string modelName: Config.get("ai.voice.model", "base")
    readonly property string modelDir: Paths.dataHome + "/hoangducdt/whisper"
    readonly property string modelFile: modelDir + "/ggml-" + modelName + ".bin"
    readonly property string wav: Paths.runtimeDir + "/hoangducdt-voice.wav"

    property string state: "idle"
    property string error: ""
    property real level: 0
    property var levels: []
    property bool noMic: false
    property bool hasWhisper: false
    property bool hasModel: false
    property bool hasKey: false
    property string owner: "chat"
    property bool dropped: false
    signal transcribed(string text)
    signal dictated(string text)
    signal checked()

    function toggle(): void { state === "recording" ? stop() : start(); }
    function start(): void {
        if (!Ai.enabled) return;
        begin("chat");
    }
    function dictate(): void { if (engine === "local" || Ai.enabled) begin("dictation"); }
    function begin(who: string): void {
        if (state !== "idle" || clean.running) return;
        owner = who;
        dropped = false;
        error = "";
        rec.exitedOk = false;
        clean.running = true;
    }
    function stop(): void {
        if (state !== "recording") return;
        rec.signal(2);
    }
    function cancel(): void {
        if (state !== "recording" && state !== "transcribing" && !clean.running) return;
        dropped = true;
        if (rec.running) rec.signal(2);
        if (stt.running) stt.signal(15);
    }
    function check(): void { probe.running = true; }
    function download(): void {
        if (state !== "idle") return;
        state = "downloading";
        dl.running = true;
    }

    Component.onCompleted: check()
    onModelNameChanged: check()
    onEngineChanged: check()

    Process {
        id: probe
        command: ["sh", "-c", 'command -v whisper-cli >/dev/null || command -v whisper-cpp >/dev/null && echo bin; [ -f "$1" ] && echo model; [ "$2" = openai ] && secret-tool lookup service sell-ai provider openai >/dev/null 2>&1 && echo key; :', "sh", root.modelFile, root.engine]
        stdout: StdioCollector { onStreamFinished: { root.hasWhisper = text.indexOf("bin") >= 0; root.hasModel = text.indexOf("model") >= 0; root.hasKey = text.indexOf("key") >= 0; } }
        onExited: root.checked()
    }
    Process {
        id: clean
        command: ["rm", "-f", root.wav]
        onExited: { if (root.dropped) return; rec.running = true; root.state = "recording"; }
    }
    Process {
        id: rec
        property bool exitedOk: false
        command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/voice-rec.py", root.wav])
        stdout: SplitParser {
            onRead: l => {
                if (l === "nomic") { root.noMic = true; return; }
                if (!l.startsWith("L ")) return;
                const v = parseFloat(l.slice(2));
                root.level = isFinite(v) ? v : 0;
                root.levels = root.levels.concat([root.level]).slice(-48);
            }
        }
        onRunningChanged: {
            if (running) { root.noMic = false; root.levels = []; root.level = 0; }
            else if (!exitedOk && root.state === "recording") { root.state = "idle"; root.error = I18n.tr("Không ghi âm được (cần pw-record / PipeWire)"); }
        }
        onExited: code => {
            exitedOk = true;
            root.level = 0;
            if (root.state !== "recording") return;
            if (root.dropped) { root.state = "idle"; Quickshell.execDetached(["rm", "-f", root.wav]); return; }
            if (code === 4) { root.state = "idle"; root.error = I18n.tr("Thiếu pw-record (gói pipewire-audio)"); return; }
            if (code === 3 || root.noMic) { root.state = "idle"; root.error = I18n.tr("Không tìm thấy micro — cắm micro hoặc chọn nguồn thu ở Cài đặt → Âm thanh"); return; }
            if (code !== 0 && code !== 130 && code !== 2) { root.state = "idle"; root.error = I18n.tr("Ghi âm lỗi (") + code + ")"; return; }
            root.state = "transcribing";
            stt.command = Proc.guarded(root.engine === "openai"
                ? [Quickshell.shellDir + "/scripts/stt.sh", "openai", root.wav, root.lang]
                : [Quickshell.shellDir + "/scripts/stt.sh", "local", root.wav, root.lang, root.modelFile]);
            stt.running = true;
        }
    }
    Process {
        id: stt
        stdout: StdioCollector { id: sttOut }
        stderr: StdioCollector { id: sttErr }
        property bool exitedOk: false
        onRunningChanged: if (running) exitedOk = false; else if (!exitedOk && root.state === "transcribing") { root.state = "idle"; root.error = I18n.tr("Không chạy được trình nhận giọng nói"); }
        onExited: code => {
            exitedOk = true;
            root.state = "idle";
            if (root.dropped) return;
            const t = sttOut.text.replace(/\[(BLANK_AUDIO|MUSIC|NOISE|SILENCE)\]|\((tiếng ồn|im lặng)\)/gi, "").trim();
            if (code === 0 && t) { if (root.owner === "dictation") root.dictated(t); else root.transcribed(t); }
            else root.error = sttErr.text.trim() || (code === 0 ? I18n.tr("Không nghe rõ") : I18n.tr("Lỗi nhận giọng nói (") + code + ")");
        }
    }
    Process {
        id: dl
        command: ["sh", "-c", 'mkdir -p "$1" && curl -fL --retry 2 -o "$2.part" "$3" && echo "$4  $2.part" | sha256sum -c --quiet - && mv "$2.part" "$2" || { rm -f "$2.part"; exit 9; }', "sh",
            root.modelDir, root.modelFile, AiLib.whisperUrl(root.modelName), AiLib.WHISPER.sha256[root.modelName] ?? "none"]
        onExited: code => { root.state = "idle"; if (code !== 0) root.error = I18n.tr("Tải model lỗi (") + code + ")"; root.check(); }
    }
}
