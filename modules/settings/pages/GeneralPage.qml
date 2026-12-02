import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    Component.onCompleted: Presets.refresh()

    SectionTitle { text: "Chung" }
    StyledText { text: I18n.tr("Ngôn ngữ"); font.weight: Font.DemiBold }
    TilePicker {
        tileWidth: 160
        previewHeight: 44
        translate: false
        value: I18n.lang
        options: I18n.langs.map(l => ({ value: l.id, label: l.label }))
        preview: StyledText { text: (I18n.langs.find(l => l.id === parent.optValue)?.sample ?? ""); size: "large"; font.weight: Font.Bold; color: Theme.colors.m3onSurface }
        onPicked: v => Config.set("appearance.language", v)
    }
    SettingRow {
        icon: "zoom_in"; title: I18n.tr("Tỉ lệ giao diện"); description: I18n.tr("Phóng to / thu nhỏ bar, panel, chữ, bo góc (0.75 – 2)")
        ValueSlider { from: 0.75; to: 2; stepSize: 0.05; decimals: 2; suffix: "×"; value: Config.get("appearance.scale", 1); onMoved: v => Config.set("appearance.scale", Math.round(v * 100) / 100) }
    }
    SettingRow {
        icon: "account_circle"; title: I18n.tr("Ảnh đại diện"); description: I18n.tr("Đường dẫn ảnh (trống = ~/.face)")
        Avatar { size: 36 }
        PathBox { boxWidth: 300; filters: [I18n.tr("Ảnh") + " | *.jpg *.jpeg *.png *.webp *.svg *.gif"]; text: Config.get("general.avatar", ""); onCommitted: t => Config.set("general.avatar", t.trim()) }
    }

    SectionTitle { text: "Thời tiết" }
    SettingRow {
        icon: "location_city"; title: I18n.tr("Thành phố"); description: Weather.place ? I18n.tr("Đang dùng: ") + Weather.place : (Weather.error || I18n.tr("Để trống để tắt thời tiết"))
        TextBox { boxWidth: 260; placeholder: I18n.tr("VD: Hà Nội"); text: Config.get("weather.city", ""); onCommitted: t => Config.set("weather.city", t.trim()) }
    }
    SettingRow {
        icon: "thermostat"; title: I18n.tr("Đơn vị nhiệt độ")
        Segmented { options: [{ value: "c", label: "°C" }, { value: "f", label: "°F" }]; value: String(Config.get("weather.unit", "c")).toLowerCase(); onPicked: v => Config.set("weather.unit", v) }
    }
    SettingRow {
        icon: "update"; title: I18n.tr("Cập nhật mỗi")
        ValueSlider { from: 5; to: 180; stepSize: 5; suffix: I18n.tr(" phút"); value: Config.get("weather.interval", 30); onMoved: v => Config.set("weather.interval", Math.round(v)) }
    }

    SectionTitle { text: "Cấu hình đã lưu" }
    StyledText {
        Layout.fillWidth: true
        text: I18n.tr("Lưu toàn bộ cài đặt hiện tại thành một preset để chuyển qua lại hoặc chia sẻ. API key của AI không được lưu vào preset.")
        size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap
    }
    SettingRow {
        icon: "save"; title: I18n.tr("Lưu cài đặt hiện tại")
        TextBox { id: pname; boxWidth: 220; placeholder: I18n.tr("Tên preset") }
        Chip { text: I18n.tr("Lưu"); icon: "save"; selected: true; onClicked: { Presets.save(pname.text || "Preset " + Qt.formatDateTime(new Date(), "dd/MM hh:mm")); pname.text = ""; } }
    }
    SettingRow {
        icon: "file_open"; title: I18n.tr("Nhập từ tệp"); description: I18n.tr("Đường dẫn tới tệp .json đã xuất")
        PathBox { id: ipath; boxWidth: 300; placeholder: "~/sell-preset.json"; filters: ["Preset | *.json"] }
        Chip { text: I18n.tr("Nhập"); icon: "download"; onClicked: if (ipath.text.trim()) Presets.importFile(ipath.text.trim()) }
    }
    StyledText { visible: Presets.message !== ""; text: Presets.message; color: Theme.colors.m3primary; size: "small" }
    StyledText { visible: Presets.list.length === 0; text: I18n.tr("Chưa có preset nào."); color: Theme.colors.m3onSurfaceVariant; size: "small" }
    Repeater {
        model: Presets.list
        SettingRow {
            id: pr
            required property var modelData
            icon: "tune"
            title: modelData.name
            description: modelData.created ? Qt.formatDateTime(new Date(modelData.created), "dd/MM/yyyy hh:mm") : ""
            Chip { text: I18n.tr("Áp dụng"); icon: "check"; selected: true; onClicked: Presets.apply(pr.modelData.file) }
            IconButton { icon: "upload"; padding: 4; onClicked: Presets.exportFile(pr.modelData.file) }
            IconButton { icon: "delete"; padding: 4; onClicked: Presets.remove(pr.modelData.file) }
        }
    }
}
