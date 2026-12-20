import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/rgb.js" as R

// 6.143.2: RGB / ARGB lighting (docs/6.143.2-rgb-page.md) — the devices OpenRGB sees (services/Rgb.qml),
// an effect per device or the same on all, chosen on tiles that play it, its colors, brightness, speed.
ColumnLayout {
    id: page
    spacing: Theme.spacing.small

    // "" = every device; else a device key (lib/rgb.js)
    property string target: ""
    readonly property var dev: Rgb.devices.find(d => d.key === target) ?? null
    // the modes offered: the device's, or for "all" every mode some device has (in the order first seen)
    readonly property var modes: dev ? dev.modes : Rgb.devices.reduce((a, d) => a.concat(d.modes.filter(m => !a.includes(m))), [])
    // the setting shown: the saved one, else (one device) the mode it is in now
    readonly property var cur: {
        const first = dev ?? Rgb.devices.find(d => R.clean(Rgb.saved[d.key], d)) ?? null;
        const s = first ? R.clean(Rgb.saved[first.key], first) : null;
        return s ?? { mode: dev ? dev.current : "", colors: [], brightness: 100, speed: 50 };
    }
    property int colorAt: 0           // the color being edited
    readonly property var colorsShown: cur.colors.length ? cur.colors : [R.hex(String(Theme.colors.m3primary))]

    function put(change: var): void {
        const s = Object.assign({}, cur, change);
        if (!s.colors.length && R.usesColor(s.mode)) s.colors = colorsShown;
        if (dev) Rgb.setDevice(dev.key, s); else Rgb.setAll(s);
    }

    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Đèn RGB / ARGB của bo mạch chủ, RAM, quạt, chuột, bàn phím, tai nghe… qua OpenRGB. Hiệu ứng tự áp lại mỗi lần shell chạy.")
    }

    SectionTitle { text: "OpenRGB" }
    SettingRow {
        icon: Rgb.installed ? "lightbulb" : "error"
        title: I18n.tr("Điều khiển đèn RGB")
        description: !Rgb.installed ? I18n.tr("Chưa cài OpenRGB — bấm Cài, rồi đăng xuất / đăng nhập lại để máy nhận thiết bị")
            : !Rgb.enabled ? I18n.tr("Tắt: không chạy OpenRGB. Bật: OpenRGB dò thiết bị qua USB và bus i2c / SMBus (10–30 giây)")
            : Rgb.status === "starting" ? I18n.tr("Đang dò thiết bị…")
            : Rgb.status === "none" ? I18n.tr("OpenRGB không thấy thiết bị nào (RAM / bo mạch chủ cần module i2c-dev)")
            : Rgb.status === "error" ? I18n.tr("Không chạy được openrgb")
            : I18n.tr("%1 thiết bị").arg(Rgb.devices.length)
        RowLayout {
            spacing: Theme.spacing.small
            IconButton { visible: Rgb.active; icon: "refresh"; tooltip: I18n.tr("Dò lại"); onClicked: Rgb.rescan() }
            CfgSwitch { enabled: Rgb.installed; key: "rgb.enabled"; def: false }
        }
    }
    SettingRow {   // (audit 11 R1#7: a setting that failed said nothing)
        visible: Rgb.active && Rgb.applyError !== ""
        icon: "error"; title: I18n.tr("Chưa đặt được đèn"); description: Rgb.applyError
        IconButton { icon: "refresh"; tooltip: I18n.tr("Dò lại"); onClicked: Rgb.rescan() }
    }
    SettingRow {
        visible: Rgb.active
        icon: "palette"; title: I18n.tr("Theo màu giao diện"); description: I18n.tr("Hiệu ứng có màu dùng màu chính của theme (đổi theo hình nền)")
        CfgSwitch { key: "rgb.followTheme"; def: false }
    }
    SettingRow {
        visible: Rgb.active
        icon: "lock"; title: I18n.tr("Tắt đèn khi khoá màn hình"); description: I18n.tr("Mở khoá thì đèn trở lại như trước")
        CfgSwitch { key: "rgb.offOnLock"; def: false }
    }
    SettingRow {
        visible: Rgb.active
        icon: "bedtime"; title: I18n.tr("Tắt đèn khi máy ngủ"); description: I18n.tr("Thức dậy thì đặt lại hiệu ứng (thiết bị USB mất cài đặt khi mất điện)")
        CfgSwitch { key: "rgb.offOnSleep"; def: true }
    }

    // 6.152: lights that react (services/RgbReact.qml)
    SectionTitle { text: "Phản ứng theo sự kiện"; visible: Rgb.active }
    StyledText {
        visible: Rgb.active
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Chỉ thiết bị có chế độ Direct (%1 thiết bị); xong thì đèn trở lại hiệu ứng đã đặt").arg(Rgb.devices.filter(d => d.modes.includes("Direct") && d.leds > 0).length)
    }
    Segmented {
        visible: Rgb.active
        options: [{ value: "off", label: I18n.tr("Tắt") }, { value: "music", label: I18n.tr("Theo nhạc") }, { value: "temp", label: I18n.tr("Theo nhiệt độ CPU / GPU") }]
        value: RgbReact.set.mode
        onPicked: v => Config.set("rgb.react.mode", v)
    }
    SettingRow {
        visible: Rgb.active
        icon: "notifications"; title: I18n.tr("Nháy khi có thông báo"); description: I18n.tr("Ba lần màu chính; đỏ với thông báo khẩn")
        CfgSwitch { key: "rgb.react.notify"; def: false }
    }
    SettingRow {
        visible: Rgb.active
        icon: "battery_alert"; title: I18n.tr("Nháy khi pin tay cầm yếu")
        CfgSwitch { key: "rgb.react.padLow"; def: false }
    }
    SettingRow {
        visible: Rgb.active
        icon: "radio_button_checked"; title: I18n.tr("Nhịp đỏ khi đang quay màn hình")
        CfgSwitch { key: "rgb.react.recording"; def: false }
    }

    SectionTitle { text: "Thiết bị"; visible: Rgb.devices.length > 0 }
    Flow {
        visible: Rgb.devices.length > 0
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip { text: I18n.tr("Tất cả"); icon: "select_all"; selected: page.target === ""; onClicked: { page.target = ""; page.colorAt = 0; } }
        Repeater {
            model: Rgb.devices
            Chip {
                required property var modelData
                maxWidth: 340
                text: R.label(modelData, Rgb.devices)
                tooltip: modelData.type + " · " + modelData.location
                icon: ({ DRAM: "memory", Motherboard: "developer_board", Mouse: "mouse", Keyboard: "keyboard", Headset: "headphones",
                         GPU: "videogame_asset", Cooler: "mode_fan", "LED Strip": "linear_scale" })[modelData.type] ?? "lightbulb"
                selected: page.target === modelData.key
                onClicked: { page.target = modelData.key; page.colorAt = 0; }
            }
        }
    }

    SectionTitle { text: "Hiệu ứng đèn"; visible: page.modes.length > 0 }
    StyledText {
        visible: page.modes.length > 0 && !page.dev
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Áp cho mọi thiết bị có hiệu ứng đó; thiết bị không có thì giữ nguyên")
    }
    Flow {
        visible: page.modes.length > 0
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: page.modes
            RgbEffectTile {
                required property string modelData
                mode: modelData
                colors: Rgb.followTheme && R.usesColor(modelData) ? [R.hex(String(Theme.colors.m3primary))] : page.colorsShown
                brightness: page.cur.brightness
                speed: page.cur.speed
                selected: page.cur.mode === modelData
                onClicked: page.put({ mode: modelData })
            }
        }
    }

    SettingRow {
        visible: page.cur.mode !== "" && R.usesColor(page.cur.mode) && !Rgb.followTheme
        icon: "colors"; title: I18n.tr("Màu"); description: I18n.tr("Hiệu ứng nhiều màu dùng lần lượt các màu (tối đa %1)").arg(R.MAX_COLORS)
        ColumnLayout {
            Layout.maximumWidth: 320
            spacing: Theme.spacing.small
            Row {
                spacing: Theme.spacing.small
                Repeater {
                    model: page.colorsShown
                    Rectangle {
                        required property string modelData
                        required property int index
                        width: 30; height: 30; radius: 15
                        color: "#" + modelData
                        border.width: page.colorAt === index ? 3 : 1
                        border.color: page.colorAt === index ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.2)
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: page.colorAt = index }
                    }
                }
                IconButton {
                    visible: page.colorsShown.length < R.MAX_COLORS
                    icon: "add"; tooltip: I18n.tr("Thêm màu")
                    onClicked: { page.put({ colors: page.colorsShown.concat([page.colorsShown[page.colorsShown.length - 1]]) }); page.colorAt = page.colorsShown.length; }
                }
                IconButton {
                    visible: page.colorsShown.length > 1
                    icon: "remove"; tooltip: I18n.tr("Bỏ màu đang chọn")
                    onClicked: { page.put({ colors: page.colorsShown.filter((_, i) => i !== page.colorAt) }); page.colorAt = 0; }
                }
            }
            ColorPicker {
                Layout.preferredWidth: 320
                value: "#" + page.colorsShown[Math.min(page.colorAt, page.colorsShown.length - 1)]
                onPicked: hex => applyColor.restart()
                Timer {
                    id: applyColor; interval: 250
                    onTriggered: { const c = page.colorsShown.slice(); c[Math.min(page.colorAt, c.length - 1)] = R.hex(parent.value); page.put({ colors: c }); }
                }
            }
        }
    }
    SettingRow {
        visible: page.cur.mode !== "" && page.cur.mode !== "Off"
        icon: "brightness_6"; title: I18n.tr("Độ sáng"); description: I18n.tr("Khi thiết bị hỗ trợ")
        ValueSlider { from: 0; to: 100; stepSize: 5; suffix: " %"; value: page.cur.brightness; onMoved: v => page.put({ brightness: Math.round(v) }) }
    }
    SettingRow {
        visible: page.cur.mode !== "" && R.kind(page.cur.mode) !== "static" && page.cur.mode !== "Off"
        icon: "speed"; title: I18n.tr("Tốc độ"); description: I18n.tr("Khi hiệu ứng hỗ trợ")
        ValueSlider { from: 0; to: 100; stepSize: 5; suffix: " %"; value: page.cur.speed; onMoved: v => page.put({ speed: Math.round(v) }) }
    }
    SettingRow {
        visible: page.dev !== null && Rgb.saved[page.target] !== undefined
        icon: "restart_alt"; title: I18n.tr("Bỏ cài đặt của thiết bị này"); description: I18n.tr("Shell không đặt đèn của nó nữa; đèn giữ như hiện tại")
        Chip { text: I18n.tr("Bỏ"); icon: "delete"; onClicked: Rgb.setDevice(page.target, null) }
    }
}
