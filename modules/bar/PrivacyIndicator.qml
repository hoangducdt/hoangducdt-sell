import QtQuick
import qs.theme
import qs.services
import qs.components

// Shown while an app uses the microphone, the camera or shares the screen (the most sensitive kind's
// icon, the apps' names). Sits with the REC chip (bar module "record").
BarChip {
    readonly property var s: Privacy.summary
    readonly property bool shown: !!s
    visible: shown
    icon: s?.icon ?? "mic"
    text: !s ? "" : s.apps.length ? s.apps.map(a => a === "?" ? I18n.tr("ứng dụng không rõ") : a).join(", ") : s.kind === "screen" ? I18n.tr("Đang chia sẻ màn hình") : ""
    active: true
    color: s?.kind === "mic" ? Theme.colors.m3tertiary : Theme.colors.m3error
}
