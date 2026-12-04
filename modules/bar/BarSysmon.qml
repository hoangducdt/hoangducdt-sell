import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components

// CPU / RAM (+ GPU, temperature) in the bar — bar.sysmon.items. Click: dashboard.
StyledRect {
    id: root
    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property var items: Config.forScreen("bar", root.screenName, "sysmon.items", ["cpu", "ram"])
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
            model: root.items.map(k => ({
                k, icon: { cpu: "memory", ram: "memory_alt", gpu: "developer_board", temp: "device_thermostat", disk: "hard_drive" }[k] ?? "monitoring",
                value: k === "cpu" ? Math.round(SysInfo.cpu * 100) + "%"
                     : k === "ram" ? Math.round((SysInfo.mem?.usage ?? 0) * 100) + "%"
                     : k === "gpu" ? (SysInfo.gpu ? Math.round((SysInfo.gpu.usage ?? 0) * 100) + "%" : "—")
                     : k === "temp" ? (SysInfo.cpuTemp >= 0 ? Math.round(SysInfo.cpuTemp) + "°" : "—")
                     : Math.round((SysInfo.disk?.usage ?? 0) * 100) + "%"
            }))
            GridLayout {
                required property var modelData
                Layout.alignment: Qt.AlignCenter
                flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
                rows: root.vertical ? -1 : 1
                columns: root.vertical ? 1 : -1
                rowSpacing: 0
                columnSpacing: 3
                MaterialIcon { Layout.alignment: Qt.AlignCenter; icon: parent.modelData.icon; font.pixelSize: root.barS.iconSize; color: Theme.colors.m3primary }
                StyledText {
                    Layout.alignment: Qt.AlignCenter
                    text: parent.modelData.value
                    font.pixelSize: root.vertical ? Theme.fontSize.small - 2 : Theme.fontSize.small
                    font.weight: Font.DemiBold; font.family: Theme.monoFamily
                }
            }
        }
    }
    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: ShellState.openDashboard(2) }
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 2; onOpen: ShellState.openDashboard(2) }
}
