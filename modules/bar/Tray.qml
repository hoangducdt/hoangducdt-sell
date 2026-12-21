import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Services.SystemTray
import qs.config
import qs.theme
import qs.components
import qs.services
import "../../lib/traytip.js" as TT

GridLayout {
    id: root

    // 6.19: the user's order first; hidden ones behind a "…" button; passive icons only when asked (lib/traytip.js arrange)
    readonly property var all: SystemTray.items.values
    readonly property var arranged: TT.arrange(all.map(it => ({ id: it.id, passive: it.status === Status.Passive })), Config.get("bar.tray", ({})))
    property bool expanded: false
    readonly property var items: arranged.shown.concat(expanded ? arranged.hidden : []).map(i => all[i])
    readonly property bool shown: items.length > 0 || arranged.hidden.length > 0 || oneDrive.shown || googleDrive.shown // (each drive on its own: audit 6.160.8 R3-H2)
    visible: shown
    flow: Theme.barVerticalFor(root.screenName) ? GridLayout.TopToBottom : GridLayout.LeftToRight
    columns: Theme.barVerticalFor(root.screenName) ? 1 : Math.max(1, children.length)
    rowSpacing: Theme.spacing.small
    columnSpacing: Theme.spacing.small

    readonly property string screenName: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property bool onFocusedScreen: screenName === (Niri.focusedOutput ?? "")
    function showMenu(it: Item): void {
        // (no menu: the drawer still shows what the app says when pointed at — 3.21)
        if (!it.modelData.hasMenu && TT.info(it.modelData).title === "") return;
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

    // 6.159.8.2: Sell's own OneDrive, Google Drive, first in the tray while they run
    CloudDriveTray { id: oneDrive; drive: OneDriveSell; size: root.barS.iconSize + 2 }
    CloudDriveTray { id: googleDrive; drive: GoogleDriveSell; size: root.barS.iconSize + 2 }

    Repeater {
        id: trayRepeater
        model: root.items

        Item {
            id: trayItem

            required property SystemTrayItem modelData
            implicitWidth: root.barS.iconSize + 2
            implicitHeight: implicitWidth

            // 6.19.1: the user's icon for this app (bar.tray.icons), else the app's own
            readonly property var custom: TT.customIcon(Config.get("bar.tray.icons", ({})), modelData.id)
            IconImage {
                visible: trayItem.custom?.kind !== "symbol"
                anchors.centerIn: parent
                implicitSize: trayItem.implicitWidth   // a size from the start (4.26)
                source: trayItem.custom?.kind === "file" ? trayItem.custom.url
                      : Icons.source(TT.iconSource(trayItem.modelData.icon))   // ("icon?path=…" → the file)
            }
            MaterialIcon {
                visible: trayItem.custom?.kind === "symbol"
                anchors.centerIn: parent
                icon: trayItem.custom?.name ?? ""
                font.pixelSize: trayItem.implicitWidth - 2
                color: Theme.colors.m3onSurface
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

    IconButton {
        visible: root.arranged.hidden.length > 0
        icon: root.expanded ? (Theme.barVerticalFor(root.screenName) ? "unfold_less" : "chevron_right") : "more_horiz"
        padding: 2
        tooltip: root.expanded ? I18n.tr("Thu gọn") : I18n.tr("Icon khay đã ẩn (%1)").arg(root.arranged.hidden.length)
        onClicked: root.expanded = !root.expanded
    }
}
