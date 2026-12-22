pragma Singleton
import QtQuick
import Quickshell
import qs.config
import qs.components
import "../lib/breaks.js" as B
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property var cfg: B.settings(Config.get("breaks", ({})))
    readonly property bool on: B.KINDS.some(k => cfg[k] > 0)
    property var last: B.afterBreak(Date.now())
    readonly property bool overlay: Config.get("breaks.overlay", false) === true
    property var showing: []
    property real until: 0
    readonly property bool active: until > 0
    readonly property var texts: ({
        eyes: [I18n.tr("Nghỉ mắt"), I18n.tr("Nhìn ra xa khoảng 6 m trong %1 giây.").arg(B.overlaySeconds(["eyes"], Config.get("breaks.seconds", ({}))))],
        stand: [I18n.tr("Đứng dậy vận động"), I18n.tr("Đứng lên, duỗi người vài phút.")],
        water: [I18n.tr("Uống nước"), I18n.tr("Uống một cốc nước.")]
    })
    function start(kinds: var): void {
        const secs = B.overlaySeconds(kinds, Config.get("breaks.seconds", ({})));
        if (!secs) return;
        root.showing = kinds;
        root.until = Date.now() + secs * 1000;
    }
    function finish(): void { root.until = 0; root.showing = []; }
    function later(): void { root.last = B.postpone(root.last, root.showing, Date.now(), 5, root.cfg); root.finish(); }
    Timer {
        running: root.active
        interval: Math.max(0, root.until - Date.now())
        onTriggered: root.finish()
    }

    IdleWatch {
        enabled: root.on
        timeout: B.IDLE_BREAK
        respectInhibitors: false
        onIsIdleChanged: if (!isIdle) root.last = B.afterBreak(Date.now())
    }
    Timer {
        interval: 60000
        repeat: true
        running: root.on && !ShellState.locked
        onRunningChanged: if (running) root.last = B.afterBreak(Date.now())
        onTriggered: {
            const now = Date.now(), kinds = B.due(root.last, now, root.cfg);
            if (!kinds.length) return;
            root.last = B.afterRemind(root.last, kinds, now);
            if (root.overlay && !Niri.fullscreen) { root.start(kinds); return; }
            for (const k of kinds) Quickshell.execDetached(Proc.notifyArgv(root.texts[k][0], root.texts[k][1], { icon: "preferences-desktop-accessibility" }));
        }
    }
}
