import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/magnifier.js" as M

ColumnLayout {
    id: root

    readonly property var start: M.start(Config.get("magnifier", ({})))

    Layout.fillWidth: true
    spacing: Theme.spacing.small

    SettingRow {
        icon: "zoom_in"; title: I18n.tr("Kính lúp: phím và cách dùng")
        description: I18n.tr("Phóng to ảnh màn hình đóng băng, mặc định Mod+Alt+Z. Cuộn: đổi mức, Dấu cách: chụp lại, Esc: đóng")
        Chip { text: I18n.tr("Mở thử"); icon: "zoom_in"; onClicked: Magnifier.start(false) }
    }
    SettingRow {
        icon: "loupe"; title: I18n.tr("Kính lúp: mức phóng lúc mở")
        ValueSlider { from: M.MIN; to: M.MAX; stepSize: 0.5; decimals: 1; suffix: "×"; value: root.start.zoom; onMoved: v => Config.set("magnifier.zoom", v) }
    }
    SettingRow {
        icon: "center_focus_strong"; title: I18n.tr("Kính lúp: kiểu")
        description: I18n.tr("Phóng cả màn hình, hoặc kính tròn đi theo con trỏ")
        TilePicker {
            options: [{ value: "full", label: I18n.tr("Toàn màn hình") }, { value: "lens", label: I18n.tr("Kính tròn") }]
            translate: false
            value: root.start.mode
            onPicked: v => Config.set("magnifier.mode", v)
            preview: Component { MagnifierPreview {} }
        }
    }
    SettingRow {
        visible: root.start.mode === "lens"
        icon: "radio_button_unchecked"; title: I18n.tr("Kính lúp: cỡ kính tròn")
        CfgSlider { from: 160; to: 800; stepSize: 20; suffix: "px"; key: "magnifier.lensSize"; def: 360 }
    }
    SettingRow {
        icon: "invert_colors"; title: I18n.tr("Kính lúp: đảo màu")
        CfgSwitch { key: "magnifier.invert"; def: false }
    }
    SettingRow {
        icon: "contrast"; title: I18n.tr("Kính lúp: tương phản cao")
        CfgSwitch { key: "magnifier.contrast"; def: false }
    }
    SettingRow {
        icon: "history"; title: I18n.tr("Kính lúp: nhớ lần dùng cuối")
        description: I18n.tr("Đóng kính thì mức phóng, kiểu và màu đang dùng thành mặc định cho lần sau")
        CfgSwitch { key: "magnifier.remember"; def: false }
    }
}
