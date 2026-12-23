import QtQuick
import qs.services
import "../lib/proc.js" as Proc

Timer {
    id: retry
    property bool active: true
    property int fails: 0
    readonly property bool online: Network.connected
    signal due

    function failed(): void {
        if (!active || running) return;
        const p = Proc.restartPlan({ fails }, 0, { base: 30000, cap: 600000 });
        fails = p.fails;
        interval = p.delay;
        restart();
    }
    function succeeded(): void { fails = 0; stop(); }
    onTriggered: if (active) due()
    onActiveChanged: if (!active) succeeded()
    onOnlineChanged: if (online && running) { fails = 0; interval = 3000; restart(); }
}
