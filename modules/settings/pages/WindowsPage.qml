import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/niriconf.js" as N
import "../../../lib/sticky.js" as St
import "../../../lib/launcher.js" as L
import "../../../lib/switcher.js" as Sw

// niri window layout → ~/.config/niri/sell-layout.kdl.
ColumnLayout {
    id: page
    function g(k: string, fb: var): var { return Config.get("niri.layout." + k, fb); }
    function s(k: string, v: var): void { NiriConf.set("layout." + k, v); }

    spacing: Theme.spacing.small
    Component.onCompleted: NiriConf.checkIncludes()

    IncludeHint { file: "sell-layout.kdl" }

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: I18n.tr("Bố cục & viền"), icon: "view_column" }, { label: I18n.tr("Quy tắc cửa sổ"), icon: "rule" }, { label: I18n.tr("Nâng cao"), icon: "tune" }, { label: I18n.tr("Hiệu ứng"), icon: "animation" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Bố cục" }
            SettingRow {
                icon: "space_bar"; title: I18n.tr("Khoảng cách giữa cửa sổ")
                ValueSlider { from: 0; to: 48; stepSize: 1; suffix: " px"; value: page.g("gaps", 16); onMoved: v => page.s("gaps", Math.round(v)) }
            }
            SettingRow {
                icon: "rounded_corner"; title: I18n.tr("Bo góc cửa sổ")
                ValueSlider { from: 0; to: 24; stepSize: 1; suffix: " px"; value: page.g("radius", N.DEFAULT_RADIUS); onMoved: v => page.s("radius", Math.round(v)) }
            }
            SettingRow {
                icon: "view_column"; title: I18n.tr("Độ rộng cột mặc định")
                Segmented {
                    options: [{ value: 0.33333, label: "1/3" }, { value: 0.5, label: "1/2" }, { value: 0.66667, label: "2/3" }, { value: 1, label: I18n.tr("Toàn bộ") }]
                    value: page.g("defaultWidth", 0.5)
                    onPicked: v => page.s("defaultWidth", v)
                }
            }
            SettingRow {
                icon: "center_focus_strong"; title: I18n.tr("Căn giữa cột được focus")
                Segmented {
                    options: [{ value: "never", label: I18n.tr("Không") }, { value: "on-overflow", label: I18n.tr("Khi tràn") }, { value: "always", label: I18n.tr("Luôn luôn") }]
                    value: page.g("centerColumn", "never")
                    onPicked: v => page.s("centerColumn", v)
                }
            }
            SettingRow {
                icon: "keyboard_double_arrow_right"; title: I18n.tr("Mũi tên chỉ cửa sổ khuất")
                description: Niri.viewSupported === false
                    ? I18n.tr("Bản niri đang chạy không gửi vị trí cột trên màn (niri 26.04): mũi tên và viền bản đồ Cột chưa hiện được — cần niri mới hơn")
                    : I18n.tr("Ở mép màn khi còn cột nằm ngoài màn bên đó; bấm để tới cột gần nhất")
                CfgSwitch { key: "windows.edgeHints"; def: true }
            }

            // 6.94: the Alt+Tab switcher's look (modules/switcher/Switcher.qml, lib/switcher.js)
            SectionTitle { text: "Chuyển cửa sổ (Alt+Tab)" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Cửa sổ dùng gần nhất trước, mọi workspace. Tab / mũi tên để chọn, thả Alt để chuyển, Esc để huỷ")
            }
            TilePicker {
                tileWidth: 150; previewHeight: 70
                value: Sw.style(Config.get("switcher.style", "carousel"))
                options: [{ value: "carousel", label: I18n.tr("Băng chuyền") }, { value: "grid", label: I18n.tr("Lưới") }, { value: "compact", label: I18n.tr("Gọn") }]
                preview: Item {
                    id: swp
                    readonly property string st: parent.optValue
                    width: parent.availWidth; height: parent.availHeight
                    Repeater {
                        model: swp.st === "grid" ? 6 : 4
                        Rectangle {
                            required property int index
                            readonly property int c: swp.st === "grid" ? index % 3 : swp.st === "carousel" ? index : 0
                            readonly property int r: swp.st === "grid" ? Math.floor(index / 3) : swp.st === "compact" ? index : 0
                            readonly property real w: swp.st === "compact" ? swp.width * 0.8 : swp.st === "grid" ? swp.width * 0.22 : swp.width * 0.19
                            readonly property real h: swp.st === "compact" ? swp.height * 0.15 : swp.st === "grid" ? swp.height * 0.36 : swp.height * 0.6
                            x: swp.st === "compact" ? swp.width * 0.1 : swp.width * (swp.st === "grid" ? 0.14 : 0.07) + c * (w + swp.width * 0.04)
                            y: swp.st === "compact" ? swp.height * 0.12 + r * (h + swp.height * 0.06) : swp.st === "grid" ? swp.height * 0.1 + r * (h + swp.height * 0.08) : swp.height * 0.2
                            width: w; height: h
                            radius: 4
                            color: index === 1 ? Qt.alpha(Theme.colors.m3primary, 0.45) : Theme.colors.m3surfaceContainerHighest
                            border.width: index === 1 ? 1 : 0
                            border.color: Theme.colors.m3primary
                        }
                    }
                }
                onPicked: v => Config.set("switcher.style", v)
            }

            // 6.38: sticky windows (services/Sticky.qml)
            SectionTitle { text: "Cửa sổ dính" }
            SettingRow {
                icon: "keep"; title: I18n.tr("Cửa sổ dính đi theo workspace")
                description: I18n.tr("Khi đổi workspace trên một màn, cửa sổ dính của màn đó chuyển theo. Bật/tắt cho một cửa sổ: launcher # rồi Ctrl+S, hoặc phím gắn với qs ipc call sticky toggle")
                CfgSwitch { key: "sticky.enabled"; def: true }
            }
            SettingRow {
                id: stickyAdd
                enabled: Sticky.on; opacity: enabled ? 1 : 0.4; icon: "add"; title: I18n.tr("Luôn dính")
                description: I18n.tr("Chọn app đang mở, hoặc cửa sổ xem video nổi (Picture-in-Picture) của trình duyệt")
                function add(rule: string): void { Config.set("sticky.apps", St.clean(Sticky.ruleList.concat([rule]))); }
                Chip {
                    text: I18n.tr("Video nổi (PiP)"); icon: "picture_in_picture"
                    visible: Sticky.ruleList.indexOf("title:Picture-in-Picture") < 0
                    onClicked: stickyAdd.add("title:Picture-in-Picture")
                }
            }
            Flow {
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.extraLarge
                spacing: Theme.spacing.small
                visible: Sticky.on
                Repeater {
                    // the apps of the open windows not yet in the list
                    model: [...new Set((Niri.windows ?? []).map(w => w.app_id).filter(a => a && Sticky.ruleList.indexOf(a) < 0))].sort()
                    Chip {
                        required property string modelData
                        text: modelData; icon: "add"
                        onClicked: stickyAdd.add(modelData)
                    }
                }
            }
            Repeater {
                model: Sticky.ruleList
                SettingRow {
                    id: stickyRule
                    required property string modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    enabled: Sticky.on; opacity: enabled ? 1 : 0.4
                    readonly property var rule: St.describe(modelData)
                    icon: rule.byTitle ? "title" : "apps"
                    title: rule.byTitle ? I18n.tr("Tiêu đề có \"%1\"").arg(rule.text) : rule.text
                    IconButton { icon: "close"; padding: 4; onClicked: Config.set("sticky.apps", L.togglePin(Sticky.ruleList, stickyRule.modelData)) }
                }
            }

            SectionTitle { text: "Viền" }
            SettingRow {
                icon: "crop_square"; title: I18n.tr("Viền focus (focus ring)")
                ValueSlider { enabled: !page.g("focusRing.off", false); from: 1; to: 8; stepSize: 1; suffix: " px"; value: page.g("focusRing.width", N.DEFAULT_RING_WIDTH); onMoved: v => page.s("focusRing.width", Math.round(v)) }
                StyledSwitch { checked: !page.g("focusRing.off", false); onToggled: page.s("focusRing.off", !checked) }
            }
            SettingRow {
                icon: "border_outer"; title: I18n.tr("Viền cửa sổ (border)")
                ValueSlider { enabled: !page.g("border.off", true); from: 1; to: 8; stepSize: 1; suffix: " px"; value: page.g("border.width", N.DEFAULT_RING_WIDTH); onMoved: v => page.s("border.width", Math.round(v)) }
                StyledSwitch { checked: !page.g("border.off", true); onToggled: page.s("border.off", !checked) }
            }
            SettingRow {
                icon: "web_asset_off"; title: I18n.tr("Bỏ thanh tiêu đề của app (CSD)"); description: I18n.tr("Yêu cầu app không tự vẽ thanh tiêu đề")
                NiriFlagSwitch { key: "layout.preferNoCsd" }
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                color: Theme.colors.m3outline
                text: I18n.tr("Màu viền đi theo màu của shell (Giao diện → Áp màu cho ứng dụng khác → Viền cửa sổ).")
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // per-app niri window rules (the apps, then each app's rules)
            WindowRulesPage { Layout.fillWidth: true }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // the rest of niri's layout options, visually (background, preset widths, struts, shadow…)
            NiriOptsPage { Layout.fillWidth: true; fileKey: "layout"; title: I18n.tr("Bố cục niri: thêm"); intro: I18n.tr("Màu nền, các mức độ rộng cột, chừa lề màn hình, bóng đổ, gợi ý khi kéo.") }
            StyledText { text: I18n.tr("Mọi dòng của file (nâng cao)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            NiriTree { file: "layout"; root: ["layout"] }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // niri animations: each one tuned visually (spring / curve / off) with a preview
            AnimationsPage { Layout.fillWidth: true }
        }
    }
}
