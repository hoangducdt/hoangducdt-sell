import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components

// Right-click on the empty desktop: a menu slides up from the bottom edge under the pointer.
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
                onClicked: m => { ShellState.desktopX = m.x; ShellState.panelScreen = modelData.name; ShellState.openPanel = "desktopmenu"; }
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
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
        Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
        Region { x: card.stripX0; y: 0; width: Math.max(0, card.stripX1 - card.stripX0); height: card.merging ? card.clearTop : 0 }
    }
        anchors { top: true; bottom: true; left: true; right: true }
        MouseArea { anchors.fill: parent; acceptedButtons: Qt.LeftButton | Qt.RightButton; onClicked: ShellState.close() }
        Shortcut { sequence: "Escape"; enabled: win.open; onActivated: ShellState.close() }

        EdgePanel {
            id: card
            edges: ["bottom"]
            align: "at"
            at: ShellState.desktopX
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
                        { i: "terminal", t: I18n.tr("Mở terminal"), f: () => Quickshell.execDetached([Config.get("general.terminal", "kitty")]) },
                        { i: "apps", t: I18n.tr("Ứng dụng…"), f: () => ShellState.openLauncher("") },
                        { i: "dashboard", t: "Dashboard", f: () => ShellState.toggle("dashboard", "") },
                        { i: "settings", t: "Settings", f: () => { ShellState.settingsOpen = true; } },
                        { i: "refresh", t: I18n.tr("Tải lại shell"), f: () => Quickshell.reload(false) }
                    ]
                    StyledRect {
                        id: mi
                        required property var modelData
                        Layout.fillWidth: true
                        implicitHeight: 34
                        radius: Theme.rounding.normal
                        color: hov.hovered ? Qt.alpha(Theme.colors.m3primary, 0.14) : "transparent"
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: Theme.padding.normal
                            spacing: Theme.spacing.normal
                            MaterialIcon { icon: mi.modelData.i; font.pixelSize: 18; color: Theme.colors.m3primary }
                            StyledText { Layout.fillWidth: true; text: mi.modelData.t }
                        }
                        HoverHandler { id: hov; cursorShape: Qt.PointingHandCursor }
                        TapHandler { onTapped: { Sounds.play("tick"); win.act(mi.modelData.f); } }
                    }
                }
            }
        }
    }
}
