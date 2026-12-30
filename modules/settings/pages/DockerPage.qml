import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/dockersetup.js" as S

ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    Component.onCompleted: DockerSetup.acquire()
    Component.onDestruction: DockerSetup.release()

    readonly property var st: DockerSetup.st

    StyledText {
        visible: page.st.known && !page.st.installed
        Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Máy này chưa cài Docker")
    }
    ColumnLayout {
        visible: page.st.installed
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        SectionTitle { text: "Dịch vụ Docker" }
        SettingRow {
            id: serviceRow
            readonly property int up: Docker.data.containers.filter(c => c.state === "running").length
            readonly property bool ask: Docker.data.state !== "ok" || up > 0
            readonly property string warn: up > 0 ? I18n.tr("Dừng %1 container?").arg(up) : I18n.tr("Dừng mọi container?")
            property bool stopping: false
            icon: "deployed_code"; title: I18n.tr("Chạy Docker")
            description: page.st.refused && !page.st.active ? I18n.tr(page.st.refused) : page.st.gone && page.st.work === null ? I18n.tr("Ổ chứa %1 chưa được gắn nên Docker không chạy").arg(page.st.dir) : stopping ? I18n.tr("Bấm nút cảnh báo để dừng thật") : page.st.active ? I18n.tr("Đang chạy") : I18n.tr("Đã dừng — mọi container cũng dừng")
            Chip {
                visible: serviceRow.stopping && page.st.active; enabled: !DockerSetup.busy; selected: true
                icon: "warning"; text: serviceRow.warn
                onClicked: { serviceRow.stopping = false; DockerSetup.service("stop"); }
            }
            ConfirmChip {
                visible: page.st.active && !serviceRow.stopping; enabled: !DockerSetup.busy
                idleIcon: "restart_alt"; label: I18n.tr("Khởi động lại"); confirmLabel: serviceRow.warn
                onConfirmed: DockerSetup.service("restart")
            }
            StyledSwitch {
                real: page.st.active; enabled: !DockerSetup.busy
                onToggled: { if (checked) DockerSetup.service("start"); else if (serviceRow.ask) serviceRow.stopping = true; else DockerSetup.service("stop"); }
            }
            Timer { interval: 6000; running: serviceRow.stopping; onTriggered: serviceRow.stopping = false }
        }
        SettingRow {
            icon: "power_settings_new"; title: I18n.tr("Tự chạy Docker khi khởi động")
            description: I18n.tr("Container đặt tự khởi động sẽ chạy cùng máy")
            StyledSwitch { real: page.st.enabled; enabled: !DockerSetup.busy; onToggled: DockerSetup.service(checked ? "enable" : "disable") }
        }

        SectionTitle { text: "Dữ liệu Docker" }
        StyledText {
            visible: DockerSetup.error !== ""
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
            text: DockerSetup.error
        }
        SettingRow {
            icon: "folder"; title: I18n.tr("Thư mục dữ liệu Docker")
            description: I18n.tr("Nơi giữ image, container và volume — nên chọn ổ còn nhiều chỗ") + (page.st.free ? " · " + I18n.tr("ổ còn trống %1").arg(S.bytes(page.st.free)) : "")
            PathBox {
                id: dirBox
                folder: true; boxWidth: 300; enabled: !DockerSetup.busy
                text: DockerSetup.folder; title: I18n.tr("Thư mục dữ liệu Docker")
                onCommitted: p => DockerSetup.pick(p)
                Connections { target: DockerSetup; function onSettled(): void { dirBox.text = Qt.binding(() => DockerSetup.folder); } }
            }
            Chip { visible: page.st.dir !== "" && page.st.old === ""; text: I18n.tr("Về mặc định"); icon: "undo"; enabled: !DockerSetup.busy; onClicked: DockerSetup.reset() }
        }
        SettingRow {
            id: planRow
            readonly property var p: DockerSetup.pending
            visible: p !== null
            icon: "drive_file_move"
            title: p?.action === "adopt" ? I18n.tr("Dùng dữ liệu Docker có sẵn ở %1?").arg(p.dir) : I18n.tr("Chuyển dữ liệu Docker sang %1?").arg(p?.dir ?? "")
            description: (p?.action === "adopt" ? I18n.tr("Image và container hiện tại được cất lại, không gộp vào.") : I18n.tr("Dữ liệu được chép sang; bản cũ giữ lại tới khi bạn xoá."))
                + " " + I18n.tr("Mọi container dừng trong lúc chuyển.") + (p?.free ? " " + I18n.tr("Ổ đích còn trống %1.").arg(S.bytes(p.free)) : "") + (p?.weak ? " " + I18n.tr("Lưu ý: tài khoản nào ghi được vào %1 thì thay được dữ liệu Docker này.").arg(p.weak) : "")
            Chip { text: planRow.p?.action === "adopt" ? I18n.tr("Dùng") : I18n.tr("Chuyển"); icon: "check"; selected: true; enabled: !DockerSetup.busy; opacity: enabled ? 1 : 0.4; onClicked: DockerSetup.apply() }
            Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: DockerSetup.drop() }
        }
        SettingRow {
            readonly property var w: page.st.work
            visible: w !== null
            icon: "sync"; title: I18n.tr("Đang chuyển dữ liệu Docker")
            description: w === null ? "" : w.step === "copy" ? I18n.tr("Đang chép: %1 / %2").arg(S.bytes(w.done)).arg(S.bytes(w.total)) + (w.percent >= 0 ? " · " + w.percent + "%" : "")
                : w.step === "restore" ? I18n.tr("Gặp lỗi, đang trả lại như cũ") : w.step === "clean" ? I18n.tr("Đang xoá bản cũ") : I18n.tr("Đang dừng / chạy lại Docker")
        }
        SettingRow {
            id: oldRow
            property bool sure: false
            visible: page.st.old !== "" && page.st.work === null
            icon: "folder_delete"; title: I18n.tr("Bản dữ liệu Docker ở chỗ cũ")
            description: I18n.tr("Còn ở %1 và vẫn chiếm chỗ. Kiểm tra Docker chạy ổn rồi hãy xoá — xoá xong không lấy lại được.").arg(page.st.old)
            Chip {
                icon: oldRow.sure ? "delete_forever" : "delete"; enabled: !DockerSetup.busy
                text: oldRow.sure ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Xoá bản cũ")
                onClicked: { if (oldRow.sure) DockerSetup.clean(); oldRow.sure = !oldRow.sure; }
            }
        }
        DockerAutoSection {}
    }
}
