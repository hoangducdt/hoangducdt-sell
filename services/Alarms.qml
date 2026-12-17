pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/alarms.js" as A
import "../lib/proc.js" as Proc

// Alarms (6.14): a clock time, repeated on chosen weekdays (none = once; it turns itself off after
// ringing). Ringing = a critical notification with "Snooze 5 min" / "Stop", and the "alarm" sound
// (Settings → Sound; 6.14.1) again every 4 s until it is answered, at most a minute; a ring missed
// while the machine slept still comes, up to 30 min late (lib/alarms.js due).
Singleton {
    id: root

    readonly property var list: A.normalize(Config.get("alarms", []))
    readonly property bool anyOn: list.some(a => a.on) || snoozed.length > 0
    property var snoozed: []          // [{ label, at }] (this session)
    property real now: Date.now()
    readonly property var next: A.upcoming(list, now)
    property real ringSince: 0        // 6.14.1: the alarm sound repeats until a ring is answered (≤ 1 min)
    function startRing(title: string): void {
        ring.createObject(root, { title: title });
        ringSince = Date.now();
        Sounds.ring("alarm");
    }
    Timer {
        interval: A.RING_EVERY
        repeat: true
        running: root.ringSince > 0
        onTriggered: { if (A.ringing(root.ringSince, Date.now())) Sounds.ring("alarm"); else root.ringSince = 0; }
    }
    property real checkedAt: Date.now()   // rings before this (shell start, timer start) are not rung late

    function save(l: var): void { Config.set("alarms", A.normalize(l)); }
    function add(time: string, days: var, label: string): void {
        save(list.concat([{ id: String(Date.now()), time: time, days: days, on: true, label: label }]));
    }
    function remove(id: string): void { save(list.filter(a => a.id !== id)); }
    function setOn(id: string, on: bool): void { save(list.map(a => a.id === id ? Object.assign({}, a, { on: on }) : a)); }

    Timer {
        interval: 10000
        repeat: true
        running: root.anyOn
        // (stopped meanwhile: nothing was waiting — an alarm added for a time just gone is for tomorrow)
        onRunningChanged: if (running) root.checkedAt = Date.now()
        onTriggered: {
            const t = Date.now();
            root.now = t;
            const rang = A.due(root.list, root.checkedAt, t);
            root.checkedAt = t;
            for (const a of rang) root.startRing(a.label || I18n.tr("Báo thức") + " " + a.time);
            if (rang.some(a => !a.days.length)) root.save(A.afterFire(root.list, rang.map(a => a.id)));
            const late = root.snoozed.filter(s => s.at <= t);
            if (late.length) {
                root.snoozed = root.snoozed.filter(s => s.at > t);
                for (const s of late) root.startRing(s.label);
            }
        }
    }
    Component {
        id: ring
        Process {
            id: rp
            property string title: ""
            running: true
            command: Proc.run(Proc.notifyArgv("⏰ " + rp.title, Qt.formatTime(new Date(), "hh:mm"),
                { urgency: "critical", icon: "alarm-symbolic", actions: ["snooze=" + I18n.tr("Báo lại 5 phút"), "stop=" + I18n.tr("Tắt")] }))
            stdout: StdioCollector {
                onStreamFinished: {
                    root.ringSince = 0;   // answered (or dismissed): the sound stops
                    if (text.trim() === "snooze") root.snoozed = root.snoozed.concat([{ label: rp.title, at: Date.now() + 5 * 60000 }]);
                    rp.destroy();
                }
            }
        }
    }
}
