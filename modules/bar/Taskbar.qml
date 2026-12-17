import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components

// Taskbar (6.6): a button per window — the active workspace, every workspace of this screen, or all
// (bar.taskbar.scope, lib/niri.js taskbarWindows) — with the app icon and, on a horizontal bar, its
// title. Click focuses, middle click closes; the focused one is highlighted, one asking for
// attention (is_urgent) is outlined in the error colour.
GridLayout {
    id: root

    required property string screenName
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property string scope: Config.forScreen("bar", screenName, "taskbar.scope", "workspace")
    readonly property bool titles: Config.forScreen("bar", screenName, "taskbar.titles", true) && !vertical
    readonly property int maxWidth: Config.forScreen("bar", screenName, "taskbar.maxWidth", 160)
    readonly property var wins: Niri.taskbarWindows(screenName, scope)
    readonly property bool shown: wins.length > 0
    visible: shown
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rows: vertical ? -1 : 1
    columns: vertical ? 1 : -1
    rowSpacing: 2
    columnSpacing: 2

    Repeater {
        // keyed by window id: a title change updates its button instead of rebuilding them all
        model: ScriptModel { objectProp: "id"; values: root.wins }
        StyledRect {
            id: item
            required property var modelData
            readonly property var entry: Apps.lookup(modelData.app_id ?? "")
            readonly property string title: modelData.title || entry?.name || modelData.app_id || ""
            implicitWidth: root.titles ? Math.min(root.maxWidth, row.implicitWidth + Theme.padding.normal * 2) : root.barS.iconSize + 10
            implicitHeight: root.barS.iconSize + 8
            radius: Theme.rounding.full
            color: modelData.is_focused ? Qt.alpha(Theme.colors.m3primary, 0.22) : root.titles ? Theme.colors.m3surfaceContainerHigh : "transparent"
            border.width: modelData.is_urgent ? 2 : 0
            border.color: Theme.colors.m3error
            RowLayout {
                id: row
                anchors.verticalCenter: parent.verticalCenter
                x: root.titles ? Theme.padding.normal : (parent.width - width) / 2
                width: root.titles ? parent.width - Theme.padding.normal * 2 : implicitWidth
                spacing: Theme.spacing.small
                IconImage {
                    implicitSize: root.barS.iconSize + 2
                    source: Icons.path(item.entry?.icon ?? item.modelData.app_id ?? "", "application-x-executable")
                    opacity: item.modelData.is_focused ? 1 : 0.75
                }
                StyledText {
                    visible: root.titles
                    Layout.fillWidth: true
                    text: item.title
                    elide: Text.ElideRight
                    size: "small"
                    color: item.modelData.is_focused ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                }
            }
            StateLayer {
                id: layer
                radius: item.radius
                onActivated: m => {
                    if (m.button === Qt.RightButton) {
                        const p = item.mapToItem(null, item.width / 2, item.height / 2);
                        ShellState.showWinMenu(root.vertical ? p.y : p.x, root.screenName, item.modelData.id);
                    } else if (m.button === Qt.MiddleButton) {
                        Niri.action("close-window", "--id", String(item.modelData.id));
                    } else {
                        Niri.focusWindow(item.modelData.id);
                    }
                }
            }
            // 6.136.2: hovering a moment shows the window (modules/bar/BarWindows.qml) instead of its title
            readonly property bool previews: Config.get("bar.taskbar.previews", true) === true
            BarInfo { target: item; icon: ""; text: item.title; hovered: layer.hovered && !item.previews }
            Timer {
                id: previewDelay
                interval: ShellState.barPreview ? 120 : 450
                onTriggered: {
                    if (!layer.hovered || !item.previews || ShellState.openPanel !== "") return;
                    const sn = QsWindow.window?.screen?.name ?? "";
                    const p = item.mapToItem(null, item.width / 2, item.height / 2);
                    ShellState.hoverBarWindow(item.modelData.id, Theme.barVerticalFor(sn) ? p.y : p.x, sn);
                }
            }
            Connections {
                target: layer
                function onHoveredChanged(): void {
                    if (layer.hovered) { previewDelay.restart(); return; }
                    previewDelay.stop();
                    if (ShellState.barPreview?.id === item.modelData.id) ShellState.barPreviewIcon = false;
                }
            }
        }
    }
}
