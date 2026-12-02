import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as Nf

// Popups on the screen that holds the focused niri workspace.
PanelWindow {
    id: win

    readonly property string focusedOutput: Niri.focusedOutput ?? ""

    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: focusedOutput
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput

    // Kept current while hidden, so nothing to latch on show; assigning it on show re-evaluated
    // the screen-dependent size/visibility and looped.
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput

    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    visible: Notifs.toasts.length > 0 || edge.shown
    color: "transparent"
    WlrLayershell.namespace: "sell-notifications"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
    exclusionMode: ExclusionMode.Ignore

    // Attached to a corner (or the top/bottom centre) of the screen: notifications.position.
    // The window is larger by the ear radius so the concave corners have room; only the panel
    // takes input.
    readonly property var pos: Nf.positionSpec(Config.get("notifications.position", "top-right"))
    anchors {
        top: win.pos.top
        bottom: win.pos.bottom
        left: win.pos.left
        right: win.pos.right
    }
    readonly property var insets: Theme.attachFor(screen ? screen.name : "")
    margins {
        top: win.pos.top ? insets.top : 0
        bottom: win.pos.bottom ? insets.bottom : 0
        left: win.pos.left ? insets.left : 0
        right: win.pos.right ? insets.right : 0
    }
    // room for the concave ears: one side in a corner, both sides when centred on an edge
    implicitWidth: 400 + Theme.padding.normal * 2 + Theme.panelRadius * (pos.edges.length === 1 ? 2 : 1)
    implicitHeight: column.implicitHeight + Theme.padding.normal * 2 + Theme.panelRadius + edge.clearTop + edge.clearBottom
    mask: Region { item: edge.panel }

    EdgePanel {
        id: edge
        edges: win.pos.edges
        from: win.pos.from
        useInsets: false
        open: Notifs.toasts.length > 0
        padding: Theme.padding.normal
        panelWidth: 400 + Theme.padding.normal * 2
        panelHeight: Math.min(height - clearTop - clearBottom, column.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: column

            width: parent.width
            spacing: Theme.spacing.small

            Repeater {
                // newest nearest the screen edge it grows from
                model: win.pos.bottom ? Notifs.toasts : Notifs.toasts.slice().reverse()

                NotificationCard {}
            }
        }
    }
}
