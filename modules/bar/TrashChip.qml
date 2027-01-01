import QtQuick
import qs.services
import qs.components

BarChip {
    id: chip
    readonly property bool shown: Trash.count > 0
    visible: shown
    icon: "delete"
    text: String(Trash.count)
    buttons: Qt.LeftButton | Qt.RightButton
    onClicked: m => {
        if (m.button === Qt.RightButton) { ShellState.settingsPage = "Chung"; ShellState.settingsOpen = true; }
        else Trash.open();
    }
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: I18n.tr("Thùng rác: %1 mục").arg(Trash.count)
        hint: I18n.tr("Bấm: mở · chuột phải: khôi phục / đổ")
    }
}
