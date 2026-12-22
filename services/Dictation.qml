pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/dictation.js" as D
import "../lib/binds.js" as Binds
import "../lib/kdl.js" as Kdl
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property string phase: "idle"
    property int target: -1
    property string message: ""
    property bool needsSetup: false
    readonly property string to: Config.get("ai.voice.dictateTo", "type")
    readonly property bool listening: phase === "listening"
    readonly property bool shown: phase !== "idle" || message !== ""
    readonly property string key: D.keyOf(Binds.listBinds(NiriConf.shellBinds.text, Kdl.parse))

    function toggle(): void {
        if (phase === "idle") start();
        else if (phase === "listening") stop();
        else cancel();
    }
    function start(): void {
        if (phase !== "idle" || ShellState.locked || Polkit.active) return;
        forget();
        message = "";
        needsSetup = false;
        if (Voice.state !== "idle") { say(I18n.tr("Micro đang được dùng cho việc nhận giọng nói khác")); return; }
        target = Niri.focusedWindow?.id ?? -1;
        phase = "checking";
        Osk.check();
        Voice.check();
    }
    function stop(): void { if (phase === "listening") Voice.stop(); }
    function cancel(): void {
        if (phase === "idle") return;
        phase = "idle";
        forget();
        Voice.cancel();
    }
    function forget(): void {
        focusBack.stop();
        settle.stop();
        focusBack.raw = "";
        focusBack.tries = 0;
    }
    function say(text: string): void { message = text; }
    function dismiss(): void { message = ""; needsSetup = false; }
    function openSettings(): void {
        dismiss();
        ShellState.settingsPage = "Trợ lý AI";
        ShellState.settingsOpen = true;
    }

    function deliver(raw: string): void {
        if (target >= 0 && !Niri.focusedWindow && focusBack.tries < 5) { focusBack.raw = raw; focusBack.tries++; focusBack.restart(); return; }
        focusBack.tries = 0;
        const text = D.clean(raw);
        const p = D.plan({ text: text, target: target, focused: Niri.focusedWindow?.id ?? -1, locked: ShellState.locked, polkit: Polkit.active,
                           panel: ShellState.openPanel !== "" || ShellState.settingsOpen, wtype: Osk.available, to: to });
        phase = "idle";
        if (p.how === "none") { say(I18n.tr("Không nghe rõ")); return; }
        if (p.how === "copy") { copy(text, p.why); return; }
        typer.text = text;
        typer.command = Proc.run(D.typeArgv(text));
        typer.running = true;
    }
    Timer {
        id: focusBack
        property string raw: ""
        property int tries: 0
        interval: 100
        onTriggered: {
            const t = raw;
            raw = "";
            if (root.phase !== "idle") root.deliver(t); else tries = 0;
        }
    }
    function copy(text: string, why: string): void {
        Clipboard.copyText(text);
        say(I18n.tr(D.WHY[why]));
    }

    Process {
        id: typer
        property string text: ""
        property bool ended: false
        onRunningChanged: {
            if (running) { ended = false; return; }
            if (!ended) root.copy(text, "failed");
            text = "";
        }
        onExited: code => { ended = true; if (code !== 0) root.copy(text, "failed"); }
    }

    Connections {
        target: Voice
        function onChecked(): void {
            if (root.phase !== "checking") return;
            const p = D.problem({ engine: Voice.engine, aiOn: Ai.enabled, hasWhisper: Voice.hasWhisper, hasModel: Voice.hasModel, hasKey: Voice.hasKey });
            if (p) { root.phase = "idle"; root.needsSetup = true; root.say(I18n.tr(D.PROBLEMS[p])); return; }
            root.phase = "starting";
            Voice.dictate();
        }
        function onStateChanged(): void {
            if (root.phase === "idle" || root.phase === "checking" || Voice.owner !== "dictation") return;
            if (Voice.state === "recording") root.phase = "listening";
            else if (Voice.state === "transcribing") root.phase = "transcribing";
            else if (Voice.state === "idle") settle.restart();
        }
        function onDictated(text: string): void { if (root.phase !== "idle") root.deliver(text); }
    }
    Timer {
        id: settle
        interval: 50
        onTriggered: {
            if (root.phase === "idle" || Voice.state !== "idle" || focusBack.running) return;
            root.phase = "idle";
            root.say(Voice.error || I18n.tr("Không nghe rõ"));
        }
    }
    Timer { interval: D.MAX_SECONDS * 1000; running: root.listening; onTriggered: root.stop() }
    Timer { interval: 6000; running: root.message !== "" && !ShellState.locked; onTriggered: root.dismiss() }
    readonly property bool blocked: ShellState.locked || Polkit.active
    onBlockedChanged: { const w = blocked ? D.whenBlocked(phase) : ""; if (w === "stop") stop(); else if (w === "cancel") cancel(); }
}
