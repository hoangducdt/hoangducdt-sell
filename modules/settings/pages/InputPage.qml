import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/lotus.js" as LO
import "../../../lib/kbrules.js" as K
import "../../../lib/xkbopts.js" as X

ColumnLayout {
    id: page
    function g(k: string, fb: var): var { return Config.get("niri.input." + k, fb); }
    function s(k: string, v: var): void { NiriConf.set("input." + k, v); }
    readonly property string layout: g("keyboard.layout", "")
    readonly property string variant: g("keyboard.variant", "")
    readonly property var variants: X.parseVariants(rules.text())
    function setLayout(t: string): void {
        const v = X.keepVariants(layout, variant, t);
        s("keyboard.layout", t);
        s("keyboard.variant", v);
    }
    readonly property var kbRules: K.clean(Config.get("kbLayout.appRules", []))
    readonly property var layouts: Niri.state.layouts ?? []
    function putRules(l: var): void { Config.set("kbLayout.appRules", K.clean(l)); }

    spacing: Theme.spacing.small
    Component.onCompleted: NiriConf.checkIncludes()
    FileView { id: rules; path: "/usr/share/X11/xkb/rules/evdev.lst"; printErrors: false }

    IncludeHint { file: "sell-input.kdl" }

    SettingTabs {
        tabs: [{ label: I18n.tr("Bàn phím"), icon: "keyboard" }, { label: I18n.tr("Bộ gõ"), icon: "translate", visible: Fcitx.installed },
               { label: I18n.tr("Chuột"), icon: "mouse" }, { label: "Touchpad", icon: "touch_app" }, { label: I18n.tr("Nâng cao"), icon: "tune" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Kiểm tra bàn phím" }
            KeyboardTester { Layout.fillWidth: true; repeatDelay: page.g("keyboard.repeatDelay", 600); repeatRate: page.g("keyboard.repeatRate", 25) }
            SectionTitle { text: "Bàn phím" }
            SettingRow {
                icon: "keyboard"; title: I18n.tr("Kiểu bàn phím"); description: I18n.tr("Mã XKB, cách nhau dấu phẩy (vd: us,vn · us,fr)")
                TextBox { boxWidth: 160; text: page.layout; placeholder: "us"; onCommitted: t => page.setLayout(t.trim()) }
            }
            Repeater {
                model: X.layouts(page.layout)
                SettingRow {
                    id: vr
                    required property string modelData
                    required property int index
                    readonly property var list: page.variants[modelData] ?? []
                    readonly property string cur: X.variantAt(page.variant, index)
                    property bool open: false
                    visible: modelData !== "" && list.length > 0
                    icon: "tune"; title: I18n.tr("Biến thể của “%1”").arg(modelData)
                    description: cur === "" ? I18n.tr("Mặc định") : (list.find(v => v.value === cur)?.label ?? cur)
                    ChipPicker {
                        visible: vr.open
                        options: [{ value: "", label: I18n.tr("Mặc định") }].concat(vr.list)
                        value: vr.cur
                        onPicked: v => page.s("keyboard.variant", X.setVariant(page.layout, page.variant, vr.index, v))
                    }
                    Chip { text: vr.open ? I18n.tr("Thu gọn") : I18n.tr("Đổi"); icon: vr.open ? "expand_less" : "expand_more"; onClicked: vr.open = !vr.open }
                }
            }
            XkbRow { options: page.g("keyboard.options", ""); group: "switchKey"; icon: "swap_horiz"; title: I18n.tr("Phím chuyển kiểu bàn phím") }
            XkbRow { options: page.g("keyboard.options", ""); group: "caps"; icon: "keyboard_capslock"; title: I18n.tr("Phím Caps Lock dùng làm") }
            XkbRow {
                options: page.g("keyboard.options", ""); group: "compose"; icon: "keyboard_option_key"; title: I18n.tr("Phím Compose")
                description: I18n.tr("Bấm phím này rồi gõ lần lượt hai ký tự để ra ký tự ghép: ' rồi e = é, o rồi c = ©, s rồi s = ß")
            }
            XkbRow {
                options: page.g("keyboard.options", ""); group: "altwin"; icon: "keyboard_command_key"; title: I18n.tr("Đổi chỗ Alt và Super")
                description: I18n.tr("Cho bàn phím kiểu Mac hoặc người quen vị trí của Mac")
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
                NiriFlagSwitch { key: "input.keyboard.numlock" }
            }
            SettingRow {
                icon: "keyboard_command_key"; title: I18n.tr("Phím soạn thảo kiểu Emacs trong ô nhập của shell")
                description: I18n.tr("Ctrl+A / Ctrl+E đầu / cuối dòng (Ctrl+A hai lần: chọn hết) · Ctrl+W xoá từ trước · Ctrl+U / Ctrl+K xoá tới đầu / cuối dòng · Ctrl+Y dán lại phần vừa xoá. Tắt thì Ctrl+A chọn hết")
                CfgSwitch { key: "general.emacsKeys"; def: true }
            }
            SettingRow {
                icon: "keyboard_alt"; title: I18n.tr("Kiểu bàn phím theo app")
                description: I18n.tr("Cửa sổ của app được chọn thì chuyển sang kiểu đặt cho nó; quy tắc đầu khớp thắng, * = bất kỳ. Cần từ hai kiểu bàn phím trở lên")
            }
            Repeater {
                model: page.kbRules.length
                RowLayout {
                    id: kbRow
                    required property int index
                    readonly property var modelData: page.kbRules[index] ?? ({ app: "", layout: "" })
                    Layout.fillWidth: true
                    Layout.leftMargin: Theme.padding.large * 2
                    spacing: Theme.spacing.small
                    InputPill {
                        id: kbApp
                        implicitWidth: 220; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("app_id (vd org.telegram.*)")
                        text: kbRow.modelData.app
                    }
                    Connections {
                        target: kbApp.field
                        function onEditingFinished(): void {
                            if (kbApp.text.trim() === kbRow.modelData.app) return;
                            page.putRules(kbApp.text.trim() ? page.kbRules.map((r, i) => i === kbRow.index ? { app: kbApp.text.trim(), layout: r.layout } : r)
                                                            : page.kbRules.filter((r, i) => i !== kbRow.index));
                        }
                    }
                    Flow {
                        Layout.fillWidth: true
                        spacing: 4
                        Repeater {
                            model: page.layouts
                            Chip {
                                required property string modelData
                                text: modelData
                                maxWidth: 160
                                selected: K.layoutIndex(page.layouts, kbRow.modelData.layout) === page.layouts.indexOf(modelData)
                                onClicked: page.putRules(page.kbRules.map((r, i) => i === kbRow.index ? { app: r.app, layout: modelData } : r))
                            }
                        }
                    }
                    IconButton { icon: "delete"; padding: 4; onClicked: page.putRules(page.kbRules.filter((r, i) => i !== kbRow.index)) }
                }
            }
            AppPicker {
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.large * 2
                visible: page.layouts.length > 1 && page.kbRules.length < K.MAX_RULES
                maxListHeight: 220
                exclude: page.kbRules.map(r => r.app)
                onPicked: id => page.putRules(page.kbRules.concat([{ app: id, layout: page.layouts[Niri.state.layoutIdx ?? 0] ?? page.layouts[0] }]))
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
                icon: "keyboard_capslock"; title: I18n.tr("Nhấn riêng Shift trái để đổi bộ gõ")
                description: I18n.tr("Tắt nếu đang gõ hay bị nhảy về tiếng Anh: chỉ chạm Shift là đã đổi")
                StyledSwitch { checked: Fcitx.altShift; onToggled: Fcitx.setAltShift(checked) }
            }
            SettingRow {
                icon: "sync_alt"; title: I18n.tr("Giữ một chế độ gõ cho mọi cửa sổ")
                description: I18n.tr("Tắt thì mỗi cửa sổ nhớ riêng, cửa sổ mới bắt đầu bằng tiếng Anh")
                StyledSwitch { checked: Fcitx.cfg("Behavior", "ShareInputState", "No") === "All"; onToggled: Fcitx.setCfg("Behavior", "ShareInputState", checked ? "All" : "No") }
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
            SectionTitle { text: "Kiểm tra chuột" }
            MouseTester { Layout.fillWidth: true }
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
                NiriFlagSwitch { key: "input.mouse.naturalScroll" }
            }
            SettingRow {
                icon: "back_hand"; title: I18n.tr("Chuột tay trái")
                NiriFlagSwitch { key: "input.mouse.leftHanded" }
            }
            SettingRow {
                icon: "ads_click"; title: I18n.tr("Chọn cửa sổ theo con trỏ"); description: I18n.tr("Cửa sổ dưới con trỏ tự được chọn")
                NiriFlagSwitch { key: "input.focusFollowsMouse" }
            }
            SettingRow {
                icon: "near_me"; title: I18n.tr("Đưa con trỏ tới cửa sổ vừa chọn")
                NiriFlagSwitch { key: "input.warpMouseToFocus" }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Touchpad" }
            SettingRow {
                icon: "touchpad_mouse"; title: I18n.tr("Bật touchpad"); description: I18n.tr("Phím XF86TouchpadToggle cũng bật / tắt (có OSD)")
                StyledSwitch { checked: page.g("touchpad.off", false) !== true; onToggled: page.s("touchpad.off", checked ? null : true) }
            }
            SettingRow {
                icon: "touch_app"; title: I18n.tr("Chạm để bấm")
                NiriFlagSwitch { key: "input.touchpad.tap" }
            }
            SettingRow {
                icon: "swipe_vertical"; title: I18n.tr("Cuộn tự nhiên")
                NiriFlagSwitch { key: "input.touchpad.naturalScroll" }
            }
            SettingRow {
                icon: "keyboard_hide"; title: I18n.tr("Tắt khi đang gõ phím")
                NiriFlagSwitch { key: "input.touchpad.dwt" }
            }
            SettingRow {
                icon: "mouse"; title: I18n.tr("Tắt khi cắm chuột ngoài")
                NiriFlagSwitch { key: "input.touchpad.disabledOnExternalMouse" }
            }
            SettingRow {
                icon: "adjust"; title: I18n.tr("Tắt khi dùng nút trỏ (TrackPoint)")
                NiriFlagSwitch { key: "input.touchpad.dwtp" }
            }
            SettingRow {
                icon: "back_hand"; title: I18n.tr("Touchpad tay trái"); description: I18n.tr("Đổi chỗ chuột trái và chuột phải")
                NiriFlagSwitch { key: "input.touchpad.leftHanded" }
            }
            SettingRow {
                icon: "speed"; title: I18n.tr("Tốc độ touchpad")
                ValueSlider { from: -1; to: 1; stepSize: 0.05; value: page.g("touchpad.accelSpeed", 0); onMoved: v => page.s("touchpad.accelSpeed", Math.round(v * 100) / 100) }
            }
            SettingRow {
                icon: "trending_flat"; title: I18n.tr("Gia tốc touchpad")
                Segmented { options: [{ value: "adaptive", label: I18n.tr("Thích ứng") }, { value: "flat", label: I18n.tr("Phẳng (game)") }]; value: page.g("touchpad.accelProfile", "adaptive"); onPicked: v => page.s("touchpad.accelProfile", v) }
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                color: Theme.colors.m3outline
                text: I18n.tr("Công tắc hiện cả tính năng bật sẵn trong config niri gốc; tắt chúng sẽ hỏi trước khi gỡ dòng khỏi file đó (có sao lưu).")
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            NiriOptsPage { Layout.fillWidth: true; fileKey: "input"; title: I18n.tr("Nhập liệu niri: thêm"); intro: I18n.tr("Workspace qua lại, nút nguồn, cách cuộn/click của touchpad, tốc độ cuộn, kiểu bàn phím theo cửa sổ.") }
            StyledText { text: I18n.tr("Mọi dòng của file (nâng cao)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            NiriTree { file: "input"; root: ["input"] }
        }
    }
}
