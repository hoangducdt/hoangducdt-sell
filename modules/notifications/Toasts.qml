import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as Nf

PanelWindow {
    id: win

    readonly property string focusedOutput: Niri.focusedOutput ?? ""

    property string pinnedOutput: focusedOutput
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput

    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput

    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    visible: Notifs.toasts.length > 0 || edge.shown
    color: "transparent"
    WlrLayershell.namespace: "sell-notifications"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.keyboardFocus: Notifs.toasts.some(n => n.hasInlineReply) ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None

    readonly property var pos: Nf.positionSpec(Config.get("notifications.position", "top-right"))
    anchors { top: true; bottom: true; left: true; right: true }
    mask: Region { item: edge.panel }
    BackgroundEffect.blurRegion: edge.shown && Theme.transparency.enabled ? toastBlur : null
    Region {
        id: toastBlur
        Region { regions: [edge.blurShape] }
    }

    EdgePanel {
        id: edge
        edges: win.pos.edges
        from: win.pos.from
        open: Notifs.toasts.length > 0
        padding: Theme.padding.normal
        panelWidth: 400 + Theme.padding.normal * 2
        panelHeight: Math.min(height - clearTop - clearBottom, column.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: column

            width: parent.width
            spacing: Theme.spacing.small

            Repeater {
                model: win.pos.bottom ? Notifs.toasts : Notifs.toasts.slice().reverse()

                NotificationCard {
                    required property int index
                    divider: index > 0
                }
            }
        }
    }
}
