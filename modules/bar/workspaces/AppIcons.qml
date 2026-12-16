import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../../lib/wsapps.js" as WA

// 6.60: each workspace a round cell with the icon of its first app (lib/wsapps.js: column order) and
// its number / name as a small badge on the corner; an empty one shows just the number.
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
                readonly property var apps: WA.apps(Niri.windowsOn(modelData.id), 1)
                readonly property string app: apps.ids[0] ?? ""

                // a round cell, always: the first app's icon inside, the number a badge on its corner
                implicitWidth: root.ws.slot
                implicitHeight: root.ws.slot
                radius: Theme.rounding.full
                color: modelData.is_urgent ? Theme.colors.m3error
                     : active ? Theme.colors.m3primary
                     : app ? Theme.colors.m3surfaceContainerHighest
                     : "transparent"
                border.width: !active && !app ? 1 : 0
                border.color: Theme.colors.m3outlineVariant

                IconImage {
                    visible: item.app !== ""
                    anchors.centerIn: parent
                    implicitSize: root.iconPx
                    source: item.app ? Icons.path(Apps.lookup(item.app)?.icon ?? item.app, "application-x-executable") : ""
                }
                // empty: the number in the middle; with an app: a small badge at the bottom right
                StyledText {
                    visible: item.app === ""
                    anchors.centerIn: parent
                    text: item.modelData.name ?? item.modelData.idx
                    font.pixelSize: root.ws.textPx
                    font.weight: item.active ? Font.Bold : Font.Normal
                    color: item.active ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
                }
                StyledRect {
                    visible: item.app !== ""
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    readonly property real d: Math.max(9, Math.round(root.ws.slot * 0.5))
                    implicitWidth: Math.max(d, badge.implicitWidth + 4)
                    implicitHeight: d
                    radius: Theme.rounding.full
                    color: item.modelData.is_urgent ? Theme.colors.m3onError
                         : item.active ? Theme.colors.m3onPrimary : Theme.colors.m3surfaceContainerLowest
                    StyledText {
                        id: badge
                        anchors.centerIn: parent
                        text: item.modelData.name ?? item.modelData.idx
                        font.pixelSize: Math.max(7, Math.round(root.ws.slot * 0.36))
                        font.weight: Font.Bold
                        color: item.modelData.is_urgent ? Theme.colors.m3error
                             : item.active ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    }
                }

                StateLayer {
                    onActivated: root.ws.activate(item.modelData)
                }
            }
        }
    }
}
