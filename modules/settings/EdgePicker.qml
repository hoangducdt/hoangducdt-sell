import QtQuick
import qs.config
import qs.theme
import qs.services
import "../../lib/dock.js" as D

// Screen edge for the bar or the dock: four mini screens with both drawn, the one being
// placed highlighted. Picking the other one's edge swaps the two (lib/dock.js placeEdges).
TilePicker {
    id: root
    property string which: "bar"          // bar | dock
    property string screen: ""            // "" = the common edges, else that screen's own (ScreenScope)
    readonly property string barEdge: Theme.barEdgeFor(screen)
    readonly property string dockEdge: Theme.dockEdgeFor(screen)
    readonly property bool dockOn: Config.get("dock.enabled", true)
    readonly property bool barOn: Theme.barOn

    tileWidth: 120
    previewHeight: 56
    value: which === "bar" ? barEdge : dockEdge
    options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") },
              { value: "left", label: I18n.tr("Trái") }, { value: "right", label: I18n.tr("Phải") }]
    preview: Rectangle {
        id: scr
        // where the bar and the dock would be if this tile were picked
        readonly property var placed: D.placeEdges(root.which, parent.optValue, root.barEdge, root.dockEdge)
        readonly property bool sel: parent.optSelected
        width: 84; height: 50
        radius: 5
        color: Theme.colors.m3surfaceContainerLow
        border.width: 1
        border.color: Theme.colors.m3outlineVariant
        Repeater {
            // [kind, edge, thickness, length share]
            model: [["bar", scr.placed.bar, 7, 1], ["dock", scr.placed.dock, 6, 0.45]]
                .filter(m => m[0] === "bar" ? root.barOn : root.dockOn)
            Rectangle {
                required property var modelData
                readonly property string e: modelData[1]
                readonly property bool v: e === "left" || e === "right"
                readonly property bool mine: modelData[0] === root.which
                readonly property real len: (v ? scr.height - 6 : scr.width - 6) * modelData[3]
                width: v ? modelData[2] : len
                height: v ? len : modelData[2]
                x: e === "right" ? scr.width - width - 3 : e === "left" ? 3 : (scr.width - width) / 2
                y: e === "bottom" ? scr.height - height - 3 : e === "top" ? 3 : (scr.height - height) / 2
                radius: 3
                color: mine ? (scr.sel ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant)
                            : Qt.alpha(Theme.colors.m3onSurfaceVariant, 0.35)
            }
        }
    }
    onPicked: v => {
        // the other one hidden: nothing to swap with
        if (which === "dock" && !barOn) { Config.setForScreen("dock", screen, "position", v); return; }
        if (which === "bar" && !dockOn) { Config.setForScreen("bar", screen, "position", v); return; }
        const p = D.placeEdges(which, v, barEdge, dockEdge);
        if (p.bar !== barEdge) Config.setForScreen("bar", screen, "position", p.bar);
        if (p.dock !== dockEdge || which === "dock") Config.setForScreen("dock", screen, "position", p.dock);
    }
}
