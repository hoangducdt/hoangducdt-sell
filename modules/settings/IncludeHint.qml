import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

// Shown when the niri config does not include the fragment this page writes.
StyledRect {
    id: root
    property string file
    visible: NiriConf.included[file] === false
    Layout.fillWidth: true
    implicitHeight: row.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: Qt.alpha(Theme.colors.m3tertiary, 0.14)
    RowLayout {
        id: row
        anchors.fill: parent
        anchors.margins: Theme.padding.normal
        spacing: Theme.spacing.normal
        MaterialIcon { icon: "info"; color: Theme.colors.m3tertiary }
        StyledText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            size: "small"
            text: NiriConf.addResult || (I18n.tr("Niri chưa đọc \"") + root.file + I18n.tr("\" nên thay đổi ở đây chưa có tác dụng. Bấm \"Tự thêm include\" (có sao lưu + kiểm tra hợp lệ) hoặc tự thêm vào ~/.config/niri/config.kdl."))
        }
        Chip { text: I18n.tr("Tự thêm include"); icon: "add_link"; selected: true; onClicked: NiriConf.addIncludes() }
        Chip { text: I18n.tr("Chép"); icon: "content_copy"; onClicked: NiriConf.copyIncludes() }
        Chip { text: I18n.tr("Kiểm tra lại"); icon: "refresh"; onClicked: NiriConf.checkIncludes() }
    }
}
