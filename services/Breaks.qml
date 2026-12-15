pragma Singleton
import QtQuick
import Quickshell
import qs.config
import qs.components
import "../lib/breaks.js" as B
import "../lib/proc.js" as Proc

// Break reminders (6.21): rest the eyes (20-20-20), stand up, drink water — each every N minutes of
// time at the computer (Settings → Notifications & power). 5 minutes without input count as a break
// and start every count again; nothing runs while all are off or the screen is locked.
Singleton {
    id: root

    readonly property var cfg: B.settings(Config.get("breaks", ({})))
    readonly property bool on: B.KINDS.some(k => cfg[k] > 0)
    property var last: B.afterBreak(Date.now())

    IdleWatch {
        enabled: root.on
        timeout: B.IDLE_BREAK
        respectInhibitors: false
        onIsIdleChanged: if (!isIdle) root.last = B.afterBreak(Date.now())   // back from a break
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
            const text = {
                eyes: [I18n.tr("Nghỉ mắt"), I18n.tr("Nhìn ra xa khoảng 6 m trong 20 giây.")],
                stand: [I18n.tr("Đứng dậy vận động"), I18n.tr("Đứng lên, duỗi người vài phút.")],
                water: [I18n.tr("Uống nước"), I18n.tr("Uống một cốc nước.")]
            };
            for (const k of kinds) Quickshell.execDetached(Proc.notifyArgv(text[k][0], text[k][1], { icon: "preferences-desktop-accessibility" }));
        }
    }
}
