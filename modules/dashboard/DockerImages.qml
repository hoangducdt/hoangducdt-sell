import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../settings"

ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    SettingRow {
        icon: "download"; title: I18n.tr("Tải image")
        description: Docker.pulling === "" ? I18n.tr("Tên trên Docker Hub hoặc địa chỉ đầy đủ, vd nginx:latest")
            : I18n.tr("Đang tải %1").arg(Docker.pulling) + (Docker.pull.total ? "  ·  " + I18n.tr("%1 / %2 lớp").arg(Docker.pull.done).arg(Docker.pull.total) : "")
        TextBox { id: ref; visible: Docker.pulling === ""; boxWidth: 280; placeholder: "nginx:latest" }
        Chip { visible: Docker.pulling === ""; icon: "download"; text: I18n.tr("Tải"); enabled: ref.text.trim() !== ""; onClicked: if (Docker.pullImage(ref.text)) ref.text = "" }
        Chip { visible: Docker.pulling !== ""; icon: "close"; text: I18n.tr("Huỷ"); onClicked: Docker.cancelPull() }
    }
    Repeater {
        model: ScriptModel { objectProp: "ref"; values: Docker.store.images }
        StyledRect {
            id: row
            required property var modelData
            readonly property bool used: Docker.imageUsed(modelData)
            readonly property bool opened: Docker.layersOf === modelData.id
            Layout.fillWidth: true
            implicitHeight: col.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            ColumnLayout {
                id: col
                anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: row.modelData.dangling ? "help" : "layers"; color: row.used ? Theme.colors.m3primary : Theme.colors.m3outline }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { text: row.modelData.dangling ? I18n.tr("Image không tên") : row.modelData.ref; font.weight: Font.DemiBold; elide: Text.ElideMiddle; Layout.fillWidth: true }
                        StyledText {
                            text: [row.modelData.size, row.used ? I18n.tr("đang dùng") : I18n.tr("không dùng"), row.modelData.created, row.modelData.short].filter(Boolean).join("  ·  ")
                            size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; Layout.fillWidth: true
                        }
                    }
                    IconButton { visible: !row.modelData.dangling; disabled: Docker.pulling !== ""; icon: "update"; tooltip: I18n.tr("Tải bản mới của image này"); onClicked: Docker.pullImage(row.modelData.ref) }
                    IconButton { icon: row.opened ? "expand_less" : "stacks"; tooltip: I18n.tr("Xem các lớp"); onClicked: row.opened ? Docker.hideLayers() : Docker.showLayers(row.modelData.id) }
                    ConfirmChip {
                        visible: !row.used; enabled: Docker.busy === ""
                        idleIcon: "delete"; label: I18n.tr("Xoá"); confirmLabel: I18n.tr("Bấm lần nữa để xoá")
                        onConfirmed: Docker.removeImage(row.modelData.ref)
                    }
                }
                Repeater {
                    model: row.opened ? Docker.layers.filter(l => !l.empty) : []
                    RowLayout {
                        id: layer
                        required property var modelData
                        Layout.fillWidth: true
                        spacing: Theme.spacing.normal
                        StyledText { Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: layer.modelData.size; size: "small" }
                        StyledText { Layout.fillWidth: true; text: layer.modelData.by; textFormat: Text.PlainText; size: "small"; font.family: Theme.monoFamily; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
                    }
                }
            }
        }
    }
    StyledText { visible: !Docker.store.images.length; text: I18n.tr("Chưa có image nào"); color: Theme.colors.m3onSurfaceVariant }
}
