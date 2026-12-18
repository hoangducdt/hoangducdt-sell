import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrive.js" as O

// 6.157.3 / 6.157.3.1: OneDrive in Settings (lib/onedrive.js, services/OneDrive.qml) — only when the client
// is installed: the account, the sync, the rclone drive, and the client's own settings (what OneDriveGUI's
// settings tab holds), written through scripts/app-cfg-write.sh (checked, backed up).
ColumnLayout {
    spacing: Theme.spacing.small
    SectionTitle { text: "Đồng bộ OneDrive"; visible: OneDrive.installed }
    SettingRow {
        visible: OneDrive.installed
        icon: "account_circle"; title: I18n.tr("Tài khoản OneDrive")
        description: OneDrive.signedIn ? I18n.tr("Đã đăng nhập") : I18n.tr("Chưa đăng nhập — mở OneDriveGUI rồi bấm Login (đăng nhập Microsoft trong trình duyệt)")
        Chip { visible: OneDrive.hasGui; text: OneDrive.signedIn ? I18n.tr("Mở OneDriveGUI") : I18n.tr("Đăng nhập"); icon: "open_in_new"; selected: !OneDrive.signedIn; onClicked: OneDrive.openGui() }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "sync"; title: I18n.tr("Đồng bộ thư mục")
        description: (OneDrive.syncing ? I18n.tr("Đang chạy") : I18n.tr("Không chạy")) + " · " + OneDrive.dir + " · "
            + I18n.tr("kiểm tra mỗi %1").arg(OneDrive.every.n + " " + (OneDrive.every.unit === "h" ? I18n.tr("giờ") : OneDrive.every.unit === "min" ? I18n.tr("phút") : I18n.tr("giây")))
        Chip { text: I18n.tr("Mở thư mục"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + OneDrive.dir) }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "folder_special"; title: I18n.tr("Thư mục luôn có trên máy")
        description: (OneDrive.kept.length ? "" : I18n.tr("Trống = toàn bộ OneDrive. "))
            + I18n.tr("Đường dẫn trong OneDrive, một dòng một mục (vd Tài liệu/Công việc); ! để loại trừ. Đổi thì đồng bộ lại từ đầu")
    }
    ListEditor {
        visible: OneDrive.installed
        Layout.fillWidth: true
        values: OneDrive.kept
        placeholder: I18n.tr("+ thư mục (vd Tài liệu/Công việc)")
        onEdited: list => OneDrive.setKept(list)
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "cloud"; title: I18n.tr("Ổ OneDrive (rclone)")
        description: OneDrive.error || (!OneDrive.mountUnit ? I18n.tr("Chưa thiết lập — Cài đặt → Giới thiệu → Việc còn lại → Gắn ổ OneDrive")
            : OneDrive.mountActive ? I18n.tr("Đã gắn") + (OneDrive.mountAt ? ": " + OneDrive.mountAt : "") : I18n.tr("Chưa gắn"))
        Chip { visible: OneDrive.mountAt !== ""; text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + OneDrive.mountAt) }
        StyledSwitch { visible: OneDrive.mountUnit; checked: OneDrive.mountActive; enabled: !OneDrive.busy; onToggled: OneDrive.mount(checked ? "start" : "stop") }
    }
    SettingRow {
        visible: OneDrive.installed && OneDrive.mountUnit
        icon: "power_settings_new"; title: I18n.tr("Gắn ổ OneDrive khi đăng nhập")
        StyledSwitch { checked: OneDrive.mountEnabled; enabled: !OneDrive.busy; onToggled: OneDrive.mount(checked ? "enable" : "disable") }
    }

    // ── 6.157.3.1: the client's settings (what OneDriveGUI's settings tab holds) ──
    StyledText {
        visible: OneDrive.installed && (OneDrive.needResync || OneDrive.cfgMessage !== "")
        Layout.fillWidth: true
        wrapMode: Text.WordWrap
        color: OneDrive.needResync || !OneDrive.cfgMessageOk ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: OneDrive.needResync ? I18n.tr("Đã đổi thư mục / điều kiện đồng bộ: client cần đồng bộ lại từ đầu trước khi chạy tiếp") : OneDrive.cfgMessage
    }
    SettingRow {
        visible: OneDrive.installed && OneDrive.needResync
        icon: "sync_problem"; title: I18n.tr("Đồng bộ lại từ đầu")
        description: I18n.tr("Dừng đồng bộ đang chạy, chạy onedrive --resync trong terminal (xem log), rồi mở lại OneDriveGUI")
        Chip { text: I18n.tr("Đồng bộ lại"); icon: "sync"; selected: true; onClicked: OneDrive.resync() }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "folder"; title: I18n.tr("Thư mục OneDrive trên máy")
        description: I18n.tr("Đổi thì client đồng bộ lại từ đầu vào thư mục mới")
        PathBox {
            folder: true; boxWidth: 300; text: OneDrive.value("sync_dir"); title: I18n.tr("Thư mục OneDrive trên máy")
            onCommitted: p => { if (p && p !== OneDrive.value("sync_dir")) OneDrive.setOption("sync_dir", p); }
        }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "sync_alt"; title: I18n.tr("Chiều đồng bộ")
        Segmented {
            options: [{ value: "both", label: I18n.tr("Hai chiều") }, { value: "upload", label: I18n.tr("Chỉ tải lên") }, { value: "download", label: I18n.tr("Chỉ tải xuống") }]
            value: O.modeOf(OneDrive.cfg)
            onPicked: v => OneDrive.setMode(v)
        }
    }
    SettingRow {
        visible: OneDrive.installed && O.modeOf(OneDrive.cfg) === "upload"
        icon: "delete_forever"; title: I18n.tr("Không xoá trên OneDrive"); description: I18n.tr("Tệp xoá trên máy vẫn giữ trên OneDrive")
        StyledSwitch { checked: OneDrive.value("no_remote_delete") === "true"; onToggled: OneDrive.setOption("no_remote_delete", checked ? "true" : "false") }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "schedule"; title: I18n.tr("Kiểm tra thay đổi mỗi")
        Segmented {
            options: [300, 600, 900, 1800, 3600].map(n => ({ value: String(n), label: n < 3600 ? (n / 60) + I18n.tr(" phút") : I18n.tr("1 giờ") }))
            value: OneDrive.value("monitor_interval")
            onPicked: v => OneDrive.setOption("monitor_interval", v)
        }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "speed"; title: I18n.tr("Giới hạn tốc độ")
        Segmented {
            options: [0, 1, 5, 10, 50].map(n => ({ value: String(n * 1048576), label: n ? n + " MB/s" : I18n.tr("Không giới hạn") }))
            value: OneDrive.value("rate_limit")
            onPicked: v => OneDrive.setOption("rate_limit", v)
        }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "account_tree"; title: I18n.tr("Số luồng tải song song")
        Segmented { options: ["1", "2", "4", "8", "16"]; value: OneDrive.value("threads"); onPicked: v => OneDrive.setOption("threads", v) }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "compare_arrows"; title: I18n.tr("Bản trên máy là gốc"); description: I18n.tr("Khi khác nhau, giữ bản trên máy thay vì bản trên OneDrive")
        StyledSwitch { checked: OneDrive.value("local_first") === "true"; onToggled: OneDrive.setOption("local_first", checked ? "true" : "false") }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "block"; title: I18n.tr("Bỏ qua tệp"); description: I18n.tr("Mẫu tên, cách nhau bằng | (vd *.tmp|~*). Đổi thì đồng bộ lại từ đầu")
        TextBox { boxWidth: 300; text: OneDrive.value("skip_file"); onCommitted: t => { if (t.trim() !== OneDrive.value("skip_file")) OneDrive.setOption("skip_file", t.trim()); } }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "folder_off"; title: I18n.tr("Bỏ qua thư mục"); description: I18n.tr("Mẫu tên, cách nhau bằng | (vd node_modules|.cache). Đổi thì đồng bộ lại từ đầu")
        TextBox { boxWidth: 300; placeholder: "node_modules|.cache"; text: OneDrive.value("skip_dir"); onCommitted: t => { if (t.trim() !== OneDrive.value("skip_dir")) OneDrive.setOption("skip_dir", t.trim()); } }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "visibility_off"; title: I18n.tr("Bỏ qua tệp / thư mục ẩn")
        StyledSwitch { checked: OneDrive.value("skip_dotfiles") === "true"; onToggled: OneDrive.setOption("skip_dotfiles", checked ? "true" : "false") }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "link_off"; title: I18n.tr("Bỏ qua liên kết tượng trưng")
        StyledSwitch { checked: OneDrive.value("skip_symlinks") === "true"; onToggled: OneDrive.setOption("skip_symlinks", checked ? "true" : "false") }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "do_not_disturb_on"; title: I18n.tr("Không đồng bộ thư mục có tệp .nosync")
        StyledSwitch { checked: OneDrive.value("check_nosync") === "true"; onToggled: OneDrive.setOption("check_nosync", checked ? "true" : "false") }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "warning"; title: I18n.tr("Dừng khi xoá hàng loạt từ"); description: I18n.tr("Số tệp bị xoá một lần mà client dừng lại hỏi (chống xoá nhầm)")
        Segmented { options: ["100", "500", "1000", "5000"]; value: OneDrive.value("classify_as_big_delete"); onPicked: v => OneDrive.setOption("classify_as_big_delete", v) }
    }
    SettingRow {
        visible: OneDrive.installed
        icon: "notifications_off"; title: I18n.tr("Tắt thông báo của client")
        StyledSwitch { checked: OneDrive.value("disable_notifications") === "true"; onToggled: OneDrive.setOption("disable_notifications", checked ? "true" : "false") }
    }
}
