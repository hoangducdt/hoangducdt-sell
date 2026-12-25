import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../settings"

ColumnLayout {
    id: root
    property bool networks: false
    readonly property var rows: networks ? Docker.store.networks : Docker.store.volumes
    spacing: Theme.spacing.small

    StyledText {
        visible: !root.networks
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Volume giữ dữ liệu của container (cơ sở dữ liệu, tệp tải lên…). Xoá là mất hẳn.")
    }
    Repeater {
        model: ScriptModel { objectProp: "name"; values: root.rows }
        SettingRow {
            id: row
            required property var modelData
            icon: root.networks ? "lan" : "database"
            title: modelData.name
            description: root.networks ? [modelData.driver, modelData.internal ? I18n.tr("chỉ nội bộ") : "", modelData.fixed ? I18n.tr("có sẵn của Docker") : modelData.used ? I18n.tr("đang dùng") : I18n.tr("không dùng")].filter(Boolean).join("  ·  ")
                : modelData.size + "  ·  " + (modelData.used ? I18n.tr("đang dùng") : I18n.tr("không dùng"))
            ConfirmChip {
                visible: !row.modelData.used && !row.modelData.fixed; enabled: Docker.busy === ""
                idleIcon: "delete"; confirmIcon: "delete_forever"; label: I18n.tr("Xoá")
                confirmLabel: root.networks ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Bấm lần nữa để xoá hẳn dữ liệu")
                onConfirmed: root.networks ? Docker.removeNetwork(row.modelData.id) : Docker.removeVolume(row.modelData.name)
            }
        }
    }
    StyledText { visible: !root.rows.length; text: I18n.tr("Chưa có volume nào"); color: Theme.colors.m3onSurfaceVariant }
}
