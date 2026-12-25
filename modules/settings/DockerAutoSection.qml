import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/dockerauto.js" as A
import "../../lib/dockersetup.js" as S

ColumnLayout {
    id: root
    spacing: Theme.spacing.small
    Component.onCompleted: { DockerAuto.acquire(); Docker.acquire(); DockerStacks.acquire(); }
    Component.onDestruction: { DockerAuto.release(); Docker.release(); DockerStacks.release(); }

    readonly property var a: DockerAuto.set
    readonly property var stacks: DockerStacks.list.filter(s => s.file !== "" && (s.saved || (a.update ?? []).includes(s.dir))).sort((x, y) => x.dir < y.dir ? -1 : 1)
    readonly property var names: Docker.data.containers.map(c => c.name).concat((a.backup ?? []).filter(n => !Docker.data.containers.some(c => c.name === n))).sort()

    readonly property string trouble: DockerAuto.error || (DockerAuto.stuck ? I18n.tr("Đã bật nhưng chưa chạy được") : "")

    SectionTitle { text: I18n.tr("Docker tự động") + (root.trouble ? "  ·  " + I18n.tr("có lỗi, xem cuối mục") : "") }
    SettingRow {
        icon: "notifications_active"; title: I18n.tr("Báo khi container gặp lỗi")
        description: I18n.tr("Tự dừng vì lỗi, hết RAM hoặc báo không khoẻ")
        StyledSwitch { real: root.a.watch === true; onToggled: DockerAuto.put("watch", checked) }
    }
    SettingRow {
        icon: "healing"; title: I18n.tr("Tự khởi động lại container không khoẻ")
        description: I18n.tr("Với container có kiểm tra sức khoẻ, tối đa 3 lần mỗi giờ")
        StyledSwitch { real: root.a.heal === true; onToggled: DockerAuto.put("heal", checked) }
    }
    SettingRow {
        icon: "new_releases"; title: I18n.tr("Báo khi image có bản mới")
        description: I18n.tr("Kiểm mỗi ngày, không tải về")
        StyledSwitch { real: root.a.check === true; onToggled: DockerAuto.put("check", checked) }
    }
    SettingRow {
        visible: root.stacks.length > 0
        icon: "update"; title: I18n.tr("Bộ tự cập nhật")
        description: I18n.tr("Chọn bộ được tải bản mới và chạy lại mỗi ngày. Bản mới không chạy được thì trả về bản cũ.")
        ChipFlow {
            model: root.stacks
            delegate: Chip {
                required property var modelData
                selected: (root.a.update ?? []).includes(modelData.dir); icon: selected ? "check" : "stacks"; text: modelData.name; tooltip: modelData.dir
                onClicked: DockerAuto.toggle("update", modelData.dir)
            }
        }
    }
    SettingRow {
        icon: "folder"; title: I18n.tr("Thư mục sao lưu Docker")
        description: I18n.tr("Nên ở ổ khác với dữ liệu Docker")
        PathBox { folder: true; boxWidth: 300; text: root.a.backupDir ?? ""; title: I18n.tr("Thư mục sao lưu Docker"); onCommitted: p => { if (DockerAuto.setBackupDir(p)) text = Qt.binding(() => root.a.backupDir ?? ""); } }
    }
    SettingRow {
        visible: (root.a.backupDir ?? "") !== "" && root.names.length > 0
        icon: "backup"; title: I18n.tr("Container được sao lưu mỗi ngày")
        description: I18n.tr("Chép mọi volume và thư mục của container; container tạm dừng trong lúc chép")
        ChipFlow {
            model: root.names
            delegate: Chip {
                required property string modelData
                selected: (root.a.backup ?? []).includes(modelData); icon: selected ? "check" : "deployed_code"; text: modelData
                onClicked: DockerAuto.toggle("backup", modelData)
            }
        }
    }
    SettingRow {
        visible: (root.a.backup ?? []).length > 0
        icon: "history"; title: I18n.tr("Số bản sao lưu giữ lại")
        Segmented { value: root.a.keep ?? 7; options: A.KEEPS.map(n => ({ value: n, label: String(n) })); onPicked: v => DockerAuto.put("keep", v) }
    }
    Repeater {
        model: DockerAuto.st.backups
        SettingRow {
            id: copies
            required property var modelData
            readonly property bool present: Docker.data.containers.some(c => c.name === modelData.name)
            readonly property bool mine: DockerAuto.restoring === modelData.name
            icon: "settings_backup_restore"; title: I18n.tr("Khôi phục %1").arg(modelData.name)
            description: mine ? I18n.tr("Đang khôi phục…") : present ? I18n.tr("Bấm bản muốn lấy lại. Container dừng một lúc; dữ liệu hiện tại được lưu thành một bản nữa trước khi thay.") : I18n.tr("Container không còn: tạo lại nó rồi khôi phục")
            ChipFlow {
                visible: copies.present
                Layout.preferredWidth: Math.max(naturalWidth, copies.width)
                model: copies.modelData.copies
                delegate: ConfirmChip {
                    required property var modelData
                    enabled: !DockerAuto.running && DockerAuto.restoring === ""
                    idleIcon: "history"
                    label: A.when(modelData.stamp) + "  ·  " + S.bytes(modelData.bytes)
                    confirmLabel: I18n.tr("Bấm lần nữa để khôi phục")
                    onConfirmed: DockerAuto.restore(copies.modelData.name, modelData.stamp)
                }
            }
        }
    }
    SettingRow {
        icon: "schedule"; title: I18n.tr("Giờ chạy việc hằng ngày")
        description: I18n.tr("Máy tắt lúc đó thì chạy bù khi mở lại") + (DockerAuto.st.last ? "  ·  " + I18n.tr("lần gần nhất %1").arg(Qt.formatDateTime(new Date(DockerAuto.st.last), "dd/MM HH:mm")) : "")
        Segmented { value: root.a.hour ?? 3; options: A.HOURS.map(h => ({ value: h, label: h + ":00" })); onPicked: v => DockerAuto.put("hour", v) }
        Chip { visible: DockerAuto.st.timer; enabled: !DockerAuto.running; opacity: enabled ? 1 : 0.4; icon: "play_arrow"; text: DockerAuto.running ? I18n.tr("Đang chạy") : I18n.tr("Chạy ngay"); onClicked: DockerAuto.runNow() }
    }
    SettingRow {
        icon: "no_accounts"; title: I18n.tr("Chạy cả khi chưa đăng nhập")
        description: I18n.tr("Các việc trên chạy từ lúc mở máy. Áp dụng cho mọi dịch vụ nền của tài khoản này.")
        StyledSwitch { real: root.a.linger === true || DockerAuto.st.linger; enabled: root.a.linger === true || !DockerAuto.st.linger; onToggled: DockerAuto.put("linger", checked) }
    }
    StyledText {
        visible: root.trouble !== ""
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: root.trouble
    }
    SectionTitle { visible: DockerAuto.st.log.length > 0; text: I18n.tr("Việc Docker gần đây") }
    Repeater {
        model: DockerAuto.st.log.slice(0, 10)
        StyledText {
            required property var modelData
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; textFormat: Text.PlainText
            color: modelData.bad ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
            text: Qt.formatDateTime(new Date(modelData.time), "dd/MM HH:mm") + "  " + A.text(modelData, s => I18n.tr(s))
        }
    }
}
