import QtQuick
import qs.theme
import qs.services
import qs.components

// Bar module "osk" (6.54.1): the on-screen keyboard on / off (Osk.toggle, modules/osk/OskPanel.qml).
BarChip {
    id: root
    icon: "keyboard"
    active: Osk.open
    onClicked: Osk.toggle()
    HoverHandler { id: hover }
    BarInfo {
        target: root
        hovered: hover.hovered
        title: Osk.open ? I18n.tr("Tắt bàn phím ảo") : I18n.tr("Bật bàn phím ảo")
        text: Osk.available ? "" : I18n.tr("Cần wtype")
    }
}
