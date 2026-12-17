pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/kbdlight.js" as K

// Keyboard backlight (5.47): found once at start (/sys/class/leds/*kbd_backlight*), set with
// brightnessctl on the backlight keys (niri/sell.kdl → qs ipc call kbdlight up|down), shown in the OSD.
// Nothing runs while it is not used.
Singleton {
    id: root
    property var devs: []
    readonly property bool available: devs.length > 0

    function step(delta: int): void {
        if (!available) return;
        const d = devs[0], lv = K.stepLevel(d.cur, d.max, delta);
        Quickshell.execDetached(K.setArgv(d.name, lv));
        devs = [Object.assign({}, d, { cur: lv })].concat(devs.slice(1));
        ShellState.osdLevel("keyboard", "", I18n.tr("Đèn bàn phím"), lv / d.max);
    }
    // 6.93: a level from the bar's slider (no OSD: the slider shows it)
    function set(level: int): void {
        if (!available) return;
        const d = devs[0], lv = Math.max(0, Math.min(d.max, level));
        if (lv === d.cur) return;
        Quickshell.execDetached(K.setArgv(d.name, lv));
        devs = [Object.assign({}, d, { cur: lv })].concat(devs.slice(1));
    }
    // read again before a step: the firmware (Fn key) may have changed it meanwhile
    function press(delta: int): void { pending = delta; if (!lister.running) lister.running = true; }
    property int pending: 0

    Process {
        id: lister
        running: true
        command: ["sh", "-c", K.LIST_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                root.devs = K.parse(text);
                if (root.pending !== 0) { const p = root.pending; root.pending = 0; root.step(p); }
            }
        }
    }
}
