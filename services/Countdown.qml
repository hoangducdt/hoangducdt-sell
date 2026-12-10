pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/proc.js" as Proc
import "../lib/pomodoro.js" as Pomo

// One countdown timer (end-timestamp based, survives suspend); notifies when it ends. Pomodoro (5.45):
// the same timer running focus / break phases one after another (lib/pomodoro.js).
Singleton {
    id: root

    property int total: 0
    property int remaining: 0
    property bool running: false
    property real endsAt: 0
    property string label: I18n.tr("Hẹn giờ")

    property var pomo: null              // { phase, round } while a Pomodoro runs
    readonly property var pomoCfg: Pomo.settings(Config.get("timer.pomodoro", ({})))
    function pomoLabel(s: var): string {
        return s.phase === "focus" ? I18n.tr("Tập trung %1/%2").arg(s.round).arg(pomoCfg.every)
             : s.phase === "long" ? I18n.tr("Nghỉ dài") : I18n.tr("Nghỉ ngắn");
    }
    function startPomodoro(): void { runPhase(Pomo.first()); }
    function runPhase(s: var): void {
        pomo = s;
        total = remaining = Pomo.seconds(s, pomoCfg);
        label = "🍅 " + pomoLabel(s);
        endsAt = Date.now() + total * 1000;
        running = true;
    }
    function start(seconds: int, name: string): void {
        if (!(seconds > 0)) return;
        pomo = null;
        total = remaining = seconds;
        label = name || I18n.tr("Hẹn giờ");
        endsAt = Date.now() + seconds * 1000;
        running = true;
    }
    function pause(): void { running = false; }
    function resume(): void {
        if (remaining <= 0) return;
        endsAt = Date.now() + remaining * 1000;
        running = true;
    }
    function stop(): void { running = false; remaining = 0; total = 0; pomo = null; }
    function fmt(s: int): string {
        const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
        const p = n => (n < 10 ? "0" : "") + n;
        return (h > 0 ? h + ":" + p(m) : m) + ":" + p(x);
    }

    Timer {
        interval: 250
        repeat: true
        running: root.running
        onTriggered: {
            root.remaining = Math.max(0, Math.ceil((root.endsAt - Date.now()) / 1000));
            if (root.remaining <= 0 && root.pomo) {
                // a Pomodoro phase ended: say so, the next one starts by itself
                const done = root.label, nxt = Pomo.next(root.pomo, root.pomoCfg);
                Quickshell.execDetached(Proc.notifyArgv(done, I18n.tr("Tiếp theo: %1").arg(root.pomoLabel(nxt)), { urgency: "critical" }));
                root.runPhase(nxt);
            } else if (root.remaining <= 0) {
                root.stop();
                // notify-send arrives through our notification server, which plays the sound.
                Quickshell.execDetached(Proc.notifyArgv("⏰ " + root.label, I18n.tr("Hết giờ!"), { urgency: "critical" }));
            }
        }
    }
}
