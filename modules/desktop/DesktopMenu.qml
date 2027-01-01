import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../dock"
import "../../lib/dock.js" as D

Scope {
    id: scope

    Variants {
        model: Quickshell.screens
        PanelWindow {
            required property ShellScreen modelData
            screen: modelData
            color: "transparent"
            WlrLayershell.namespace: "sell-desktop-catcher"
            WlrLayershell.layer: WlrLayer.Bottom
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }
            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.RightButton
                onClicked: m => {
                    ShellState.desktopX = m.x;
                    ShellState.panelScreen = modelData.name;
                    win.barUp = ShellState.barShown[modelData.name] ?? true;
                    ShellState.barHold = win.barUp ? modelData.name : "";
                    ShellState.dockHold = D.menuOnDock(ShellState.dockSpans[modelData.name], m.x, card.panelWidth / 2) ? modelData.name : "";
                    ShellState.openPanel = "desktopmenu";
                }
            }
        }
    }

    PanelWindow {
        id: win
        readonly property bool open: ShellState.openPanel === "desktopmenu"
        property bool barUp: true
        function act(fn: var): void { ShellState.close(); fn(); }

        ScreenLatch { id: latch; follow: ShellState.panelScreen }
        visible: latch.ready && (open || card.shown)
        screen: latch.screen
        color: "transparent"
        WlrLayershell.namespace: "sell-desktopmenu"
        WlrLayershell.layer: overDock || onBar ? WlrLayer.Top : WlrLayer.Overlay
        readonly property bool onBar: barUp && Theme.barOn && !Theme.frameOn && Theme.barEdgeFor(ShellState.panelScreen) === "bottom"
        readonly property bool overDock: ShellState.dockHold !== "" && ShellState.dockHold === ShellState.panelScreen
        WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null
        anchors { top: true; bottom: true; left: true; right: true }
        MouseArea { anchors.fill: parent; acceptedButtons: Qt.LeftButton | Qt.RightButton; onClicked: ShellState.close() }
        Shortcut { sequence: "Escape"; enabled: win.open; onActivated: ShellState.close() }

        DockMerge { id: merge; panelCard: card; want: win.overDock }

        EdgePanel {
            id: card
            edges: ["bottom"]
            align: "at"
            drawShape: !merge.active
            clearBar: win.barUp
            at: ShellState.desktopX
            lift: win.overDock ? Math.max(0, (ShellState.dockSpans[ShellState.panelScreen]?.reach ?? 0) - (insets.bottom ?? 0)) : 0
            open: win.open
            padding: Theme.padding.normal
            panelWidth: 260
            panelHeight: col.implicitHeight + Theme.padding.normal * 2
            ColumnLayout {
                id: col
                anchors.left: parent.left
                anchors.right: parent.right
                spacing: 2
                Repeater {
                    model: [
                        { i: "widgets", t: I18n.tr("Chỉnh widget…"), f: () => Widgets.startEdit(ShellState.panelScreen) },
                        { i: "wallpaper", t: I18n.tr("Đổi hình nền…"), f: () => ShellState.toggle("wallpaper", "") },
                        { i: "skip_next", t: I18n.tr("Hình nền tiếp theo"), f: () => Wallpaper.next() },
                        { i: "terminal", t: I18n.tr("Mở terminal"), f: () => Quickshell.execDetached([Config.terminal()]) },
                        { i: "apps", t: I18n.tr("Ứng dụng…"), f: () => ShellState.openLauncher("") },
                        { i: "dashboard", t: I18n.tr("Bảng điều khiển"), f: () => ShellState.toggle("dashboard", "") },
                        { i: "settings", t: "Settings", f: () => { ShellState.settingsOpen = true; } },
                        { i: "refresh", t: I18n.tr("Tải lại shell"), f: () => Quickshell.reload(false) }
                    ]
                    MenuRow {
                        required property var modelData
                        icon: modelData.i
                        label: modelData.t
                        onActivated: win.act(modelData.f)
                    }
                }
            }
        }
    }
}
