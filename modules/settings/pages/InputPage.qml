import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/lotus.js" as LO

// Keyboard, mouse and touchpad → ~/.config/niri/sell-input.kdl (niri reloads it live).
ColumnLayout {
    id: page
    function g(k: string, fb: var): var { return Config.get("niri.input." + k, fb); }
    function s(k: string, v: var): void { NiriConf.set("input." + k, v); }
    readonly property var switchKeys: [
        { value: "", label: I18n.tr("Không") }, { value: "grp:alt_shift_toggle", label: "Alt+Shift" },
        { value: "grp:win_space_toggle", label: "Super+Space" }, { value: "grp:ctrl_shift_toggle", label: "Ctrl+Shift" },
        { value: "grp:caps_toggle", label: "Caps Lock" }
    ]
    function options(sw: string, caps: bool): string { return [sw, caps ? "ctrl:nocaps" : ""].filter(x => x).join(","); }

    spacing: Theme.spacing.small
    Component.onCompleted: NiriConf.checkIncludes()

    IncludeHint { file: "sell-input.kdl" }

    SettingTabs {
        tabs: [{ label: I18n.tr("Bàn phím"), icon: "keyboard" }, { label: I18n.tr("Bộ gõ"), icon: "translate", visible: Fcitx.installed },
               { label: I18n.tr("Chuột"), icon: "mouse" }, { label: "Touchpad", icon: "touch_app" }, { label: I18n.tr("Nâng cao"), icon: "tune" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Bàn phím" }
            SettingRow {
                icon: "keyboard"; title: I18n.tr("Kiểu bàn phím"); description: I18n.tr("Mã XKB, cách nhau dấu phẩy (vd: us,vn · us,fr)")
                TextBox { boxWidth: 160; text: page.g("keyboard.layout", ""); placeholder: "us"; onCommitted: t => page.s("keyboard.layout", t.trim()) }
            }
            SettingRow {
                icon: "swap_horiz"; title: I18n.tr("Phím chuyển kiểu bàn phím")
                ChipPicker {
                    options: page.switchKeys.map(k => ({ value: k.value, label: k.label, icon: "keyboard" }))
                    value: page.g("keyboard.switchKey", "")
                    onPicked: v => { page.s("keyboard.switchKey", v); page.s("keyboard.options", page.options(v, page.g("keyboard.capsCtrl", false))); }
                }
            }
            SettingRow {
                icon: "keyboard_capslock"; title: I18n.tr("Caps Lock thành Ctrl")
                StyledSwitch { checked: page.g("keyboard.capsCtrl", false); onToggled: { page.s("keyboard.capsCtrl", checked); page.s("keyboard.options", page.options(page.g("keyboard.switchKey", ""), checked)); } }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Độ trễ lặp phím")
                ValueSlider { from: 150; to: 1000; stepSize: 25; suffix: " ms"; value: page.g("keyboard.repeatDelay", 600); onMoved: v => page.s("keyboard.repeatDelay", Math.round(v)) }
            }
            SettingRow {
                icon: "speed"; title: I18n.tr("Tốc độ lặp phím")
                ValueSlider { from: 5; to: 80; stepSize: 1; suffix: "/s"; value: page.g("keyboard.repeatRate", 25); onMoved: v => page.s("keyboard.repeatRate", Math.round(v)) }
            }
            SettingRow {
                icon: "dialpad"; title: I18n.tr("Bật Num Lock khi khởi động")
                StyledSwitch { checked: page.g("keyboard.numlock", false); onToggled: page.s("keyboard.numlock", checked) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText {
                visible: !Fcitx.hasLotus
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("fcitx5 đã cài nhưng chưa có bộ gõ Lotus (gói fcitx5-lotus-bin). Các bộ gõ khác chỉnh trong trình cấu hình fcitx5.")
            }
            // Lotus: every option, in its settings app's groups (lib/lotus.js)
            SettingTabs {
                visible: Fcitx.hasLotus
                tabs: LO.GROUPS.map(g => ({ label: I18n.tr(g.label), icon: g.icon }))
                Repeater {
                    model: LO.GROUPS
                    ColumnLayout {
                        id: grp
                        required property var modelData
                        Layout.fillWidth: true
                        spacing: Theme.spacing.small
                        Repeater {
                            model: grp.modelData.options.filter(o => !o.hidden)
                            LotusOption { required property var modelData; opt: modelData }
                        }
                        StyledText {
                            visible: grp.modelData.id === "macro" || grp.modelData.id === "keymap" || grp.modelData.id === "apps"
                            Layout.topMargin: Theme.spacing.small
                            text: grp.modelData.id === "macro" ? I18n.tr("Bảng gõ tắt") : grp.modelData.id === "keymap" ? I18n.tr("Bảng phím riêng") : I18n.tr("Chế độ riêng cho từng ứng dụng")
                            font.weight: Font.DemiBold; color: Theme.colors.m3primary
                        }
                        LotusList {
                            visible: grp.modelData.id === "macro" || grp.modelData.id === "keymap" || grp.modelData.id === "apps"
                            list: grp.modelData.id === "macro" || grp.modelData.id === "keymap" || grp.modelData.id === "apps" ? grp.modelData.id : "macro"
                            keyHint: grp.modelData.id === "keymap" ? I18n.tr("Phím (vd: s)") : I18n.tr("Chữ tắt (vd: ko)")
                            valueHint: grp.modelData.id === "keymap" ? I18n.tr("Tác dụng (vd: dấu sắc)") : I18n.tr("Thành (vd: không)")
                        }
                    }
                }
            }
            RowLayout {
                visible: Fcitx.hasLotus
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3outline
                    text: I18n.tr("Danh sách từ của từ điển riêng, sao lưu / khôi phục: trong Lotus Settings.") }
                Chip { text: "Lotus Settings"; icon: "open_in_new"; onClicked: Fcitx.openLotus() }
            }
            SectionTitle { text: "fcitx5" }
            SettingRow {
                icon: "keyboard_command_key"; title: I18n.tr("Phím bật/tắt bộ gõ")
                Segmented {
                    options: [{ value: "Control+space", label: "Ctrl+Space" }, { value: "Super+space", label: "Super+Space" }, { value: "Control+Shift_L", label: "Ctrl+Shift" }]
                    value: Fcitx.cfg("Hotkey/TriggerKeys", "0", "Control+space")
                    onPicked: v => Fcitx.setCfg("Hotkey/TriggerKeys", "0", v)
                }
            }
            SettingRow {
                icon: "info"; title: I18n.tr("Báo khi đổi bộ gõ")
                StyledSwitch { checked: Fcitx.cfg("Behavior", "ShowInputMethodInformation", "True") === "True"; onToggled: Fcitx.setCfg("Behavior", "ShowInputMethodInformation", checked ? "True" : "False") }
            }
            RowLayout {
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Fcitx.message ? Theme.colors.m3error : Theme.colors.m3outline
                    text: Fcitx.message || I18n.tr("Ghi vào ~/.config/fcitx5 (có sao lưu) và nạp lại fcitx5 ngay.") }
                Chip { text: I18n.tr("Mở trình cấu hình fcitx5"); icon: "open_in_new"; onClicked: Fcitx.openTool() }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Chuột" }
            SettingRow {
                icon: "mouse"; title: I18n.tr("Tốc độ con trỏ"); description: I18n.tr("-1 chậm nhất · 0 mặc định · 1 nhanh nhất")
                ValueSlider { from: -1; to: 1; stepSize: 0.05; value: page.g("mouse.accelSpeed", 0); onMoved: v => page.s("mouse.accelSpeed", Math.round(v * 100) / 100) }
            }
            SettingRow {
                icon: "trending_flat"; title: I18n.tr("Gia tốc")
                Segmented { options: [{ value: "adaptive", label: I18n.tr("Thích ứng") }, { value: "flat", label: I18n.tr("Phẳng (game)") }]; value: page.g("mouse.accelProfile", "adaptive"); onPicked: v => page.s("mouse.accelProfile", v) }
            }
            SettingRow {
                icon: "swipe_vertical"; title: I18n.tr("Cuộn tự nhiên")
                StyledSwitch { checked: page.g("mouse.naturalScroll", false); onToggled: page.s("mouse.naturalScroll", checked) }
            }
            SettingRow {
                icon: "back_hand"; title: I18n.tr("Chuột tay trái")
                StyledSwitch { checked: page.g("mouse.leftHanded", false); onToggled: page.s("mouse.leftHanded", checked) }
            }
            SettingRow {
                icon: "ads_click"; title: I18n.tr("Focus theo con trỏ"); description: I18n.tr("Cửa sổ dưới con trỏ tự được focus")
                StyledSwitch { checked: page.g("focusFollowsMouse", false); onToggled: page.s("focusFollowsMouse", checked) }
            }
            SettingRow {
                icon: "near_me"; title: I18n.tr("Đưa con trỏ tới cửa sổ được focus")
                StyledSwitch { checked: page.g("warpMouseToFocus", false); onToggled: page.s("warpMouseToFocus", checked) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Touchpad" }
            SettingRow {
                icon: "touch_app"; title: I18n.tr("Chạm để click")
                StyledSwitch { checked: page.g("touchpad.tap", false); onToggled: page.s("touchpad.tap", checked) }
            }
            SettingRow {
                icon: "swipe_vertical"; title: I18n.tr("Cuộn tự nhiên")
                StyledSwitch { checked: page.g("touchpad.naturalScroll", false); onToggled: page.s("touchpad.naturalScroll", checked) }
            }
            SettingRow {
                icon: "keyboard_hide"; title: I18n.tr("Tắt khi đang gõ phím")
                StyledSwitch { checked: page.g("touchpad.dwt", false); onToggled: page.s("touchpad.dwt", checked) }
            }
            SettingRow {
                icon: "speed"; title: I18n.tr("Tốc độ touchpad")
                ValueSlider { from: -1; to: 1; stepSize: 0.05; value: page.g("touchpad.accelSpeed", 0); onMoved: v => page.s("touchpad.accelSpeed", Math.round(v * 100) / 100) }
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                color: Theme.colors.m3outline
                text: I18n.tr("Công tắc chỉ bật thêm tính năng; tính năng đã bật sẵn trong config niri gốc của bạn cần tắt ở đó.")
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // niri's other input options, visually (workspace back-and-forth, touchpad scroll/click method…)
            NiriOptsPage { Layout.fillWidth: true; fileKey: "input"; title: I18n.tr("Nhập liệu niri: thêm"); intro: I18n.tr("Workspace qua lại, nút nguồn, cách cuộn/click của touchpad, tốc độ cuộn, kiểu bàn phím theo cửa sổ.") }
            StyledText { text: I18n.tr("Mọi dòng của file (nâng cao)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            NiriTree { file: "input"; root: ["input"] }
        }
    }
}
