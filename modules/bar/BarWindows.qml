import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components
import "../dock"

Variants {
    model: Quickshell.screens

    PanelWindow {
        id: host
        required property ShellScreen modelData

        readonly property var req: ShellState.barPreview && ShellState.barPreview.screen === modelData?.name ? ShellState.barPreview : null
        property real lastX: 0
        onReqChanged: if (req) lastX = req.x
        readonly property var target: req ? Niri.windows.find(w => w.id === req.id) ?? null : null
        PreviewHold {
            id: hold
            req: host.req
            iconIn: ShellState.barPreviewIcon
            cardIn: hover.hovered
            allowed: !!host.target && ShellState.openPanel === ""
            thumbs: thumb.item ? [thumb.item] : []
            onExpired: if (ShellState.barPreview?.screen === (host.modelData?.name ?? "")) ShellState.barPreview = null
        }

        visible: hold.open || card.shown
        screen: modelData
        color: "transparent"
        WlrLayershell.namespace: "sell-barwindows"
        WlrLayershell.layer: WlrLayer.Top
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        anchors { top: true; bottom: true; left: true; right: true }
        mask: Region { item: card.panel }
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? card.blurShape : null

        EdgePanel {
            id: card
            edges: [Theme.barEdgeFor(host.modelData?.name ?? "")]
            align: "at"
            at: host.req ? host.req.x : host.lastX
            open: hold.open
            padding: Theme.padding.small
            panelWidth: (thumb.item?.implicitWidth ?? 0) + Theme.padding.small * 2
            panelHeight: (thumb.item?.implicitHeight ?? 0) + Theme.padding.small * 2

            HoverHandler { id: hover }
            Loader {
                id: thumb
                active: !!host.target
                sourceComponent: WinThumb {
                    win: host.target
                    onPicked: { Niri.focusWindow(host.target.id); ShellState.barPreview = null; }
                }
            }
        }
    }
}
