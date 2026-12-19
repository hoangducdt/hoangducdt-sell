import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/steamlibs.js" as S

// 6.157.10: Steam's game libraries (lib/steamlibs.js, services/SteamLibs.qml) — its own tab, only when Steam is
// installed: the folders (games in each, the drive's size), one added (an old library: its games found again),
// an empty one removed. Only while Steam is not running.
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: SteamLibs.watching = visible
    Component.onDestruction: SteamLibs.watching = false

    property string msg: ""

    SectionTitle { text: "Thư viện Steam" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        readonly property string bad: sec.msg || SteamLibs.error || (SteamLibs.message && !SteamLibs.messageOk ? SteamLibs.message : "")
        color: bad || SteamLibs.steamRunning ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: bad || (SteamLibs.steamRunning ? I18n.tr("Steam đang chạy — thoát Steam để thêm / bỏ thư viện (Steam ghi đè tệp khi thoát)")
            : I18n.tr("Thư mục Steam giữ game. Thêm thư mục game có sẵn trên ổ khác: Steam nhận lại game mà không tải lại. Thư viện mặc định chọn trong Steam (Cài đặt → Lưu trữ)."))
    }
    Repeater {
        model: SteamLibs.libs
        SettingRow {
            required property var modelData
            icon: modelData.key === "0" ? "home" : "folder"
            title: modelData.path
            description: I18n.tr("%1 game").arg(modelData.apps) + (modelData.size ? " · " + I18n.tr("ổ %1").arg((modelData.size / 1e9).toFixed(0) + " GB") : "")
                + (modelData.key === "0" ? " · " + I18n.tr("thư viện của chính Steam") : "")
            Chip { text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + modelData.path) }
            IconButton {
                visible: modelData.key !== "0"
                icon: "delete"; padding: 4
                enabled: !SteamLibs.busy && !SteamLibs.steamRunning && modelData.apps === 0
                onClicked: sec.msg = SteamLibs.removeFolder(modelData.path)
            }
        }
    }
    SettingRow {
        icon: "create_new_folder"; title: I18n.tr("Thêm thư viện")
        description: I18n.tr("Thư mục trên ổ dữ liệu, vd /mnt/Data/Games/Steam")
        PathBox { id: newLib; folder: true; boxWidth: 280; title: I18n.tr("Thêm thư viện") }
        Chip {
            text: I18n.tr("Thêm"); icon: "add"; selected: true
            enabled: !SteamLibs.busy && !SteamLibs.steamRunning && S.pathOk(newLib.text)
            onClicked: { sec.msg = SteamLibs.addFolder(newLib.text); if (sec.msg === "") newLib.text = ""; }
        }
    }
}
