import QtQuick
import "../lib/focusview.js" as FocusView

Item {
    id: root

    property bool active: true
    property var home: null
    readonly property Item held: Window.activeFocusItem

    function take(): void {
        if (active && !Window.activeFocusItem) home ? home() : forceActiveFocus();
    }
    function reveal(item: Item): void {
        for (let v = item.parent; v; v = v.parent) {
            if (v.contentItem === undefined || v.contentY === undefined || v.flickableDirection === undefined) continue;
            if (v.contentHeight <= v.height) continue;
            const y = item.mapToItem(v.contentItem, 0, 0).y;
            v.contentY = FocusView.shift(y, item.height, v.contentY, v.height, v.contentHeight, 12);
        }
    }

    onActiveChanged: if (active) Qt.callLater(take)
    onHeldChanged: {
        if (!held) Qt.callLater(take);
        else if (held.activeFocusOnTab) reveal(held);
    }
    Component.onCompleted: Qt.callLater(take)
}
