import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

BarChip {
    id: chip
    readonly property var s: Privacy.summary
    readonly property bool shown: !!s
    visible: shown
    icon: s?.icon ?? "mic"
    text: !s ? "" : s.apps.length ? s.apps.map(a => a === "?" ? I18n.tr("ứng dụng không rõ") : a).join(", ") : s.kind === "screen" ? I18n.tr("Đang chia sẻ màn hình") : ""
    active: true
    trailing: s && Privacy.usage?.mic?.length > 0 ? bars : null
    Component { id: bars; MicBars { color: chip.foreground } }
    color: s?.kind === "mic" || s?.kind === "location" ? Theme.colors.m3tertiary : Theme.colors.m3error
    onClicked: {
        if (s?.kind !== "screen") return;
        const sn = QsWindow.window?.screen?.name ?? "";
        const p = chip.mapToItem(null, chip.width / 2, chip.height / 2);
        if (ShellState.openPanel === "castmenu") ShellState.close();
        else ShellState.showCastMenu(Theme.barVerticalFor(sn) ? p.y : p.x, sn);
    }
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered && (chip.s?.kind === "mic")
        text: chip.s?.icon === "mic_off" ? I18n.tr("Micro của máy đang tắt") : I18n.tr("Mức tiếng vào micro của máy")
    }
}
