import QtQuick
import qs.config
import qs.services

// Put inside a bar module: resting the pointer on it opens its panel (bar.hoverOpen); the panel
// closes by itself once the pointer has left both (ShellState.hoverOpen).
Item {
    id: root
    property bool isOpen: false          // the panel this module opens is already up
    signal open()

    // the handler sits on the module itself: an Item stacked over the module (anchors.fill) took
    // every hover event from the module's own MouseArea / HoverHandlers (no hover tint, no tooltip;
    // a press then left the tooltip up for good)
    // counted once while hovered; let go when the pointer leaves, the module hides or goes away
    property bool counted: false
    function count(on: bool): void { if (on !== counted) { counted = on; ShellState.barHover(on); } }
    HoverHandler {
        id: hh
        parent: root.parent
        onHoveredChanged: {
            root.count(hovered && root.visible);
            if (hovered && Config.get("bar.hoverOpen", true)) dwell.restart(); else dwell.stop();
        }
    }
    onVisibleChanged: if (!visible) { count(false); dwell.stop(); }
    Component.onDestruction: if (counted) ShellState.barHover(false)
    Timer {
        id: dwell
        interval: Config.get("bar.hoverOpenDelay", 220)
        onTriggered: ShellState.hoverOpen(root.isOpen, () => root.open())
    }
}
