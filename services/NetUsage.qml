pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/netusage.js" as N
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool on: Config.get("network.usage", true) === true
    readonly property int limitGB: Config.get("network.usageLimitGB", 0)
    property var state: N.empty()
    property bool loaded: false
    property double now: Date.now()
    property double pending: 0
    property double savedAt: Date.now()
    readonly property var today: N.totals(state.days, N.dayKey(now))
    readonly property var month: N.totals(state.days, N.monthKey(now))
    readonly property bool hasData: Object.keys(state.days).length > 0

    function recent(n: int): var { return N.recent(state.days, now, n); }
    function sample(): void { if (on && loaded && !reader.running) reader.running = true; }
    function save(): void {
        store.setText(JSON.stringify(state));
        pending = 0;
        savedAt = Date.now();
    }
    function take(text: string): void {
        if (!on) return;
        now = Date.now();
        const first = !state.last;
        const r = N.apply(state, N.parseSample(text), now, Hotspot.active ? [Hotspot.ifname] : []);
        state = r.state;
        pending += r.added;
        const told = checkLimit();
        if (told || (first && state.last) || N.due(pending, now - savedAt)) save();
    }
    function checkLimit(): bool {
        const sum = month.rx + month.tx, r = N.limitStep(state.warned, N.monthKey(now), sum, limitGB);
        if (!r.level) return false;
        state = Object.assign({}, state, { warned: r.warned });
        Quickshell.execDetached(Proc.notifyArgv(
            r.level === 100 ? I18n.tr("Hết giới hạn dữ liệu tháng này") : I18n.tr("Sắp hết dữ liệu tháng này"),
            I18n.tr("Đã dùng %1 trên %2").arg(N.human(sum)).arg(limitGB + " GB"),
            { urgency: r.level === 100 ? "critical" : "normal", icon: "network-transmit-receive" }));
        return true;
    }
    function clear(): void {
        state = Object.assign(N.empty(), { last: state.last });
        save();
    }
    onLoadedChanged: sample()
    onLimitGBChanged: settle.restart()
    onOnChanged: {
        if (!loaded) return;
        if (on) { sample(); return; }
        state = Object.assign({}, state, { last: null });
        save();
    }

    Timer { id: settle; interval: 3000; onTriggered: if (root.on && root.loaded && root.checkLimit()) root.save() }
    Timer {
        running: root.on && root.loaded
        interval: N.nextDelay(root.now)
        repeat: true
        onTriggered: root.sample()
    }
    Process {
        id: reader
        command: ["sh", "-c", N.SAMPLE_SH]
        stdout: StdioCollector { onStreamFinished: root.take(text) }
    }
    FileView {
        id: store
        path: Paths.stateDir + "/net-usage.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { if (root.loaded) return; root.state = N.parse(text()); root.loaded = true; }
        onLoadFailed: root.loaded = true
    }
}
