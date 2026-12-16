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
    readonly property int iconPx: Math.max(10, root.ws.slot - 6)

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
                implicitWidth: root.ws.vertical ? root.ws.slot : Math.max(root.ws.slot, cell.implicitWidth + root.ws.slot * 0.6)
                implicitHeight: root.ws.vertical ? Math.max(root.ws.slot, cell.implicitHeight + root.ws.slot * 0.6) : root.ws.slot
                radius: Theme.rounding.full
                color: modelData.is_urgent ? Theme.colors.m3error
                     : active ? Theme.colors.m3primary
                     : apps.ids.length ? Theme.colors.m3surfaceContainerHighest
                     : "transparent"
                border.width: !active && !apps.ids.length ? 1 : 0
                border.color: Theme.colors.m3outlineVariant

                GridLayout {
                    id: cell
                    anchors.centerIn: parent
                    rows: root.ws.vertical ? -1 : 1
                    columns: root.ws.vertical ? 1 : -1
                    rowSpacing: 3
                    columnSpacing: 3

                    StyledText {
                        Layout.alignment: Qt.AlignCenter
                        text: item.modelData.name ?? item.modelData.idx
                        font.pixelSize: root.ws.textPx
                        font.weight: item.active ? Font.Bold : Font.Normal
                        color: item.fg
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
