import QtQuick
import qs.theme
import qs.services
import qs.components

// 6.16: an app keeps the machine from sleeping / the screen on (logind inhibitor, services/Inhibitors.qml).
// Hover: who and why; click: the list in the system panel (where one can be ended). "record" slot.
BarChip {
    id: chip
    readonly property bool shown: Inhibitors.list.length > 0
    visible: shown
    icon: "bedtime_off"
    active: true
    color: Theme.colors.m3tertiary
    text: Inhibitors.list.length > 1 ? String(Inhibitors.list.length) : ""
    onClicked: ShellState.openSyspanel("main")
    Component.onCompleted: Inhibitors.users++
    Component.onDestruction: Inhibitors.users--
    HoverHandler { id: hover }
    Tooltip {
        target: chip
        hovered: hover.hovered
        text: I18n.tr("Đang chặn ngủ / tắt màn hình: ") + Inhibitors.list.map(x => x.who + (x.why ? " (" + x.why + ")" : "")).join(", ")
    }
}
