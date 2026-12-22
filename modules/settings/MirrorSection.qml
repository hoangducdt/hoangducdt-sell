import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/mirror.js" as M

ColumnLayout {
    id: root
    spacing: Theme.spacing.small
    readonly property var plan: M.pick(ScreenMirror.screens, Niri.focusedOutput ?? "", ScreenMirror.targetPort)
    Component.onCompleted: ScreenMirror.check()

    SettingRow {
        icon: "cast"; title: I18n.tr("Chiếu một màn sang màn khác")
        description: ScreenMirror.running ? I18n.tr("Đang chiếu %1 sang %2").arg(ScreenMirror.from).arg(ScreenMirror.to)
            : !ScreenMirror.available ? I18n.tr("Cần gói wl-mirror")
            : !root.plan ? I18n.tr("Cần từ hai màn hình đang bật")
            : I18n.tr("Màn kia hiện y hệt màn đang dùng, vd máy chiếu. Thông báo tạm im trong lúc chiếu nếu đang bật Tự Không làm phiền khi quay / chia sẻ màn hình")
        Chip {
            visible: !ScreenMirror.available && !Software.busy
            text: I18n.tr("Cài"); icon: "download"; selected: true
            onClicked: Software.installPackages(["wl-mirror"])
        }
        Connections { target: Software; function onBusyChanged(): void { if (!Software.busy) ScreenMirror.check(); } }
        Chip {
            visible: ScreenMirror.available
            text: ScreenMirror.running ? I18n.tr("Dừng chiếu") : I18n.tr("Bắt đầu chiếu"); icon: ScreenMirror.running ? "stop" : "play_arrow"
            selected: ScreenMirror.running
            enabled: ScreenMirror.running || ScreenMirror.possible; opacity: enabled ? 1 : 0.4
            onClicked: ScreenMirror.toggle()
        }
    }
    SettingRow {
        visible: ScreenMirror.screens.length > 2
        icon: "output"; title: I18n.tr("Chiếu lên màn")
        Segmented {
            options: [{ value: "", label: I18n.tr("Tự chọn") }].concat(ScreenMirror.screens.map(s => ({ value: s, label: s })))
            value: ScreenMirror.targetPort; onPicked: v => Config.set("mirror.target", v ? Config.screenKey(v) : "")
        }
    }
    SettingRow {
        visible: ScreenMirror.possible
        icon: "fit_screen"; title: I18n.tr("Khi hai màn khác tỉ lệ")
        Segmented {
            options: [{ value: "fit", label: I18n.tr("Hiện đủ, có viền đen") }, { value: "cover", label: I18n.tr("Lấp đầy, cắt mép") }]
            value: Config.get("mirror.scaling", "fit"); onPicked: v => Config.set("mirror.scaling", v)
        }
    }
    SettingRow {
        visible: ScreenMirror.possible
        icon: "arrow_selector_tool"; title: I18n.tr("Hiện con trỏ trên màn được chiếu")
        CfgSwitch { key: "mirror.cursor"; def: true }
    }
}
