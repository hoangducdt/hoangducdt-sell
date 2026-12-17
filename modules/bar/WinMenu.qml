import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/wsops.js" as O

// Context menu of a window chip right-clicked on the bar (FocusedWindow / Taskbar; ShellState.showWinMenu):
// maximize column, float / tile, fullscreen, close, or force-kill (SIGKILL, asks for a second click).
// One PanelWindow per screen (Variants) so `screen` is never reassigned while visible (Qt 6.12).
Variants {
    model: Quickshell.screens

    PanelWindow {
        id: win
        required property ShellScreen modelData

        readonly property bool open: ShellState.openPanel === "winmenu" && ShellState.panelScreen === modelData.name
        readonly property var target: open ? (Niri.windows.find(w => w.id === ShellState.winMenuId) ?? null) : null
        readonly property var entry: target ? Apps.lookup(target.app_id ?? "") : null
        property bool killArmed: false

        function close(): void { if (open) ShellState.close(); }
        function act(fn: var): void {
        const w = target;
        if (!w) return;
        close();
        Qt.callLater(() => fn(w));
    }
        function kill(): void {
            if (!target) return;
            if (!killArmed) { killArmed = true; return; }
            const a = O.killArgv([target], 0);
            if (a) Quickshell.execDetached(a);
            close();
        }
        onOpenChanged: if (open) killArmed = false
        onTargetChanged: if (open && !target) close()

        visible: open || card.shown
        screen: modelData
        color: "transparent"
        WlrLayershell.namespace: "sell-winmenu"
        WlrLayershell.layer: WlrLayer.Top
        WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        anchors { top: true; bottom: true; left: true; right: true }

        MouseArea { anchors.fill: parent; onClicked: win.close() }
        Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

        EdgePanel {
            id: card
            edges: [Theme.barEdgeFor(win.modelData.name)]
            align: "at"
            at: ShellState.castX
            open: win.open
            padding: Theme.padding.normal
            panelWidth: 270
            panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

            ColumnLayout {
                id: col
                anchors.left: parent.left
                anchors.right: parent.right
                spacing: 2

                RowLayout {
                    Layout.fillWidth: true
                    Layout.leftMargin: Theme.padding.small
                    Layout.rightMargin: Theme.padding.small
                    Layout.bottomMargin: 4
                    spacing: Theme.spacing.small
                    IconImage {
                        implicitSize: 20
                        source: Icons.path(win.entry?.icon ?? win.target?.app_id ?? "", "application-x-executable")
                    }
                    StyledText {
                        Layout.fillWidth: true
                        text: win.target?.title || win.entry?.name || win.target?.app_id || ""
                        font.weight: Font.Bold
                        elide: Text.ElideRight
                    }
                }
                MenuRow {
                    Layout.fillWidth: true
                    icon: "width_full"
                    label: I18n.tr("Phóng to cột")
                    onActivated: win.act(w => { Niri.focusWindow(w.id); Niri.action("maximize-column"); })
                }
                MenuRow {
                    Layout.fillWidth: true
                    icon: win.target?.is_floating ? "view_column" : "picture_in_picture"
                    label: I18n.tr("Nổi / xếp lại")
                    onActivated: win.act(w => Niri.action("toggle-window-floating", "--id", String(w.id)))
                }
                MenuRow {
                    Layout.fillWidth: true
                    icon: "fullscreen"
                    label: I18n.tr("Toàn màn hình")
                    onActivated: win.act(w => Niri.action("fullscreen-window", "--id", String(w.id)))
                }
                Rectangle {
                    Layout.fillWidth: true
                    Layout.topMargin: 2; Layout.bottomMargin: 2
                    implicitHeight: 1
                    color: Theme.colors.m3outlineVariant
                }
                MenuRow {
                    Layout.fillWidth: true
                    icon: "close"
                    label: I18n.tr("Đóng cửa sổ")
                    onActivated: win.act(w => Niri.action("close-window", "--id", String(w.id)))
                }
                MenuRow {
                    visible: (win.target?.pid ?? 0) > 1
                    Layout.fillWidth: true
                    icon: "dangerous"
                    danger: true
                    label: win.killArmed ? I18n.tr("Bấm lần nữa để buộc tắt") : I18n.tr("Buộc tắt (kill)")
                    onActivated: win.kill()
                }
            }
        }
    }
}
