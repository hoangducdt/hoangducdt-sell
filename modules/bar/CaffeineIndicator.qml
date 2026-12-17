import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/caffeine.js" as Caf

// While "keep the screen on" is on (Idle.caffeine, or by itself for an app in idle.caffeineApps —
// 6.2): a coffee chip, so it isn't forgotten, with the time left when it has a limit. Click turns it
// off (by hand only: the app rule follows its windows); scroll ±15 min. Sits with the REC / privacy
// chips (bar module "record").
BarChip {
    id: chip
    readonly property bool shown: Idle.keptOn
    visible: shown
    icon: "coffee"
    active: true
    color: Theme.colors.m3secondary
    text: Idle.caffeine ? Caf.label(Idle.caffeineLeft) : ""
    onClicked: if (Idle.caffeine) Idle.setCaffeine(false, 0)
    WheelHandler {
        enabled: Idle.caffeine
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        onWheel: e => { if (e.angleDelta.y !== 0) Idle.scrollCaffeine(e.angleDelta.y > 0 ? 1 : -1); }
    }
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: Idle.caffeine
            ? (Idle.caffeineLeft > 0 ? I18n.tr("Giữ màn hình sáng thêm ") + Caf.label(Idle.caffeineLeft) : I18n.tr("Giữ màn hình sáng tới khi tắt"))
            : I18n.tr("Giữ màn hình sáng vì đang mở ứng dụng trong danh sách")
        hint: Idle.caffeine ? I18n.tr("bấm để tắt, cuộn ±15 phút") : ""
    }
}
