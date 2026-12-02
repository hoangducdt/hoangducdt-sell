pragma Singleton
import QtQuick
import Quickshell

// One countdown timer (end-timestamp based, survives suspend); notifies when it ends.
Singleton {
    id: root

    property int total: 0
    property int remaining: 0
    property bool running: false
    property real endsAt: 0
    property string label: I18n.tr("Hẹn giờ")

    function start(seconds: int, name: string): void {
        if (!(seconds > 0)) return;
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
    function stop(): void { running = false; remaining = 0; total = 0; }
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
            if (root.remaining <= 0) {
                root.stop();
                // notify-send arrives through our notification server, which plays the sound.
                Quickshell.execDetached(["notify-send", "-a", "sell", "-u", "critical", "⏰ " + root.label, I18n.tr("Hết giờ!")]);
            }
        }
    }
}
