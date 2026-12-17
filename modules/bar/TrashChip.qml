import QtQuick
import qs.services
import qs.components

// 6.28: bar module "trash" — shown while the trash holds something, with the count. Click: the trash in
// the file manager; right click: Settings → General (restore, empty).
BarChip {
    id: chip
    visible: Trash.count > 0
    icon: "delete"
    text: String(Trash.count)
    onClicked: m => {
        if (m.button === Qt.RightButton) { ShellState.settingsPage = "Chung"; ShellState.settingsOpen = true; }
        else Trash.open();
    }
    HoverHandler { id: hover }
    Tooltip {
        target: chip
        hovered: hover.hovered
        text: I18n.tr("Thùng rác: %1 mục").arg(Trash.count) + " · " + I18n.tr("Bấm: mở · chuột phải: khôi phục / đổ")
    }
}
