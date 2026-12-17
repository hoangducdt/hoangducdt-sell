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
// growing out of the dock (DockMerge), centred on the icon. Only the row takes the pointer; it stays
// while the pointer is on the icon or the row, and slides in once the pictures are taken (so they
// never show the row itself). Click: that window.
PanelWindow {
    id: win

    readonly property var req: ShellState.winPreview
    readonly property string appKey: String(req?.item?.appId ?? "").toLowerCase()
    readonly property var wins: appKey ? T.windowsOf(Niri.windows.filter(w => String(w.app_id ?? "").toLowerCase() === appKey).map(w => w.id), Niri.windows) : []
    // the pointer on the icon or on the row; crossing between them (or a short slip off) keeps it a moment
    readonly property bool pointerIn: ShellState.winPreviewIcon || hover.hovered
    onPointerInChanged: if (pointerIn) linger.stop(); else linger.restart()
    readonly property bool wanted: !!req && wins.length > 0 && ShellState.openPanel === "" && (pointerIn || linger.running)
    // every picture in (or a short wait): then slide in
    property bool waited: false
    readonly property bool ready: waited || thumbs.every(t => t.ready)
    property var thumbs: []
    readonly property bool open: wanted && ready
    onReqChanged: { waited = false; wait.restart(); }

    Timer { id: wait; interval: 350; onTriggered: win.waited = true }
    Timer { id: linger; interval: 280; onTriggered: if (!win.pointerIn) ShellState.winPreview = null }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (win.req?.screen ?? "")) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dockwindows"
    // under the dock (Overlay meanwhile): it draws the dock's shape with its own (DockMerge)
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }
    mask: Region { item: card.panel }
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null

    DockMerge { id: merge; panelCard: card; screenName: win.req?.screen ?? "" }

    EdgePanel {
        id: card
        drawShape: !merge.active
        edges: [Theme.dockEdgeFor(win.req?.screen ?? "")]
        align: "at"
        at: win.req?.x ?? 0
        lift: Math.max(0, (ShellState.dockSpans[win.req?.screen ?? ""]?.reach ?? 0) - (insets[from] ?? 0))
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
                onItemAdded: (i, it) => win.thumbs = win.thumbs.concat([it])
                onItemRemoved: (i, it) => win.thumbs = win.thumbs.filter(t => t !== it)
                WinThumb {
                    required property var modelData
                    win: modelData
                    onPicked: { Niri.focusWindow(modelData.id); ShellState.winPreview = null; }
                }
            }
        }
    }
}
