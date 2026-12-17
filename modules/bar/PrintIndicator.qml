import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/printers.js" as P

// 6.68.1: while something is in the print queue — a printer chip with the number of jobs (services/Printers.qml,
// read every 10 s once there is a printer). Click: the system panel's Printers page. Sits with the REC /
// privacy chips (bar module "record").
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
