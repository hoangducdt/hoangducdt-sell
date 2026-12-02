import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

// Open windows on this screen's active workspace, as app icons in column order. The focused
// one is highlighted; click focuses a window.
GridLayout {
    id: root

    required property string screenName
    readonly property var wins: Niri.activeWindows(screenName)
    readonly property bool shown: wins.length > 0
    visible: shown
    flow: Theme.barVertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rows: Theme.barVertical ? -1 : 1
    columns: Theme.barVertical ? 1 : -1
    rowSpacing: 2
    columnSpacing: 2

    Repeater {
        // (keyed by window id: a title change or a resize updates a chip instead of rebuilding them all)
        model: ScriptModel { objectProp: "id"; values: root.wins }
        StyledRect {
            id: item
            required property var modelData
            readonly property var entry: DesktopEntries.heuristicLookup(modelData.app_id ?? "")
            implicitWidth: Theme.bar.iconSize + 10
            implicitHeight: Theme.bar.iconSize + 8
            radius: Theme.rounding.full
            color: modelData.is_focused ? Qt.alpha(Theme.colors.m3primary, 0.22) : "transparent"
            IconImage {
                anchors.centerIn: parent
                implicitSize: Theme.bar.iconSize + 2
                source: Quickshell.iconPath(item.entry?.icon ?? item.modelData.app_id ?? "", "application-x-executable")
                opacity: item.modelData.is_focused ? 1 : 0.75
            }
            StateLayer {
                radius: item.radius
                onActivated: Niri.focusWindow(item.modelData.id)
            }
        }
    }
}
