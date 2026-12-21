import QtQuick
import qs.theme
import qs.services
import qs.components

BarChip {
    id: chip
    readonly property bool shown: A11y.orca.running
    visible: shown
    icon: "record_voice_over"
    active: true
    color: Theme.colors.m3tertiary
    onClicked: ShellState.openSyspanel("a11y")
    HoverHandler { id: hover }
    BarInfo { target: chip; hovered: hover.hovered; text: I18n.tr("Orca đang đọc màn hình · Mod+Alt+S để tắt") }
}
