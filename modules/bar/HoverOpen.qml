import QtQuick
import qs.config
import qs.services

Item {
    id: root
    property bool isOpen: false
    signal open()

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
