import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/sparkline.js" as G
import "../../lib/thresholds.js" as Th

// The resources module: bar.sysmon.items in their order (the "Tài nguyên" widget's cells, as text —
// lib/sysinfo.js resourceRead). Click: dashboard. Disk items past the low-space thresholds are tinted (6.37).
// 6.61: "hw:…" items — any hwmon sensor (temperature, fan RPM, voltage), named in a tooltip.
// 6.43: bar.sysmon.graph — a small line / bars of the last samples, or a gauge, beside each item.
StyledRect {
    id: root
    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property var items: Sys.resourceList(Config.forScreen("bar", root.screenName, "sysmon.items", ["cpu", "ram"]), ["cpu", "ram"])
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string itemsKey: JSON.stringify(items)
    readonly property bool shown: items.length > 0
    // 6.44: warning / critical thresholds per item (disks: disks.warnPct / critPct, 6.37)
    readonly property var limits: Th.settings(Config.forScreen("bar", root.screenName, "sysmon.thresholds", ({})))
    readonly property string graph: G.style(Config.forScreen("bar", root.screenName, "sysmon.graph", "off"))
    readonly property int samples: 20
    readonly property real graphW: vertical ? thick - Theme.padding.normal : 30
    readonly property real graphH: Math.max(8, barS.iconSize - 2)
    // the samples of one item: SysInfo's history (0..1), the network's scaled to its own peak
    function seriesOf(k: string): var {
        return k === "net" ? G.scaleNet(SysInfo.history("auto")) : (SysInfo.perfHistory[k] ?? []);
    }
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
    onItemsKeyChanged: sync()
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
                id: cell
                required property var modelData
                Layout.alignment: Qt.AlignCenter
                // 6.61: a hwmon sensor (fan, voltage, a board / core / NVMe temperature) is named on hover
                HoverHandler { id: cellHover }
                Tooltip { target: cell; text: Sys.hwTitle(SysInfo.hwList, cell.modelData.k); hovered: cellHover.hovered }
                flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
                rows: root.vertical ? -1 : 1
                columns: root.vertical ? 1 : -1
                rowSpacing: 0
                columnSpacing: 3
                // past its warning / critical threshold (6.44; a disk: disks.warnPct / critPct, 6.37): tertiary / error
                readonly property string lvl: modelData.k.indexOf("disk:") === 0 ? (modelData.value !== null ? DiskWarn.level(modelData.value) : "ok")
                                            : Th.level(modelData.k, modelData.value, root.limits)
                readonly property color tint: lvl === "crit" ? Theme.colors.m3error : lvl === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3primary
                MaterialIcon { Layout.alignment: Qt.AlignCenter; icon: parent.modelData.icon; font.pixelSize: root.barS.iconSize; color: parent.tint }
                // 6.43: a gauge ring after the icon (items with a share: not the network)
                CircularProgress {
                    visible: root.graph === "gauge" && parent.modelData.value !== null
                    Layout.alignment: Qt.AlignCenter
                    implicitWidth: root.barS.iconSize + 2; implicitHeight: implicitWidth
                    thickness: 2.5
                    animated: false
                    value: parent.modelData.value ?? 0
                    color: parent.tint
                }
                Sparkline {
                    series: root.graph === "line" || root.graph === "bar" ? root.seriesOf(parent.modelData.k) : []
                    kind: root.graph
                    samples: root.samples
                    color: parent.tint
                    Layout.alignment: Qt.AlignCenter
                    implicitWidth: root.graphW; implicitHeight: root.graphH
                }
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
