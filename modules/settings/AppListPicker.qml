import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

// 6.155.6: a list of app-ids / patterns shown as removable chips (with each app's icon when known)
// paired with the shared visual AppPicker underneath.
ColumnLayout {
    id: root

    property var items: []
    property var extra: []
    property string title: I18n.tr("Thêm ứng dụng")
    property string placeholder: I18n.tr("Gõ tên ứng dụng để lọc, hoặc app-id / mẫu (*) rồi Enter")
    property int maxListHeight: 220
    signal added(string id)
    signal removed(string id)

    spacing: Theme.spacing.small

    Flow {
        visible: (root.items ?? []).length > 0
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.items ?? []
            StyledRect {
                id: tag
                required property string modelData
                readonly property var entry: Apps.lookup(modelData)
                implicitWidth: Math.min(280, row.implicitWidth + Theme.padding.normal * 2)
                implicitHeight: 34
                radius: Theme.rounding.full
                color: Theme.colors.m3secondaryContainer
                RowLayout {
                    id: row
                    anchors.centerIn: parent
                    spacing: 6
                    IconImage {
                        visible: !!tag.entry
                        implicitSize: 18
                        source: Icons.path(tag.entry?.icon ?? "", "application-x-executable")
                    }
                    MaterialIcon {
                        visible: !tag.entry
                        icon: "apps"
                        font.pixelSize: 16
                        color: Theme.colors.m3onSecondaryContainer
                    }
                    StyledText {
                        text: tag.entry ? tag.entry.name : tag.modelData
                        size: "small"
                        color: Theme.colors.m3onSecondaryContainer
                        elide: Text.ElideRight
                        Layout.maximumWidth: 190
                    }
                    IconButton {
                        icon: "close"
                        padding: 2
                        iconSize: 14
                        onClicked: root.removed(tag.modelData)
                    }
                }
            }
        }
    }

    AppPicker {
        Layout.fillWidth: true
        title: root.title
        placeholder: root.placeholder
        exclude: root.items ?? []
        extra: root.extra
        maxListHeight: root.maxListHeight
        onPicked: id => root.added(id)
    }
}
