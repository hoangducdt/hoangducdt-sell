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

// Right-click on the empty desktop: a menu slides up from the bottom edge under the pointer — over a
// bottom dock, out of the dock, merged with it (modules/dock/DockMerge.qml), never covering it.
// A transparent catcher on the Bottom layer receives the click (works with mpvpaper too).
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
                    // opened over this screen's bottom dock: the dock shows, the menu grows out of it.
                    // Set before the menu opens: its window maps with its layer (not changed later)
                    const d = ShellState.dockSpans[modelData.name];
                    const over = !!d && d.edge === "bottom" && m.x + 130 > d.from && m.x - 130 < d.to;
                    ShellState.dockHold = over ? modelData.name : "";
                    ShellState.openPanel = "desktopmenu";
                }
            }
        }
    }

    PanelWindow {
        id: win
        readonly property bool open: ShellState.openPanel === "desktopmenu"
        function act(fn: var): void { ShellState.close(); fn(); }

        visible: open || card.shown
        screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
        color: "transparent"
        WlrLayershell.namespace: "sell-desktopmenu"
        // merged with the dock: under it (the dock is Overlay), as the dock's own menus
        WlrLayershell.layer: overDock ? WlrLayer.Top : WlrLayer.Overlay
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
                        { i: "dashboard", t: "Dashboard", f: () => ShellState.toggle("dashboard", "") },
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
