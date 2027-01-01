import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/undo.js" as Un
import "../../../lib/launcher.js" as L
import "../../../lib/onedrivesell.js" as S
import "../../../lib/diskwarn.js" as D

ColumnLayout {
    spacing: Theme.spacing.small
    Component.onCompleted: { DriveHealth.refresh(); NetDrives.listRemotes(); }

    SettingTabs {
        tabs: [{ label: I18n.tr("Ổ đĩa"), icon: "hard_drive" }, { label: I18n.tr("Ổ mạng & đám mây"), icon: "cloud" }, { label: I18n.tr("Sao lưu"), icon: "backup", visible: Backup.installed }, { label: I18n.tr("Cảnh báo"), icon: "warning" }]
        DataDrivesSection { Layout.fillWidth: true }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ổ mạng & đám mây" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Thư mục chia sẻ trên mạng (máy Windows, NAS, máy chủ SFTP / FTP / WebDAV) hiện trong trình quản lý tệp; mật khẩu nhập một lần khi mở lần đầu. Ổ đám mây bạn đã thêm qua tài khoản trực tuyến (Dropbox, Nextcloud…) hiện ở ~/Cloud/<tên>; OneDrive và Google Drive của Sell có mục riêng bên dưới. Gắn / ngắt từ bảng hệ thống.")
            }
            Repeater {
                model: NetDrives.list
                SettingRow {
                    required property var modelData
                    icon: modelData.url.indexOf("rclone:") === 0 ? "cloud" : "lan"
                    title: modelData.name
                    description: modelData.url
                    IconButton {
                        icon: "delete"; padding: 4
                        onClicked: {
                            const d = modelData, i = NetDrives.list.findIndex(x => x.url === d.url);
                            NetDrives.remove(d.url);
                            Undo.push(I18n.tr("Đã xoá ổ %1").arg(d.name), () => Config.set("netdrives", Un.putBack(NetDrives.list, d, i, x => x.url)));
                        }
                    }
                }
            }
            SettingRow {
                icon: "add"; title: I18n.tr("Thêm ổ"); description: I18n.tr("Tên (tuỳ chọn) và địa chỉ, vd smb://nas/chung · sftp://tôi@máy/thư-mục · rclone:tên-remote:")
                TextBox { id: ndName; boxWidth: 120; placeholder: I18n.tr("Tên") }
                TextBox { id: ndUrl; boxWidth: 240; placeholder: "smb://… · rclone:…"; onCommitted: ndAdd.clicked() }
                Chip { id: ndAdd; text: I18n.tr("Thêm"); icon: "add"; onClicked: { if (NetDrives.add(ndName.text, ndUrl.text)) { ndName.text = ""; ndUrl.text = ""; } } }
            }
            Flow {
                visible: NetDrives.remotes.some(r => !NetDrives.list.some(d => d.url === "rclone:" + r + ":"))
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                StyledText { text: I18n.tr("Remote rclone:"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32 }
                Repeater {
                    model: NetDrives.remotes.filter(r => !NetDrives.list.some(d => d.url === "rclone:" + r + ":"))
                    Chip { required property string modelData; text: modelData; icon: "add"; onClicked: NetDrives.add(modelData, "rclone:" + modelData + ":") }
                }
            }

            SettingRow {
                visible: OneDriveSell.installed && (OneDriveSell.build === "stale" || OneDriveSell.updating || OneDriveSell.updateFailed)
                icon: "system_update"; title: I18n.tr("Có bản OneDrive / Google Drive mới")
                description: OneDriveSell.updating ? I18n.tr("Đang cập nhật…")
                    : OneDriveSell.updateFailed ? I18n.tr("Chưa cập nhật được, thử lại sau")
                    : I18n.tr("Bản đang chạy cũ hơn giao diện; cập nhật để mọi phần chạy đúng")
                Chip { enabled: !OneDriveSell.updating; text: I18n.tr("Cập nhật"); icon: "download"; onClicked: OneDriveSell.update() }
            }
            CloudDriveSection { Layout.fillWidth: true; drive: OneDriveSell }
            SettingRow {
                id: reinstallRow
                readonly property var drives: S.reinstallTargets({ onedrive: OneDriveSell.pendingInstall, gdrive: GoogleDriveSell.pendingInstall })
                                                .map(a => a === "gdrive" ? GoogleDriveSell : OneDriveSell)
                readonly property bool busy: drives.some(d => d.reinstalling || d.updating)
                readonly property string names: drives.map(d => d.name).join(", ")
                function run(list: var): void { if (list.length) list[0].reinstall(() => run(list.slice(1))); }
                visible: (OneDriveSell.buildFailed || busy) && drives.some(d => !d.installed || d.pendingInstall !== null)
                icon: "cloud_off"; title: I18n.tr("%1 chưa cài xong").arg(names)
                description: busy ? I18n.tr("Đang cài…")
                    : drives.some(d => d.updateFailed) ? I18n.tr("Chưa cài được, thử lại sau")
                    : I18n.tr("Lần cài trước bị gián đoạn; cài lại để dùng %1").arg(names)
                Chip { enabled: !reinstallRow.busy; text: I18n.tr("Cài lại"); icon: "refresh"; onClicked: reinstallRow.run(reinstallRow.drives) }
            }
            CloudDriveSection { Layout.fillWidth: true; drive: GoogleDriveSell }
        }
        BackupSection { Layout.fillWidth: true }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Cảnh báo ổ đĩa" }
            SettingRow {
                icon: "usb"; title: I18n.tr("Báo khi cắm ổ USB / thẻ nhớ"); description: I18n.tr("Thông báo có nút Mở; gắn, mở, tháo ổ ở Bảng hệ thống")
                CfgSwitch { key: "drives.notify"; def: true }
            }
            SettingRow {
                icon: "hard_drive"; title: I18n.tr("Báo ổ đĩa gần đầy")
                description: I18n.tr("Kiểm / và các thư mục dưới mỗi 10 phút; mục ổ trên module tài nguyên đổi màu")
                CfgSwitch { key: "disks.warn"; def: true }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "warning"; title: I18n.tr("Ngưỡng cảnh báo")
                CfgSlider { from: 50; to: 99; stepSize: 1; suffix: " %"; key: "disks.warnPct"; def: 90 }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "error"; title: I18n.tr("Ngưỡng nghiêm trọng")
                CfgSlider { from: 50; to: 100; stepSize: 1; suffix: " %"; key: "disks.critPct"; def: 97 }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "create_new_folder"; title: I18n.tr("Theo dõi thêm ổ / thư mục")
                Chip {
                    text: I18n.tr("Thêm thư mục"); icon: "create_new_folder"
                    enabled: !FilePicker.busy
                    onClicked: FilePicker.pick({ folder: true, start: "/" }, p => {
                        const list = Config.get("disks.watch", []);
                        if (p && p !== "/" && list.indexOf(p) < 0) Config.set("disks.watch", list.concat([p]));
                    })
                }
            }
            Repeater {
                model: Config.get("disks.watch", [])
                SettingRow {
                    id: watchDir
                    required property string modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: "folder"; title: modelData
                    description: DiskWarn.disks[modelData] ? I18n.tr("Đã dùng %1%, còn trống %2.").arg(Math.round(DiskWarn.disks[modelData].usage * 100)).arg(D.gb(DiskWarn.disks[modelData].avail)) : ""
                    IconButton { icon: "close"; padding: 4; onClicked: Config.set("disks.watch", L.togglePin(Config.get("disks.watch", []), watchDir.modelData)) }
                }
            }
            SettingRow {
                visible: DriveHealth.drives.length > 0
                icon: "monitor_heart"; title: I18n.tr("Báo khi ổ đĩa sắp hỏng (SMART)")
                description: I18n.tr("Báo một lần cho mỗi ổ; tình trạng từng ổ ở Bảng điều khiển → Ổ đĩa")
                CfgSwitch { key: "drives.healthNotify"; def: true }
            }
        }
    }
}
