import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D

// Right-click menu of a dock app: its windows, new window, pin, close all.
// Slides out from the dock's edge beside the clicked icon.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "dockmenu" && !!ShellState.dockItem
    readonly property var item: ShellState.dockItem
    readonly property var entry: item ? DesktopEntries.heuristicLookup(item.appId) : null
    // the dock's screen: its own pinned list if it has one, else the common one
    readonly property string pinScreen: Config.screenHas("dock", ShellState.panelScreen, "pinned") ? ShellState.panelScreen : ""
    readonly property var pinnedList: Config.forScreen("dock", pinScreen, "pinned", [])
    readonly property bool pinned: item ? pinnedList.indexOf(item.appId) >= 0 : false

    function close(): void { ShellState.close(); }
    function act(fn: var): void { fn(); close(); }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dockmenu"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
        Region { x: card.stripX0; y: 0; width: Math.max(0, card.stripX1 - card.stripX0); height: card.merging ? card.clearTop : 0 }
    }
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    EdgePanel {
        id: card
        edges: [Theme.dockEdgeFor(ShellState.panelScreen)]   // that screen's own dock edge
        align: "at"
        at: ShellState.dockX
        open: win.open
        padding: Theme.padding.normal
        panelWidth: 300
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: 2

            RowLayout {
                Layout.fillWidth: true
                Layout.margins: Theme.padding.small
                spacing: Theme.spacing.normal
                IconImage { implicitSize: 28; source: Quickshell.iconPath(win.entry?.icon ?? win.item?.appId ?? "", "application-x-executable") }
                StyledText { Layout.fillWidth: true; text: win.entry?.name ?? win.item?.appId ?? ""; font.weight: Font.Bold; elide: Text.ElideRight }
            }
            Repeater {
                model: win.item?.windows ?? []
                MenuItem {
                    required property var modelData
                    icon: modelData.is_focused ? "radio_button_checked" : "web_asset"
                    label: modelData.title || modelData.app_id
                    onActivated: win.act(() => Niri.focusWindow(modelData.id))
                }
            }
            Rectangle { visible: (win.item?.windows.length ?? 0) > 0; Layout.fillWidth: true; Layout.topMargin: 4; Layout.bottomMargin: 4; implicitHeight: 1; color: Theme.colors.m3outlineVariant }
            MenuItem {
                icon: "add"; label: I18n.tr("Cửa sổ mới")
                onActivated: win.act(() => { if (win.entry) win.entry.execute(); else Quickshell.execDetached([win.item.appId]); })
            }
            Repeater {
                // Desktop actions (e.g. "New private window")
                model: win.entry?.actions ?? []
                MenuItem {
                    required property var modelData
                    icon: "bolt"; label: modelData.name
                    onActivated: win.act(() => modelData.execute())
                }
            }
            MenuItem {
                icon: win.pinned ? "keep_off" : "keep"; label: win.pinned ? I18n.tr("Bỏ ghim khỏi dock") : I18n.tr("Ghim vào dock")
                onActivated: win.act(() => Config.setForScreen("dock", win.pinScreen, "pinned", D.togglePin(win.pinnedList, win.item.appId)))
            }
            MenuItem {
                visible: (win.item?.windows.length ?? 0) > 0
                icon: "close"; label: (win.item?.windows.length ?? 0) > 1 ? I18n.tr("Đóng tất cả cửa sổ") : I18n.tr("Đóng cửa sổ")
                danger: true
                onActivated: win.act(() => { for (const w of win.item.windows) Niri.action("close-window", "--id", String(w.id)); })
            }
        }
    }

    component MenuItem: StyledRect {
        id: mi
        property string icon
        property string label
        property bool danger: false
        signal activated
        Layout.fillWidth: true
        implicitHeight: 34
        radius: Theme.rounding.normal
        color: hov.hovered ? Qt.alpha(danger ? Theme.colors.m3error : Theme.colors.m3primary, 0.14) : "transparent"
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: Theme.padding.normal
            anchors.rightMargin: Theme.padding.normal
            spacing: Theme.spacing.normal
            MaterialIcon { icon: mi.icon; font.pixelSize: 18; color: mi.danger ? Theme.colors.m3error : Theme.colors.m3primary }
            StyledText { Layout.fillWidth: true; text: mi.label; elide: Text.ElideRight; color: mi.danger ? Theme.colors.m3error : Theme.colors.m3onSurface }
        }
        HoverHandler { id: hov; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: { Sounds.play("tick"); mi.activated(); } }
    }
}
