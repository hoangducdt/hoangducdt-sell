import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components
import "../../lib/privacy.js" as P

// Screen-share menu (5.76), from the bar's privacy chip while a screencast runs: what is shared now and,
// for a cast that follows niri's dynamic target (a "Dynamic Cast Target" picked in the portal dialog),
// switch it to the focused window, another window, a monitor or nothing; stop a PipeWire cast.
// Plain `niri msg action …` calls (lib/privacy.js castMenu builds them); the menu follows the event stream.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "castmenu"
    // built only while open, keyed by content: every niri event (any window's title) gave a new menu
    // and every row was made again (audit 7 R5#F7); the cast ended → the menu closes by itself
    readonly property string menuKey: open ? JSON.stringify(P.castMenu(Niri.state.casts ?? [], Niri.windows, Quickshell.screens.map(s => s.name), Niri.focusedWindow?.id ?? null))
                                           : '{"dynamic":false,"target":null,"items":[],"count":-1}'
    readonly property var menu: JSON.parse(menuKey)
    onMenuChanged: if (open && menu.count === 0) close()
    readonly property string targetText: {
        const t = menu.target;
        if (!t) return "";
        if (t.kind === "window") {
            const w = Niri.windows.find(x => x.id === t.id);
            return I18n.tr("Đang chia sẻ: ") + (w ? (w.title || w.app_id) : I18n.tr("một cửa sổ"));
        }
        if (t.kind === "output") return I18n.tr("Đang chia sẻ: màn ") + t.name;
        return I18n.tr("Đang tạm ẩn: không chia sẻ gì");
    }

    function close(): void { if (open) ShellState.close(); }
    function run(it: var): void { Niri.action(...it.argv); close(); }
    function label(it: var): string {
        if (it.kind === "window") return it.label;
        if (it.kind === "output") return I18n.tr("Màn ") + it.label;
        return I18n.tr(it.label);
    }
    function icon(it: var): string {
        return ({ focused: "select_window", window: "web_asset", output: "monitor", clear: "visibility_off", stop: "stop_screen_share" })[it.kind] ?? "screen_share";
    }

    // nothing to show once every cast ended: close
    onMenuChanged: if (open && !menu.items.length) close()

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-castmenu"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        Region { regions: [card.blurShape] }
    }
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    EdgePanel {
        id: card
        edges: [Theme.barEdgeFor(ShellState.panelScreen)]   // that screen's own bar edge
        align: "at"
        at: ShellState.castX
        open: win.open
        padding: Theme.padding.normal
        panelWidth: 320
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: 2

            StyledText {
                Layout.fillWidth: true
                Layout.margins: Theme.padding.small
                text: win.targetText || I18n.tr("Đang chia sẻ màn hình")
                font.weight: Font.Bold
                elide: Text.ElideRight
            }
            StyledText {
                visible: !win.menu.dynamic
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.small
                Layout.rightMargin: Theme.padding.small
                Layout.bottomMargin: Theme.padding.small
                text: I18n.tr("Muốn đổi nguồn ngay trong lúc chia sẻ: khi app hỏi chia sẻ gì, chọn \"Dynamic Cast Target\" của niri.")
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                wrapMode: Text.Wrap
            }
            Repeater {
                model: win.menu.items
                MenuRow {
                    required property var modelData
                    icon: modelData.current ? "check_circle" : win.icon(modelData)
                    label: win.label(modelData)
                    danger: modelData.kind === "stop"
                    onActivated: win.run(modelData)
                }
            }
        }
    }
}
