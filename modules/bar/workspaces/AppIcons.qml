import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../../lib/wsapps.js" as WA

// 6.60: each workspace a pill with its number / name and the icons of its apps (lib/wsapps.js: each
// app once, in column order, at most 3, then "+N"); its width follows what it holds.
Item {
    id: root

    required property var ws
    readonly property int iconPx: Math.max(10, root.ws.slot - 8)

    implicitWidth: grid.implicitWidth
    implicitHeight: grid.implicitHeight

    GridLayout {
        id: grid
        rows: root.ws.vertical ? -1 : 1
        columns: root.ws.vertical ? 1 : -1
        rowSpacing: root.ws.gap
        columnSpacing: root.ws.gap

        Repeater {
            model: root.ws.model

            StyledRect {
                id: item

                required property var modelData
                readonly property bool active: modelData.is_active
                readonly property var apps: WA.apps(Niri.windowsOn(modelData.id), 3)
                readonly property color fg: modelData.is_urgent ? Theme.colors.m3onError
                                          : active ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant

                Layout.alignment: Qt.AlignCenter
                // the number's disc sits 3 px inside the pill; the icons end 6 px before its far edge
                readonly property real tail: apps.ids.length ? 6 : 3
                implicitWidth: root.ws.vertical ? root.ws.slot : cell.implicitWidth + 3 + tail
                implicitHeight: root.ws.vertical ? cell.implicitHeight + 3 + tail : root.ws.slot
                radius: Theme.rounding.full
                color: modelData.is_urgent ? Theme.colors.m3error
                     : active ? Theme.colors.m3primary
                     : apps.ids.length ? Theme.colors.m3surfaceContainerHighest
                     : "transparent"
                border.width: !active && !apps.ids.length ? 1 : 0
                border.color: Theme.colors.m3outlineVariant

                GridLayout {
                    id: cell
                    x: root.ws.vertical ? (parent.width - width) / 2 : 3
                    y: root.ws.vertical ? 3 : (parent.height - height) / 2
                    rows: root.ws.vertical ? -1 : 1
                    columns: root.ws.vertical ? 1 : -1
                    rowSpacing: 4
                    columnSpacing: 4

                    // the number (or name) on a small disc of its own, in the pill's contrasting colour
                    StyledRect {
                        Layout.alignment: Qt.AlignCenter
                        readonly property real d: root.ws.slot - 6
                        implicitWidth: root.ws.vertical ? d : Math.max(d, num.implicitWidth + 8)
                        implicitHeight: root.ws.vertical ? Math.max(d, num.implicitHeight + 4) : d
                        radius: Theme.rounding.full
                        color: item.modelData.is_urgent ? Theme.colors.m3onError
                             : item.active ? Theme.colors.m3onPrimary
                             : item.apps.ids.length ? Theme.colors.m3surfaceContainerLowest : "transparent"
                        StyledText {
                            id: num
                            anchors.centerIn: parent
                            text: item.modelData.name ?? item.modelData.idx
                            font.pixelSize: Math.max(9, root.ws.textPx - 1)
                            font.weight: Font.Bold
                            color: item.modelData.is_urgent ? Theme.colors.m3error
                                 : item.active ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                        }
                    }
                    Repeater {
                        model: item.apps.ids
                        IconImage {
                            required property string modelData
                            Layout.alignment: Qt.AlignCenter
                            implicitSize: root.iconPx
                            source: Icons.path(Apps.lookup(modelData)?.icon ?? modelData, "application-x-executable")
                        }
                    }
                    StyledText {
                        visible: item.apps.extra > 0
                        Layout.alignment: Qt.AlignCenter
                        text: "+" + item.apps.extra
                        font.pixelSize: Math.max(8, root.ws.textPx - 2)
                        color: item.fg
                    }
                }

                StateLayer {
                    onActivated: root.ws.activate(item.modelData)
                }
            }
        }
    }
}
