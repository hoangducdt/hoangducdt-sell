import QtQuick
import qs.theme
import qs.services
import qs.components

// 6.120: the Orca screen reader is running (services/A11y.qml). Click: the accessibility menu. Sits with
// the REC / privacy chips (bar module "record").
BarChip {
    id: chip
    readonly property bool shown: A11y.orca.running
    visible: shown
    icon: "record_voice_over"
    active: true
    color: Theme.colors.m3tertiary
    onClicked: ShellState.openSyspanel("a11y")
    HoverHandler { id: hover }
    Tooltip { target: chip; hovered: hover.hovered; text: I18n.tr("Orca đang đọc màn hình · Mod+Alt+S để tắt") }
}
