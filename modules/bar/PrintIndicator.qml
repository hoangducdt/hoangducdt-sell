import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/printers.js" as P

BarChip {
    id: chip
    readonly property bool shown: Printers.jobs.length > 0
    visible: shown
    icon: "print"
    active: true
    color: Theme.colors.m3tertiary
    text: String(Printers.jobs.length)
    Component.onCompleted: Printers.chip = true
    onClicked: ShellState.openSyspanel("printers")
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: P.chipTip(Printers.jobs, x => I18n.tr(x))
        hint: I18n.tr("bấm để xem hàng đợi")
    }
}
