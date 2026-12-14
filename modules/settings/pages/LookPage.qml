import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/syslook.js" as LK
import "../../../lib/maintenance.js" as Mt

// How other apps look: GTK theme, light/dark preference, icons, cursor, fonts.
ColumnLayout {
    id: page
    readonly property var fonts: LK.usableFonts(Qt.fontFamilies(), SysLook.bitmapFonts)
    function idx(list: var, v: var): int { return Math.max(0, list.indexOf(v)); }

    spacing: Theme.spacing.small
    Component.onCompleted: SysLook.refresh()

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: I18n.tr("Ứng dụng"), icon: "apps" }, { label: I18n.tr("Con trỏ chuột"), icon: "mouse" }, { label: I18n.tr("Font chữ"), icon: "font_download" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ứng dụng" }
            SettingRow {
                icon: "dark_mode"; title: I18n.tr("Chế độ màu ưa thích"); description: I18n.tr("Ứng dụng GTK/libadwaita/Qt theo đó")
                Segmented {
                    options: [{ value: "prefer-dark", label: I18n.tr("Tối") }, { value: "prefer-light", label: I18n.tr("Sáng") }, { value: "default", label: I18n.tr("Mặc định") }]
                    value: SysLook.cur["color-scheme"] ?? "default"
                    onPicked: v => SysLook.set("color-scheme", v)
                }
            }
            SettingRow {
                icon: "brush"; title: "Theme GTK"
                ChipPicker { options: (SysLook.themes.gtk ?? []).map(t => ({ value: t, label: t, icon: "palette" })); value: SysLook.cur["gtk-theme"]; onPicked: v => SysLook.set("gtk-theme", v) }
            }
            // icon themes previewed with their own icons; the secondary fills icons the primary lacks
            StyledText { text: I18n.tr("Bộ icon chính"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 150
                previewHeight: 56
                translate: false
                value: SysLook.iconPrimary
                options: (SysLook.themes.icon ?? []).filter(t => t !== "hicolor" && t !== "locolor").map(t => ({ value: t, label: t }))
                preview: IconSamples { theme: parent.optValue }
                onPicked: v => SysLook.setIcons(v, SysLook.iconSecondary === v ? "" : SysLook.iconSecondary)
            }
            StyledText { text: I18n.tr("Bộ icon phụ — dùng cho icon mà bộ chính không có"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 150
                previewHeight: 56
                translate: false
                value: SysLook.iconSecondary
                options: [{ value: "", label: I18n.tr("Không") }].concat((SysLook.themes.icon ?? [])
                    .filter(t => t !== "hicolor" && t !== "locolor" && t !== SysLook.iconPrimary).map(t => ({ value: t, label: t })))
                preview: IconSamples { theme: parent.optValue }
                onPicked: v => SysLook.setIcons(SysLook.iconPrimary, v)
            }
            // the shell's own icons: Quickshell takes the icon theme once, at start (scripts/run.sh)
            SettingRow {
                readonly property string started: Quickshell.env("QS_ICON_THEME") ?? ""
                visible: started !== "" && (SysLook.cur["icon-theme"] ?? started) !== started
                icon: "restart_alt"; title: I18n.tr("Icon trong shell đổi sau khi khởi động lại shell")
                description: I18n.tr("Dock, khay hệ thống và trình mở ứng dụng vẫn dùng bộ icon lúc shell khởi động.")
                Chip { text: I18n.tr("Khởi động lại"); icon: "restart_alt"; onClicked: Quickshell.execDetached(Mt.restartCmd(Paths.appName, Quickshell.shellDir)) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Con trỏ chuột" }
            IncludeHint { file: "sell-input.kdl" }
            // cursor themes shown with their own cursors (pointer, hand, text, busy)
            StyledText { text: I18n.tr("Theme con trỏ"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 170
                previewHeight: 48
                translate: false
                value: SysLook.cur["cursor-theme"]
                options: (SysLook.themes.cursor ?? []).map(t => ({ value: t, label: t }))
                preview: Row {
                    readonly property var files: SysLook.cursorSamples[parent.optValue] ?? ({})
                    spacing: 8
                    Repeater {
                        model: ["pointer", "hand", "text", "busy"]
                        Image {
                            required property string modelData
                            width: 30; height: 30
                            source: parent.files[modelData] ? "file://" + parent.files[modelData] : ""
                            sourceSize: Qt.size(60, 60)
                            fillMode: Image.PreserveAspectFit
                            smooth: true
                        }
                    }
                }
                onPicked: v => SysLook.set("cursor-theme", v)
            }
            SettingRow {
                icon: "zoom_in"; title: I18n.tr("Cỡ con trỏ")
                Segmented {
                    options: [{ value: "24", label: "24" }, { value: "32", label: "32" }, { value: "48", label: "48" }, { value: "64", label: "64" }]
                    value: SysLook.cur["cursor-size"] ?? "24"
                    onPicked: v => SysLook.set("cursor-size", Number(v))
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Font chữ" }
            StyledText { text: I18n.tr("Font giao diện ứng dụng (GTK/Qt) — shell cũng dùng font này khi chọn \"Theo hệ thống\""); font.weight: Font.DemiBold }
            FontPicker { allowSystem: false; value: SysLook.font("font-name").family; onPicked: f => SysLook.setFont("font-name", f, SysLook.font("font-name").size) }
            SettingRow {
                icon: "format_size"; title: I18n.tr("Cỡ font giao diện")
                ValueSlider { from: 8; to: 16; stepSize: 0.5; decimals: 1; value: SysLook.font("font-name").size; onMoved: v => SysLook.setFont("font-name", SysLook.font("font-name").family, v) }
            }
            StyledText { text: I18n.tr("Phông chữ đơn cách (terminal, code)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            FontPicker { mono: true; allowSystem: false; value: SysLook.font("monospace-font-name").family; onPicked: f => SysLook.setFont("monospace-font-name", f, SysLook.font("monospace-font-name").size) }
            SettingRow {
                icon: "format_size"; title: I18n.tr("Cỡ font monospace")
                ValueSlider { from: 8; to: 18; stepSize: 0.5; decimals: 1; value: SysLook.font("monospace-font-name").size; onMoved: v => SysLook.setFont("monospace-font-name", SysLook.font("monospace-font-name").family, v) }
            }
        }
    }
}
