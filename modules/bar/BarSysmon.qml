import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys

// The resources module: bar.sysmon.items in their order (the "Tài nguyên" widget's cells, as text —
// lib/sysinfo.js resourceRead). Click: dashboard. Disk items past the low-space thresholds are tinted (6.37).
StyledRect {
    id: root
    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property var items: Sys.resourceList(Config.forScreen("bar", root.screenName, "sysmon.items", ["cpu", "ram"]), ["cpu", "ram"])
    readonly property bool shown: items.length > 0
    visible: shown
    readonly property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property real thick: root.barS.height - Theme.padding.normal
    implicitHeight: vertical ? row.implicitHeight + Theme.padding.normal * 2 : thick
    implicitWidth: vertical ? thick : row.implicitWidth + Theme.padding.normal * 2
    radius: vertical ? width / 2 : Theme.rounding.full
    color: Theme.colors.m3surfaceContainerHighest
    // SysInfo reads only the items shown, and only while the module is (token 0 = not held)
    property int held: 0
    function sync(): void {
        if (held) { SysInfo.release(held); held = 0; }
        if (shown) held = SysInfo.acquire(items, true);
    }
    onItemsChanged: sync()
    Component.onCompleted: sync()
    Component.onDestruction: if (held) SysInfo.release(held)

    GridLayout {
        id: row
        anchors.centerIn: parent
        flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
        rows: root.vertical ? -1 : 1
        columns: root.vertical ? 1 : -1
        rowSpacing: Theme.spacing.small
        columnSpacing: Theme.spacing.normal
        Repeater {
            model: root.items.map(k => Sys.resourceRead(k, SysInfo.readings))
            GridLayout {
                required property var modelData
                Layout.alignment: Qt.AlignCenter
                flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
                rows: root.vertical ? -1 : 1
                columns: root.vertical ? 1 : -1
                rowSpacing: 0
                columnSpacing: 3
                // a disk past disks.warnPct / critPct (6.37): tertiary / error
                readonly property string lvl: modelData.k.indexOf("disk:") === 0 && modelData.value !== null ? DiskWarn.level(modelData.value) : "ok"
                readonly property color tint: lvl === "crit" ? Theme.colors.m3error : lvl === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3primary
                MaterialIcon { Layout.alignment: Qt.AlignCenter; icon: parent.modelData.icon; font.pixelSize: root.barS.iconSize; color: parent.tint }
                StyledText {
                    Layout.alignment: Qt.AlignCenter
                    color: parent.lvl === "ok" ? Theme.colors.m3onSurface : parent.tint
                    text: parent.modelData.text
                    font.pixelSize: root.vertical ? Theme.fontSize.small - 2 : Theme.fontSize.small
                    font.weight: Font.DemiBold; font.family: Theme.monoFamily
                }
            }
        }
    }
    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ShellState.openDashboard(2) }
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 2; onOpen: ShellState.openDashboard(2) }
}
