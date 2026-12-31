import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../files"
import "../../../lib/shareask.js" as S

StyledRect {
    id: root

    required property var source
    property bool selected: false
    readonly property bool usb: source.kind === S.USB
    readonly property bool target: S.isTarget(source)
    readonly property var entry: usb || target ? null : S.entryOf(source.app, DesktopEntries.applications.values)
    signal clicked

    implicitHeight: 56
    radius: Theme.rounding.normal
    color: selected ? Theme.tint(Theme.colors.m3secondaryContainer) : Theme.tint(Theme.colors.m3surfaceContainer)
    border.width: selected ? 2 : 0
    border.color: Theme.colors.m3primary

    RowLayout {
        anchors.fill: parent
        anchors.margins: Theme.padding.normal
        spacing: Theme.spacing.normal
        SysIcon { size: 32; names: root.entry ? [root.entry.icon] : []; fallback: root.usb ? "usb" : root.target ? "cast" : "web_asset" }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0
            StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: root.target ? I18n.tr("Đổi được trong lúc chia sẻ") : root.source.title || root.source.app }
            StyledText {
                Layout.fillWidth: true
                elide: Text.ElideRight
                font.pixelSize: Theme.fontSize.small
                color: Theme.colors.m3onSurfaceVariant
                text: root.target ? I18n.tr("Chọn cửa sổ hoặc màn hình bằng phím tắt của niri") : root.entry ? root.entry.name : root.source.app
            }
        }
        MaterialIcon { visible: root.selected; icon: "check_circle"; fill: 1; color: Theme.colors.m3primary }
    }
    StateLayer { onActivated: root.clicked() }
}
