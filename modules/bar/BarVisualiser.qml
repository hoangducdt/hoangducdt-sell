import QtQuick
import qs.config
import qs.theme
import qs.services
import qs.components

// Mirrored waveform pill next to the clock. Cava runs only while
// something is playing; otherwise a flat line. Click opens the media dashboard tab.
StyledRect {
    id: root
    // vertical bar: the pill stands up and the waveform is turned to run along it
    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property real len: Config.forScreen("bar", root.screenName, "visualiser.width", 110)
    readonly property real thick: root.barS.height - Theme.padding.normal
    implicitWidth: vertical ? thick : len
    implicitHeight: vertical ? len : thick
    radius: Theme.rounding.full
    color: Theme.colors.m3surfaceContainerHighest

    Visualiser {
        anchors.centerIn: parent
        width: root.len - Theme.padding.normal * 2
        height: root.thick - 8
        rotation: root.vertical ? 90 : 0
        style: Config.forScreen("bar", root.screenName, "visualiser.style", "centered")   // centered | bars | wave
        bands: 20
        peak: true
        gap: 0.3
        fade: 0.55
        baseAlpha: 1
        showWhenIdle: true
        color: Theme.colors.m3primary
    }
    StateLayer {
        onActivated: ShellState.openDashboard(1)
    }
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 1; onOpen: ShellState.openDashboard(1) }
}
