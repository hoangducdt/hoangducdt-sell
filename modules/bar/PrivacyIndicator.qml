import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// Shown while an app uses the microphone, the camera, the location (6.112.1) or shares the screen (the most sensitive kind's
// icon, the apps' names). Sits with the REC chip (bar module "record"). While the screen is shared a
// click opens the screen-share menu (CastMenu: switch niri's dynamic cast target, stop the cast — 5.76).
BarChip {
    id: chip
    readonly property var s: Privacy.summary
    readonly property bool shown: !!s
    visible: shown
    icon: s?.icon ?? "mic"
    text: !s ? "" : s.apps.length ? s.apps.map(a => a === "?" ? I18n.tr("ứng dụng không rõ") : a).join(", ") : s.kind === "screen" ? I18n.tr("Đang chia sẻ màn hình") : ""
    active: true
    color: s?.kind === "mic" || s?.kind === "location" ? Theme.colors.m3tertiary : Theme.colors.m3error
    onClicked: {
        if (s?.kind !== "screen") return;
        const sn = QsWindow.window?.screen?.name ?? "";
        const p = chip.mapToItem(null, chip.width / 2, chip.height / 2);
        if (ShellState.openPanel === "castmenu") ShellState.close();
        else ShellState.showCastMenu(Theme.barVerticalFor(sn) ? p.y : p.x, sn);
    }
}
