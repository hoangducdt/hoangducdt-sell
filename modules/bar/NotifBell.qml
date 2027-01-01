import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as Nf

BarChip {
    id: chip
    readonly property var b: Nf.bell(Notifs.dnd, Notifs.history.length)
    icon: b.icon
    text: b.text
    active: Notifs.dnd
    buttons: Qt.LeftButton | Qt.RightButton
    onClicked: m => {
        if (m.button === Qt.RightButton) Notifs.toggleDnd("bell");
        else ShellState.openSyspanel("notifs");
    }
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: Notifs.dnd ? I18n.tr("Không làm phiền đang bật") : I18n.tr("Thông báo") + (Notifs.history.length ? " · " + Notifs.history.length : "")
        hint: I18n.tr("Bấm: thông báo · chuột phải: Không làm phiền")
    }
}
