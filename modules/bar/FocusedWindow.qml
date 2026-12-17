import QtQuick
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components

// Open windows on this screen's active workspace, as app icons in column order. The focused
// one is highlighted; click focuses, middle click closes, hover previews the window (BarWindows)
// or shows its title (BarInfo); urgent windows get an error outline.
Grid {
    id: root

    required property string screenName
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property var wins: Niri.activeWindows(screenName)
    readonly property bool shown: wins.length > 0
    visible: shown
    rows: Theme.barVerticalFor(root.screenName) ? -1 : 1
    columns: Theme.barVerticalFor(root.screenName) ? 1 : -1
    spacing: 2

    Repeater {
        // (keyed by window id: a title change or a resize updates a chip instead of rebuilding them all)
        model: ScriptModel { objectProp: "id"; values: root.wins }
        StyledRect {
            id: item
            required property var modelData
            readonly property var entry: Apps.lookup(modelData.app_id ?? "")
            readonly property string title: modelData.title || entry?.name || modelData.app_id || ""
            readonly property bool previews: Config.get("bar.taskbar.previews", true) === true
            implicitWidth: root.barS.iconSize + 10
            implicitHeight: root.barS.iconSize + 8
            radius: Theme.rounding.full
            color: modelData.is_focused ? Qt.alpha(Theme.colors.m3primary, 0.22) : "transparent"
            border.width: modelData.is_urgent ? 2 : 0
            border.color: Theme.colors.m3error
            IconImage {
                anchors.centerIn: parent
                implicitSize: root.barS.iconSize + 2
                source: Icons.path(item.entry?.icon ?? item.modelData.app_id ?? "", "application-x-executable")
                opacity: item.modelData.is_focused ? 1 : 0.75
            }
            StateLayer {
                id: layer
                radius: item.radius
                onActivated: m => {
                    if (m.button === Qt.MiddleButton) Niri.action("close-window", "--id", item.modelData.id);
                    else Niri.focusWindow(item.modelData.id);
                }
            }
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
