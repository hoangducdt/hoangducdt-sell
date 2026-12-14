import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/niriconf.js" as N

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
