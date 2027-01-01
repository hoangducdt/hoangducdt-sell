import QtQuick
import "../lib/focusview.js" as FocusView

Item {
    id: root

    readonly property bool isFocusFence: true
    readonly property Item held: Window.activeFocusItem
    property Item last: null

    onHeldChanged: Qt.callLater(keep)
    onVisibleChanged: if (visible) Qt.callLater(keep)
    Component.onCompleted: if (visible) Qt.callLater(keep)
    function keep(): void {
        if (!visible || FocusView.fenced(held)) return;
        if (FocusView.inside(held, parent)) { last = held; return; }
        const next = FocusView.tabbed(held) && last ? FocusView.turn(FocusView.stops(parent), last) : null;
        (next ?? parent).forceActiveFocus(next ? Qt.TabFocusReason : Qt.OtherFocusReason);
    }
}
