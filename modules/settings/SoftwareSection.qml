import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.33: installed software (services/Software.qml): Flatpak updates and removals with a live log, the
// explicitly installed pacman packages (removed in a terminal). Read when the tab is shown. 6.33.1: the
// system upgrade (pacman through pkexec, AUR when updates.aurInShell is on) with the same live log.
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    property string query: ""
    readonly property int maxRows: 40
    readonly property var pkgs: {
        const q = query.trim().toLowerCase();
        const all = Software.data.pacman.filter(p => !q || p.name.toLowerCase().indexOf(q) >= 0);
        return { items: all.slice(0, maxRows), more: Math.max(0, all.length - maxRows) };
    }
    onVisibleChanged: if (visible) Software.refresh()
    Component.onCompleted: if (visible) Software.refresh()

    SettingRow {
        icon: "system_update"; title: I18n.tr("Cập nhật hệ thống")
        description: (Updates.checking ? I18n.tr("Đang kiểm…") : Updates.count ? I18n.tr("%1 gói").arg(Updates.count) : I18n.tr("Đã mới nhất"))
            + " · " + I18n.tr("pacman hỏi mật khẩu trong một hộp thoại")
        Chip { text: I18n.tr("Cập nhật"); icon: "download"; enabled: !Software.busy; onClicked: Software.upgradeSystem() }
    }

    SectionTitle { text: I18n.tr("Flatpak") }
    StyledText {
        visible: !Software.data.flatpakAvailable && !Software.loading
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Chưa cài flatpak.")
    }
    SettingRow {
        visible: Software.data.flatpakAvailable
        icon: "system_update"; title: I18n.tr("Cập nhật Flatpak")
        description: Software.loading ? I18n.tr("Đang đọc…") : Software.data.updates.length ? I18n.tr("%1 ứng dụng có bản mới").arg(Software.data.updates.length) : I18n.tr("Đã mới nhất")
        Chip { text: I18n.tr("Cập nhật"); icon: "download"; enabled: !Software.busy; onClicked: Software.updateFlatpaks() }
    }
    // the running / last job and its output, live
    StyledRect {
        visible: Software.job !== null
        Layout.fillWidth: true
        implicitHeight: jobCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerHigh
        ColumnLayout {
            id: jobCol
            anchors.fill: parent
            anchors.margins: Theme.padding.normal
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                MaterialIcon {
                    icon: Software.job?.running ? "sync" : Software.job?.code === 0 ? "check_circle" : "error"
                    color: Software.job?.running || Software.job?.code === 0 ? Theme.colors.m3primary : Theme.colors.m3error
                }
                StyledText {
                    Layout.fillWidth: true; elide: Text.ElideRight
                    text: (Software.job?.title ?? "") + " · " + (Software.job?.running ? I18n.tr("đang chạy…") : Software.job?.code === 0 ? I18n.tr("xong") : I18n.tr("lỗi (mã %1)").arg(Software.job?.code ?? -1))
                }
                Chip { visible: Software.job?.running === true && Software.job?.cancellable === true; text: I18n.tr("Huỷ"); icon: "close"; onClicked: Software.cancel() }
            }
            // pkexec: the prompt dismissed / refused; AUR left to a terminal (PKGBUILDs to review)
            StyledText {
                visible: Software.job?.running === false && (Software.job?.outcome === "cancelled" || Software.job?.outcome === "denied")
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                text: Software.job?.outcome === "cancelled" ? I18n.tr("Đã đóng hộp mật khẩu — chưa cập nhật gì.") : I18n.tr("Không được cấp quyền: hộp hỏi mật khẩu bị từ chối hoặc không hiện ra.")
            }
            RowLayout {
                visible: Software.job?.running === false && Software.job?.cancellable === false && (Software.job?.aurInTerminal === true || Software.job?.outcome === "error")
                Layout.fillWidth: true
                StyledText {
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: Software.job?.outcome === "error" ? I18n.tr("pacman cần trả lời câu hỏi? Chạy lại trong terminal.") : I18n.tr("Gói AUR cần xem PKGBUILD trước khi build: cập nhật trong terminal.")
                }
                Chip { text: I18n.tr("Mở terminal"); icon: "terminal"; onClicked: Software.upgradeInTerminal() }
            }
            StyledText {
                Layout.fillWidth: true
                text: Software.log.slice(-12).join("\n")
                textFormat: Text.PlainText
                font.family: Theme.monoFamily
                size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.WrapAnywhere
            }
        }
    }
    Repeater {
        model: Software.data.flatpak
        SettingRow {
            required property var modelData
            icon: Software.data.updates.indexOf(modelData.id) >= 0 ? "upgrade" : "deployed_code"
            title: modelData.name
            description: modelData.id + (modelData.version ? " · " + modelData.version : "") + " · " + (modelData.installation === "user" ? I18n.tr("người dùng") : I18n.tr("hệ thống"))
            IconButton { icon: "delete"; padding: 4; enabled: !Software.busy; onClicked: Software.removeFlatpak(modelData) }
        }
    }

    SectionTitle { text: I18n.tr("Gói đã cài (pacman)") }
    SettingRow {
        icon: "search"; title: I18n.tr("Tìm gói"); description: I18n.tr("%1 gói cài chủ động; gỡ thì mở terminal (sudo hỏi mật khẩu ở đó)").arg(Software.data.pacman.length)
        TextBox { boxWidth: 220; placeholder: I18n.tr("Tên gói…"); onCommitted: t => sec.query = t }
    }
    Repeater {
        model: sec.pkgs.items
        SettingRow {
            required property var modelData
            icon: modelData.aur ? "construction" : "inventory_2"
            title: modelData.name
            description: modelData.version + (modelData.aur ? " · AUR" : "")
            IconButton { icon: "delete"; padding: 4; onClicked: Software.removePackage(modelData.name) }
        }
    }
    StyledText {
        visible: sec.pkgs.more > 0
        size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("… và %1 gói nữa — gõ để lọc").arg(sec.pkgs.more)
    }
}
