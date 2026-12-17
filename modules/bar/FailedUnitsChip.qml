import QtQuick
import qs.theme
import qs.services
import qs.components

// 6.121: systemd units that failed (system + user, services/FailedUnits.qml) — their number; the tooltip
// lists them. Click: the dashboard's journal on the first one. Sits with the REC / privacy chips
// (bar module "record").
BarChip {
    id: chip
    readonly property bool shown: FailedUnits.units.length > 0
    visible: shown
    icon: "error"
    active: true
    color: Theme.colors.m3error
    text: String(FailedUnits.units.length)
    onClicked: FailedUnits.showLog()
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: I18n.tr("Unit systemd lỗi:")
        text: FailedUnits.tip
        hint: I18n.tr("bấm để xem nhật ký")
    }
}
