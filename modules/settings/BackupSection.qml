import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/backup.js" as B

// 6.157.4: the scheduled backup in Settings (lib/backup.js, services/Backup.qml) — its own tab, only when
// restic is installed: set up / the folder (hoangducdt-dot's part, run in a terminal), on / off, run now,
// the schedule, the snapshots and restoring one into a new folder.
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: Backup.watching = visible
    Component.onDestruction: Backup.watching = false

    readonly property var st: Backup.state
    function when(ms: real): string { return ms ? Qt.formatDateTime(new Date(ms), "dd/MM/yyyy HH:mm") : "—"; }

    SectionTitle { text: "Sao lưu định kỳ (restic)" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Sao lưu thư mục home vào một kho restic (mã hoá, chỉ lưu phần đổi); bỏ cache, Steam, thùng rác, bộ hình nền tải về.")
    }

    // ── not set up yet: the installer's part makes the repository, the key and the timer ──
    SettingRow {
        visible: !Backup.setUp
        icon: "backup"; title: I18n.tr("Chưa bật sao lưu định kỳ")
        description: Backup.dot ? I18n.tr("Chọn thư mục chứa bản sao lưu (nên ở ổ khác) rồi bấm Thiết lập — bộ cài tạo kho, khoá và lịch trong terminal (có thể hỏi mật khẩu)")
                                : I18n.tr("Cần bộ cài hoangducdt-dot (phần Sao lưu định kỳ) để thiết lập.")
        PathBox { id: newRepo; visible: Backup.dot !== ""; folder: true; boxWidth: 260; text: Backup.picked; title: I18n.tr("Thư mục chứa bản sao lưu") }
        Chip { visible: Backup.dot !== ""; text: I18n.tr("Thiết lập"); icon: "play_arrow"; selected: true; enabled: newRepo.text.charAt(0) === "/"; onClicked: Backup.setUpIn(newRepo.text) }
    }

    // ── set up ──
    SettingRow {
        visible: Backup.setUp
        icon: "schedule"; title: I18n.tr("Sao lưu định kỳ")
        description: Backup.error || (sec.st.running ? I18n.tr("Đang sao lưu…")
            : (sec.st.failed ? I18n.tr("Lần chạy cuối bị lỗi") : I18n.tr("Lần cuối: %1").arg(sec.when(sec.st.last)))
              + (sec.st.enabled ? " · " + I18n.tr("Lần tới: %1").arg(sec.when(sec.st.next)) : " · " + I18n.tr("Đang tắt")))
        Chip { visible: sec.st.failed; text: I18n.tr("Xem log"); icon: "description"; onClicked: Backup.showLog() }
        Chip { text: sec.st.running ? I18n.tr("Dừng") : I18n.tr("Sao lưu ngay"); icon: sec.st.running ? "stop" : "play_arrow"; enabled: !Backup.busy; onClicked: Backup.unit(sec.st.running ? "stop" : "start") }
        StyledSwitch { checked: sec.st.enabled; enabled: !Backup.busy; onToggled: Backup.unit(checked ? "enable" : "disable") }
    }
    SettingRow {
        visible: Backup.setUp
        icon: "event_repeat"; title: I18n.tr("Lịch sao lưu")
        description: I18n.tr("Máy tắt lúc tới giờ thì chạy bù khi bật lại")
        Segmented {
            options: [{ value: "6h", label: I18n.tr("Mỗi 6 giờ") }, { value: "daily", label: I18n.tr("Hằng ngày") }, { value: "weekly", label: I18n.tr("Thứ Hai hằng tuần") }]
            value: Backup.schedule.freq
            enabled: !Backup.busy
            onPicked: v => Backup.setSchedule(v, Backup.schedule.hour)
        }
    }
    SettingRow {
        visible: Backup.setUp && Backup.schedule.freq !== "6h"
        icon: "alarm"; title: I18n.tr("Giờ chạy")
        ValueSlider { from: 0; to: 23; stepSize: 1; suffix: ":00"; value: Backup.schedule.hour; onMoved: v => { hourApply.hour = Math.round(v); hourApply.restart(); } }
        // (the slider moves many steps: the drop-in written once it rests)
        Timer { id: hourApply; property int hour: 0; interval: 700; onTriggered: if (hour !== Backup.schedule.hour) Backup.setSchedule(Backup.schedule.freq, hour) }
    }
    SettingRow {
        visible: Backup.setUp
        icon: "folder"; title: I18n.tr("Thư mục chứa bản sao lưu")
        description: Backup.repo + (B.sameDisk(Backup.repo, Backup.home) ? " · " + I18n.tr("cùng ổ với home: ổ hỏng là mất cả bản sao lưu") : "")
            + (Object.keys(Backup.keep).length ? " · " + I18n.tr("giữ %1 ngày, %2 tuần, %3 tháng").arg(Backup.keep.daily ?? 0).arg(Backup.keep.weekly ?? 0).arg(Backup.keep.monthly ?? 0) : "")
        Chip { text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + Backup.repo) }
        Chip { visible: Backup.dot !== ""; text: changeRow.open ? I18n.tr("Đóng") : I18n.tr("Đổi…"); icon: "edit"; onClicked: changeRow.open = !changeRow.open }
    }
    SettingRow {
        id: changeRow
        property bool open: false
        visible: Backup.setUp && open
        icon: "drive_file_move"; title: I18n.tr("Đổi thư mục")
        description: I18n.tr("Bộ cài tạo kho mới ở đó (cùng khoá) trong terminal; bản cũ vẫn ở thư mục cũ")
        PathBox { id: moveRepo; folder: true; boxWidth: 260; text: Backup.repo; title: I18n.tr("Thư mục chứa bản sao lưu") }
        Chip { text: I18n.tr("Đổi"); icon: "check"; selected: true; enabled: moveRepo.text.charAt(0) === "/" && moveRepo.text !== Backup.repo; onClicked: { if (Backup.setUpIn(moveRepo.text)) changeRow.open = false; } }
    }
    SettingRow {
        visible: Backup.setUp
        icon: "key"; title: I18n.tr("Khoá của kho")
        description: Backup.key + " · " + I18n.tr("mất khoá là không mở được bản sao lưu nào: giữ một bản ở USB hoặc trình quản lý mật khẩu")
        Chip { text: I18n.tr("Mở thư mục"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + Backup.key.replace(/\/[^/]*$/, "")) }
    }

    // ── the snapshots, newest first; one restored into a folder of its own ──
    SectionTitle { text: "Các bản sao lưu"; visible: Backup.setUp }
    SettingRow {
        visible: Backup.setUp
        icon: "history"; title: I18n.tr("%1 bản").arg(Backup.snapshots.length)
        description: Backup.listing ? I18n.tr("Đang đọc kho…") : Backup.snapError || I18n.tr("Khôi phục vào một thư mục mới — không ghi đè tệp đang có")
        IconButton { icon: "refresh"; padding: 4; enabled: !Backup.listing; onClicked: Backup.listSnapshots() }
    }
    Repeater {
        model: Backup.setUp ? Backup.snapshots.slice(0, 30) : []
        ColumnLayout {
            id: snapItem
            required property var modelData
            property bool open: false
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SettingRow {
                icon: "inventory_2"
                title: sec.when(snapItem.modelData.time) + " · " + snapItem.modelData.short
                description: (snapItem.modelData.files ? I18n.tr("%1 tệp").arg(snapItem.modelData.files) + " · " + B.size(snapItem.modelData.bytes) + " · " + I18n.tr("thêm %1").arg(B.size(snapItem.modelData.added)) + " · " : "")
                    + snapItem.modelData.paths.join(", ")
                Chip { text: snapItem.open ? I18n.tr("Đóng") : I18n.tr("Khôi phục…"); icon: "settings_backup_restore"; onClicked: snapItem.open = !snapItem.open }
            }
            SettingRow {
                visible: snapItem.open
                icon: "subdirectory_arrow_right"; title: I18n.tr("Chỉ khôi phục")
                description: I18n.tr("Đường dẫn đầy đủ của tệp / thư mục trong bản (vd %1/Tài liệu); trống = cả bản").arg(Backup.home)
                TextBox { id: inc; boxWidth: 300; placeholder: Backup.home + "/…" }
            }
            SettingRow {
                visible: snapItem.open
                icon: "folder_open"; title: I18n.tr("Khôi phục vào")
                description: I18n.tr("Thư mục mới; đường dẫn gốc giữ nguyên bên trong (…/home/…)")
                PathBox { id: target; folder: true; boxWidth: 300; text: B.restoreTarget(Backup.home, snapItem.modelData, I18n.tr("Bản khôi phục")); title: I18n.tr("Khôi phục vào") }
                Chip {
                    text: I18n.tr("Khôi phục"); icon: "check"; selected: true
                    enabled: B.restoreArgv(Backup.repo, Backup.key, snapItem.modelData.id, target.text, inc.text.trim()) !== null
                    onClicked: { if (Backup.restore(snapItem.modelData, target.text, inc.text.trim())) snapItem.open = false; }
                }
            }
        }
    }
}
