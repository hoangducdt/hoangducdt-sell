import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/winthumb.js" as T

// 6.136.1: a dock app's windows while its icon is hovered (ShellState.winPreview): a row of WinThumb
// growing out of the dock (DockMerge), centred on the icon. One PanelWindow per screen (Variants) so
// `screen` is never reassigned while a Wayland surface is visible (Qt 6.12).
Variants {
    model: Quickshell.screens

    PanelWindow {
        id: win
        required property ShellScreen modelData

        readonly property var req: ShellState.winPreview && ShellState.winPreview.screen === modelData.name ? ShellState.winPreview : null
        property real lastX: 0
        onReqChanged: if (req) lastX = req.x
        readonly property string appKey: String(req?.item?.appId ?? "").toLowerCase()
        readonly property var wins: appKey ? T.windowsOf(Niri.windows.filter(w => String(w.app_id ?? "").toLowerCase() === appKey).map(w => w.id), Niri.windows) : []
        PreviewHold {
            id: hold
            req: win.req
            iconIn: ShellState.winPreviewIcon
            cardIn: hover.hovered
            allowed: win.wins.length > 0 && ShellState.openPanel === ""
            onExpired: if (ShellState.winPreview?.screen === win.modelData.name) ShellState.winPreview = null
        }
        readonly property bool open: hold.open

        visible: open || card.shown
        screen: modelData
        color: "transparent"
        WlrLayershell.namespace: "sell-dockwindows"
        // under the dock (Overlay meanwhile): it draws the dock's shape with its own (DockMerge)
        WlrLayershell.layer: WlrLayer.Top
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        anchors { top: true; bottom: true; left: true; right: true }
        mask: Region { item: card.panel }
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null

        DockMerge { id: merge; panelCard: card; screenName: win.modelData.name }

        EdgePanel {
            id: card
            drawShape: !merge.active
            edges: [Theme.dockEdgeFor(win.modelData.name)]
            align: "at"
            at: win.req ? win.req.x : win.lastX
            lift: Math.max(0, (ShellState.dockSpans[win.modelData.name]?.reach ?? 0) - (insets[from] ?? 0))
            open: win.open
            padding: Theme.padding.small
            panelWidth: row.implicitWidth + Theme.padding.small * 2
            panelHeight: row.implicitHeight + Theme.padding.small * 2

            HoverHandler { id: hover }
            Row {
                id: row
                spacing: Theme.spacing.small
                Repeater {
                    model: win.wins
                    onItemAdded: (i, it) => hold.thumbs = hold.thumbs.concat([it])
                    onItemRemoved: (i, it) => hold.thumbs = hold.thumbs.filter(t => t !== it)
                    WinThumb {
                        required property var modelData
                        win: modelData
                        onPicked: { Niri.focusWindow(modelData.id); ShellState.winPreview = null; }
                    }
                }
            }
        }
    }
}
