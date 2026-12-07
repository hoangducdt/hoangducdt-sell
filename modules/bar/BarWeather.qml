import QtQuick
import qs.config
import qs.theme
import qs.services
import qs.components

// Current weather in the bar (needs weather.city). Click: dashboard.
BarChip {
    readonly property var f: Weather.forecast
    readonly property bool shown: Weather.city !== ""
    property bool held: false
    visible: shown
    icon: f?.icon ?? "cloud"
    text: f ? f.temp + "°" : "…"
    onShownChanged: sync()
    Component.onCompleted: sync()
    Component.onDestruction: if (held) Weather.release()
    function sync(): void {
        if (shown && !held) { held = true; Weather.acquire(); }
        else if (!shown && held) { held = false; Weather.release(); }
    }
    onClicked: ShellState.openDashboard(3)
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 3; onOpen: ShellState.openDashboard(3) }
}
