import QtQuick
import "../lib/focusview.js" as FocusView

Item {
    id: root

    readonly property bool isFocusFence: true
    readonly property Item held: Window.activeFocusItem
    property Item last: null

    onHeldChanged: Qt.callLater(keep)
    function keep(): void {
        if (!visible || !held) return;
        if (FocusView.inside(held, parent)) { last = held; return; }
        if (!FocusView.tabbed(held) || FocusView.fenced(held)) return;
        const next = FocusView.turn(FocusView.stops(parent), last);
        (next ?? parent).forceActiveFocus(Qt.TabFocusReason);
    }
}
