import QtQuick
import qs.services
import qs.components

// 6.28: bar module "trash" — shown while the trash holds something, with the count. Click: the trash in
// the file manager; right click: Settings → General (restore, empty).
BarChip {
    id: chip
    readonly property bool shown: Trash.count > 0
    visible: shown
    icon: "delete"
    text: String(Trash.count)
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
