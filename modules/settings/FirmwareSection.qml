import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.108: firmware updates (services/Firmware.qml, fwupd): the devices fwupd can update, the release offered
// for each; "Check" also fetches new metadata; "Update" runs fwupdmgr in a terminal. Read when the tab shows.
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: if (visible && !Firmware.loaded) Firmware.check(false)
    Component.onCompleted: if (visible && !Firmware.loaded) Firmware.check(false)

    SectionTitle { text: I18n.tr("Firmware (fwupd)") }
    SettingRow {
        icon: "memory"; title: I18n.tr("Cập nhật firmware")
        description: Firmware.missing ? I18n.tr("Chưa cài fwupd — bấm Cài (có thể hỏi mật khẩu)")
            : Firmware.busy ? I18n.tr("Đang kiểm…")
            : !Firmware.loaded ? ""
            : Firmware.count ? I18n.tr("%1 thiết bị có bản mới").arg(Firmware.count) : I18n.tr("Đã mới nhất")
        InstallChip { visible: Firmware.missing; packages: ["fwupd"]; onInstalled: Firmware.check(true) }
        Chip { visible: !Firmware.missing; text: I18n.tr("Kiểm tra"); icon: "refresh"; enabled: !Firmware.busy; onClicked: Firmware.check(true) }
    }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        visible: Firmware.count > 0
        text: I18n.tr("Cập nhật chạy trong terminal (fwupdmgr hỏi xác nhận). Có bản cần khởi động lại để cài; đừng tắt máy giữa chừng.")
    }
    Repeater {
        model: Firmware.devices
        SettingRow {
            id: fwRow
            required property var modelData
            icon: modelData.update ? "system_update" : "check_circle"
            title: modelData.name + (modelData.vendor ? " · " + modelData.vendor : "")
            description: modelData.update
                ? modelData.version + " → " + modelData.update.version + (modelData.update.reboot ? I18n.tr(" · cần khởi động lại") : "")
                  + (modelData.update.summary ? " · " + modelData.update.summary : "")
                : modelData.version
            Chip {
                visible: !!fwRow.modelData.update
                text: I18n.tr("Cập nhật"); icon: "download"
                onClicked: Firmware.update(fwRow.modelData.id)
            }
        }
    }
    StyledText {
        visible: Firmware.loaded && !Firmware.missing && !Firmware.devices.length
        Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("fwupd không thấy thiết bị nào cập nhật được")
    }
}
