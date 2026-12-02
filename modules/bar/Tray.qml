import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Services.SystemTray
import qs.theme
import qs.components
import qs.services

GridLayout {
    id: root

    readonly property bool shown: SystemTray.items.values.length > 0
    visible: shown
    flow: Theme.barVerticalFor(root.screenName) ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rows: Theme.barVerticalFor(root.screenName) ? -1 : 1
    columns: Theme.barVerticalFor(root.screenName) ? 1 : -1
    rowSpacing: Theme.spacing.small
    columnSpacing: Theme.spacing.small

    readonly property string screenName: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property bool onFocusedScreen: screenName === (Niri.focusedOutput ?? "")
    function showMenu(it: Item): void {
        if (!it.modelData.hasMenu) return;
        // the menu attaches to the bar's edge, centred on the icon along it
        const p = it.mapToItem(null, it.width / 2, it.height / 2);
        ShellState.showTray(it.modelData, Theme.barVerticalFor(root.screenName) ? p.y : p.x, root.screenName);
    }
    Connections {
        target: ShellState
        function onTrayMenuRequested(index) {
            const it = trayRepeater.itemAt(index);
            if (root.onFocusedScreen && it) root.showMenu(it);
        }
    }
    // Pointing at an icon drops its menu down after a short delay.
    Timer {
        id: hoverOpen
        property Item target: null
        interval: 180
        onTriggered: if (target && ShellState.trayIconHovered) root.showMenu(target)
    }

    Repeater {
        id: trayRepeater
        model: SystemTray.items

        Item {
            id: trayItem

            required property SystemTrayItem modelData
            implicitWidth: root.barS.iconSize + 2
            implicitHeight: implicitWidth

            IconImage {
                anchors.fill: parent
                source: {
                    // Some apps pass "icon?path=..." — resolve to a real file path.
                    const icon = trayItem.modelData.icon;
                    if (icon.includes("?path=")) {
                        const [name, path] = icon.split("?path=");
                        return `file://${path}/${name.slice(name.lastIndexOf("/") + 1)}`;
                    }
                    return icon;
                }
            }

            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                hoverEnabled: true
                onEntered: {
                    ShellState.trayIconHovered = true;
                    hoverOpen.target = trayItem;
                    // Already showing a tray menu: switch immediately.
                    if (ShellState.openPanel === "tray") root.showMenu(trayItem);
                    else hoverOpen.restart();
                }
                onExited: {
                    ShellState.trayIconHovered = false;
                    hoverOpen.stop();
                }
                cursorShape: Qt.PointingHandCursor
                onClicked: m => {
                    const it = trayItem.modelData;
                    if (m.button === Qt.RightButton || (m.button === Qt.LeftButton && it.onlyMenu)) {
                        if (it.hasMenu) {
                            // Toggle closed only if it was already open for a while (not just opened by hover).
                            if (ShellState.openPanel === "tray" && ShellState.trayItem === it && Date.now() - ShellState.trayOpenedAt > 800) ShellState.close();
                            else root.showMenu(trayItem);
                        }
                    } else if (m.button === Qt.MiddleButton) {
                        it.secondaryActivate();
                    } else {
                        it.activate();
                    }
                }
                onWheel: w => trayItem.modelData.scroll(w.angleDelta.y / 120, false)
            }
        }
    }
}
