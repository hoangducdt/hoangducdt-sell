pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/proc.js" as Proc
import "../lib/powertimer.js" as P

Singleton {
    id: root

    readonly property var actions: P.ACTIONS
    readonly property var presets: P.PRESETS
    property var plan: null
    property int remaining: 0
    property bool warned: false
    property bool loaded: false
    readonly property bool active: plan !== null
    readonly property bool paused: plan?.paused === true
    readonly property var current: plan ? actions.find(a => a.id === plan.action) ?? null : null

    function labelOf(id: string): string { const a = actions.find(x => x.id === id); return a ? I18n.tr(a.label) : id; }
    function set(action: string, minutes: real): bool {
        const p = P.plan(action, minutes, Date.now());
        if (!p) return false;
        plan = p;
        warned = false;
        remaining = p.total;
        save();
        notify("normal", I18n.tr("Đã hẹn giờ: ") + labelOf(action), I18n.tr("Sau ") + Countdown.fmt(p.total) + I18n.tr(" — huỷ trong Công cụ nhanh → Hẹn giờ nguồn"));
        return true;
    }
    function pause(): void {
        if (!plan || plan.paused) return;
        plan = P.pause(plan, Date.now());
        remaining = plan.left;
        save();
    }
    function resume(): void {
        if (!plan || !plan.paused) return;
        plan = P.resume(plan, Date.now());
        save();
    }
    function cancel(): void {
        if (!plan) return;
        const a = plan.action;
        plan = null;
        remaining = 0;
        save();
        notify("low", I18n.tr("Đã huỷ hẹn giờ: ") + labelOf(a), "");
    }
    function notify(urgency: string, title: string, body: string): void {
        Quickshell.execDetached(Proc.notifyArgv(title, body, { urgency: urgency, icon: "alarm" }));
    }
    function save(): void {
        if (loaded) file.setText(JSON.stringify(plan ?? {}) + "\n");
    }

    Timer {
        interval: 1000
        repeat: true
        triggeredOnStart: true
        running: root.plan !== null
        onTriggered: {
            const r = P.step(root.plan, Date.now(), root.warned);
            if (!r) return;
            root.remaining = r.remaining;
            if (r.endsAt) { root.plan = Object.assign({}, root.plan, { endsAt: r.endsAt }); root.save(); }
            if (r.warn) {
                root.warned = true;
                root.notify("critical", root.labelOf(root.plan.action) + I18n.tr(" sau 1 phút"), I18n.tr("Lưu công việc. Huỷ: Công cụ nhanh → Hẹn giờ nguồn"));
            }
            if (r.missed) {
                const a = root.plan.action;
                root.plan = null; root.save();
                root.notify("normal", I18n.tr("Bỏ qua hẹn giờ: ") + root.labelOf(a), I18n.tr("Đã quá giờ hẹn hơn 5 phút (máy ngủ hoặc shell tắt)"));
            } else if (r.fire) {
                const a = root.plan.action;
                root.plan = null; root.save();
                const cmd = P.command(a);
                if (cmd) Quickshell.execDetached(cmd);
                else ShellState.lock();
            }
        }
    }

    FileView {
        id: file
        path: Paths.stateDir + "/power-timer.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            try { root.plan = P.restore(JSON.parse(text())); } catch (e) { root.plan = null; }
            root.loaded = true;
        }
        onLoadFailed: root.loaded = true
    }
}
