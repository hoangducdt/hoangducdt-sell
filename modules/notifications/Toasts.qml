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
    // the keyboard only when a popup has a reply field, and only once clicked (5.58)
    WlrLayershell.keyboardFocus: Notifs.toasts.some(n => n.hasInlineReply) ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None

    // Attached to a corner (or the top/bottom centre) of the screen: notifications.position. A
    // full-screen window like the other drawers, so the panel joins the bar the same way (frame
    // ears, or the liquid merge with a floating bar: EdgePanel needs screen coordinates for that);
    // only the panel takes input.
    readonly property var pos: Nf.positionSpec(Config.get("notifications.position", "top-right"))
    anchors { top: true; bottom: true; left: true; right: true }
    mask: Region { item: edge.panel }
    // Frosted like the other drawers when the theme is translucent (niri blurs behind it).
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
                // newest nearest the screen edge it grows from
                model: win.pos.bottom ? Notifs.toasts : Notifs.toasts.slice().reverse()

                NotificationCard {
                    required property int index
                    divider: index > 0
                }
            }
        }
    }
}
