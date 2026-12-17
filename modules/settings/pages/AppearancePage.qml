import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/palette.js" as Palette
import "../../../lib/colorpick.js" as CP

ColumnLayout {
    spacing: Theme.spacing.small

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: I18n.tr("Màu sắc"), icon: "palette" }, { label: I18n.tr("Chữ & hiệu ứng"), icon: "text_fields" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Chế độ" }
            SettingRow {
                icon: "dark_mode"; title: I18n.tr("Sáng / tối")
                Segmented { options: [{ value: "dark", label: I18n.tr("Tối") }, { value: "light", label: I18n.tr("Sáng") }]; value: Theme.mode; onPicked: v => Config.set("appearance.mode", v) }
            }
            // 6.1: services/AutoMode.qml switches at the next time; a pick above stays until then
            SettingRow {
                icon: "brightness_auto"; title: I18n.tr("Tự đổi sáng / tối")
                description: AutoMode.nextAt > 0 ? I18n.tr("Lần đổi tới: ") + Qt.formatTime(new Date(AutoMode.nextAt), "HH:mm")
                    : AutoMode.mode === "sun" && !Weather.city ? I18n.tr("Cần thành phố ở Chung → Thời tiết")
                    : I18n.tr("Theo giờ, hoặc theo mặt trời mọc / lặn ở thành phố thời tiết")
                Segmented {
                    options: [{ value: "off", label: I18n.tr("Tắt") }, { value: "schedule", label: I18n.tr("Theo giờ") }, { value: "sun", label: I18n.tr("Theo mặt trời") }]
                    value: AutoMode.mode
                    onPicked: v => Config.set("appearance.auto.mode", v)
                }
            }
            SettingRow {
                visible: AutoMode.mode === "schedule"
                icon: "schedule"; title: I18n.tr("Giờ đổi"); description: I18n.tr("Giờ sáng → giờ tối (HH:MM)")
                TextBox { boxWidth: 90; text: Config.get("appearance.auto.light", "07:00"); onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("appearance.auto.light", t); } }
                StyledText { text: "→" }
                TextBox { boxWidth: 90; text: Config.get("appearance.auto.dark", "19:00"); onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("appearance.auto.dark", t); } }
            }

            SectionTitle { text: "Màu sắc" }
            SettingRow {
                icon: "palette"; title: I18n.tr("Nguồn màu"); description: I18n.tr("Lấy từ hình nền, bảng màu có sẵn hoặc tự chọn")
                Segmented {
                    options: [{ value: "wallpaper", label: I18n.tr("Hình nền") }, { value: "preset", label: I18n.tr("Bảng màu") }, { value: "custom", label: I18n.tr("Tự chọn") }]
                    value: Theme.colorSource
                    onPicked: v => Config.set("appearance.colorSource", v)
                }
            }
            // matugen scheme: a tile per scheme in the colours it gives the current wallpaper
            // (scripts/scheme-previews.sh, cached per wallpaper)
            StyledText { text: I18n.tr("Kiểu phối màu"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small
                visible: Theme.colorSource === "wallpaper" }
            TilePicker {
                id: schemes
                visible: Theme.colorSource === "wallpaper"
                property var previews: ({})
                property var sources: []
                readonly property string src: Wallpaper.current
                readonly property int index: ThemeExport.sourceIndex
                translate: false
                tileWidth: 132
                previewHeight: 58
                value: Config.get("appearance.scheme", "scheme-tonal-spot")
                options: ["scheme-tonal-spot", "scheme-vibrant", "scheme-expressive", "scheme-content", "scheme-fidelity", "scheme-fruit-salad", "scheme-rainbow", "scheme-neutral", "scheme-monochrome"]
                    .map(n => ({ value: n, label: ({ "scheme-tonal-spot": I18n.tr("Dịu (mặc định)"), "scheme-vibrant": I18n.tr("Sôi nổi"), "scheme-expressive": I18n.tr("Biểu cảm"),
                        "scheme-content": I18n.tr("Sát màu ảnh"), "scheme-fidelity": I18n.tr("Trung thực"), "scheme-fruit-salad": I18n.tr("Nhiều màu"),
                        "scheme-rainbow": I18n.tr("Cầu vồng"), "scheme-neutral": I18n.tr("Trung tính"), "scheme-monochrome": I18n.tr("Đơn sắc") })[n] ?? n }))
                preview: Item {
                    id: sw
                    // until the previews arrive: the current theme's colours
                    readonly property var c: schemes.previews[parent.optValue]?.[Theme.mode] ?? null
                    readonly property color surface: c ? c.surfaceContainer : Theme.colors.m3surfaceContainer
                    width: 112; height: 52
                    Rectangle {
                        anchors.fill: parent
                        radius: 8
                        color: sw.surface
                        border.width: 1
                        border.color: Qt.alpha(Theme.colors.m3outlineVariant, 0.6)
                    }
                    // a mini panel: primary pill + accents + a container bar
                    Rectangle { x: 8; y: 8; width: 40; height: 12; radius: 6; color: sw.c ? sw.c.primary : Theme.colors.m3primary }
                    Rectangle { x: 54; y: 8; width: 12; height: 12; radius: 6; color: sw.c ? sw.c.secondary : Theme.colors.m3secondary }
                    Rectangle { x: 72; y: 8; width: 12; height: 12; radius: 6; color: sw.c ? sw.c.tertiary : Theme.colors.m3tertiary }
                    Rectangle { x: 8; y: 28; width: 96; height: 16; radius: 5; color: sw.c ? sw.c.primaryContainer : Theme.colors.m3primaryContainer
                        Rectangle { x: 6; y: 6; width: 44; height: 4; radius: 2; color: sw.c ? sw.c.onSurface : Theme.colors.m3onSurface; opacity: 0.7 }
                    }
                }
                onPicked: v => Config.set("appearance.scheme", v)
                function load(): void {
                    if (!visible || !src || previewProc.running) return;
                    previewProc.command = ["bash", Quickshell.shellDir + "/scripts/scheme-previews.sh", src, Paths.cacheDir + "/scheme-previews/" + Qt.md5(src) + "-" + index + ".json", String(index)];
                    previewProc.running = true;
                }
                // another wallpaper: its own colours (never the previous one's, even if the run fails)
                onSrcChanged: { previews = ({}); sources = []; load(); }
                onIndexChanged: { previews = ({}); load(); }
                onVisibleChanged: load()
                Component.onCompleted: load()
                Process {
                    id: previewProc
                    property string out: command.length ? command[3] : ""
                    // the wallpaper changed during the run: run again for the new one
                    onExited: code => { if (code === 0) previewFile.reload(); if (command[2] !== schemes.src || command[4] !== String(schemes.index)) schemes.load(); }
                }
                FileView {
                    id: previewFile
                    path: previewProc.out
                    printErrors: false
                    onLoaded: { try { const d = JSON.parse(text()); if (d.source === schemes.src && (d.index ?? 0) === schemes.index) { schemes.previews = d.schemes; schemes.sources = d.sources ?? []; } } catch (e) {} }
                }
            }
            // the wallpaper colour the palette starts from (matugen's source colours, most dominant first)
            RowLayout {
                visible: Theme.colorSource === "wallpaper" && schemes.sources.length > 1
                spacing: Theme.spacing.small
                StyledText { text: I18n.tr("Màu gốc từ hình nền"); color: Theme.colors.m3onSurfaceVariant; Layout.rightMargin: Theme.spacing.small }
                Repeater {
                    model: schemes.sources
                    Rectangle {
                        required property string modelData
                        required property int index
                        readonly property bool chosen: index === schemes.index
                        implicitWidth: 30; implicitHeight: 30; radius: 15
                        color: modelData
                        border.width: chosen ? 3 : 1
                        border.color: chosen ? Theme.colors.m3onSurface : Qt.alpha(Theme.colors.m3outlineVariant, 0.8)
                        MaterialIcon { anchors.centerIn: parent; visible: parent.chosen; icon: "check"; font.pixelSize: 16; color: Palette.luminance(parent.modelData) > 0.18 ? "#000000" : "#ffffff" }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: Config.set("appearance.sourceIndex", parent.index) }
                    }
                }
            }
            // Search + create: theme search and theme editor
            RowLayout {
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                spacing: Theme.spacing.small
                TextBox { id: themeSearch; boxWidth: 260; placeholder: I18n.tr("Tìm theme…"); onCommitted: t => themes.query = t }
                Item { Layout.fillWidth: true }
                Chip { text: I18n.tr("Tạo theme"); icon: "add"; selected: editor.visible; onClicked: { editor.load(""); editor.visible = !editor.visible; } }
            }
            ThemeEditor {
                id: editor
                visible: false
                onDone: visible = false
            }

            // Theme gallery: wallpaper (matugen) card + presets + your own themes, each in its own colours.
            GridLayout {
                id: themes
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                columns: 3
                rowSpacing: Theme.spacing.small
                columnSpacing: Theme.spacing.small
                readonly property string sel: Theme.colorSource === "preset" ? Config.get("appearance.preset", "catppuccin") : Theme.colorSource === "wallpaper" ? "@matugen" : ""
                property string query: ""
                readonly property var keys: {
                    const users = Object.keys(Theme.userThemes);
                    const all = users.concat(Palette.presetNames().sort((x, y) => Palette.presetLabel(x).localeCompare(Palette.presetLabel(y))));
                    const items = all.map(k => ({ key: k, label: Palette.presetLabel(k, Theme.userThemes) }));
                    return (query ? [] : ["@matugen"]).concat(CP.filterThemes(items, query).map(i => i.key));
                }

                Repeater {
                    model: themes.keys
                    StyledRect {
                        id: tcard
                        required property string modelData
                        readonly property bool isMatugen: modelData === "@matugen"
                        readonly property var sw: isMatugen ? [Theme.colors.m3surface, Theme.colors.m3onSurface, Theme.colors.m3primary, Theme.colors.m3secondary, Theme.colors.m3tertiary, Theme.colors.m3error]
                                                            : Palette.presetSwatch(modelData, Theme.mode, Theme.userThemes)
                        readonly property bool sel: themes.sel === modelData
                        Layout.fillWidth: true
                        Layout.columnSpan: isMatugen ? 3 : 1
                        implicitHeight: 44
                        radius: Theme.rounding.normal
                        color: sw[0]
                        border.width: sel ? 2 : 1
                        border.color: sel ? Theme.colors.m3primary : Qt.alpha(sw[1], 0.15)
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: Theme.padding.large
                            anchors.rightMargin: Theme.padding.large
                            StyledText {
                                Layout.fillWidth: true
                                text: tcard.isMatugen ? I18n.tr("Màu theo hình nền") : Palette.presetLabel(tcard.modelData, Theme.userThemes).toUpperCase()
                                font.letterSpacing: 1
                                font.weight: Font.DemiBold
                                size: "small"
                                color: tcard.sel ? tcard.sw[2] : tcard.sw[1]
                                elide: Text.ElideRight
                            }
                            MaterialIcon {
                                visible: tcard.modelData.startsWith("user-")
                                icon: "edit"; font.pixelSize: 14; color: tcard.sw[1]
                                TapHandler { onTapped: { editor.load(tcard.modelData); editor.visible = true; } }
                            }
                            MaterialIcon {
                                visible: tcard.modelData.startsWith("user-")
                                icon: "delete"; font.pixelSize: 14; color: tcard.sw[5]
                                TapHandler {
                                    onTapped: {
                                        const u = Object.assign({}, Theme.userThemes); delete u[tcard.modelData];
                                        if (Config.get("appearance.preset", "catppuccin") === tcard.modelData) Config.set("appearance.colorSource", "wallpaper");
                                        Config.set("appearance.userThemes", u);
                                    }
                                }
                            }
                            Row {
                                spacing: 4
                                Repeater {
                                    model: tcard.sw.slice(1)
                                    Rectangle { required property var modelData; width: 8; height: 8; radius: 4; color: modelData }
                                }
                            }
                        }
                        StateLayer {
                            radius: tcard.radius
                            onActivated: {
                                if (tcard.isMatugen) { Config.set("appearance.colorSource", "wallpaper"); return; }
                                Config.set("appearance.preset", tcard.modelData);
                                Config.set("appearance.colorSource", "preset");
                            }
                        }
                    }
                }
            }
            SettingRow {
                visible: Theme.colorSource === "custom"
                icon: "colorize"; title: I18n.tr("Màu chủ đạo"); description: I18n.tr("Bảng màu được sinh từ màu này")
                ColorPicker {
                    Layout.preferredWidth: 320
                    value: Palette.validHex(Config.get("appearance.customColor", "#7fa9cc")) ?? "#7fa9cc"
                    onPicked: hex => customApply.restart()
                    Timer { id: customApply; interval: 300; onTriggered: Config.set("appearance.customColor", parent.value) }
                }
            }
            SettingRow {
                icon: "palette"; title: I18n.tr("Áp màu cho ứng dụng khác"); description: I18n.tr("Terminal, dòng lệnh, viền cửa sổ và ứng dụng GTK/Qt dùng cùng màu với shell (ứng dụng Qt: chọn bảng màu “sell” trong qt6ct)")
                // one labelled toggle chip per target (instead of bare switches); a Flow: six chips do not
                // fit one line in a narrow panel
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Repeater {
                        model: [{ k: "kitty", l: I18n.tr("Terminal") }, { k: "starship", l: I18n.tr("Dòng lệnh") }, { k: "niri", l: I18n.tr("Viền cửa sổ") }, { k: "gtk", l: I18n.tr("Ứng dụng GTK") }, { k: "qt", l: I18n.tr("Ứng dụng Qt") }, { k: "templates", l: I18n.tr("Template của bạn") }, { k: "vscode", l: "VS Code", d: false }, { k: "firefox", l: "Firefox / Zen", d: false }]
                        Chip {
                            required property var modelData
                            readonly property bool on: Config.get("appearance.export." + modelData.k, modelData.d ?? true)
                            text: modelData.l
                            icon: on ? "check" : "close"
                            selected: on
                            onClicked: Config.set("appearance.export." + modelData.k, !on)
                        }
                    }
                }
            }
            // 6.15.1 (services/BrowserColors.qml): what the two off-by-default chips change
            StyledText {
                visible: BrowserColors.vscodeOn || BrowserColors.firefoxOn
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                color: Theme.colors.m3outline
                text: I18n.tr("VS Code: thêm màu vào workbench.colorCustomizations trong settings.json (giữ màu bạn tự đặt). Firefox / Zen: sell-colors.css + một dòng @import trong userChrome.css của %1 hồ sơ — khởi động lại trình duyệt để thấy. Bản cũ sao lưu ở ~/.local/state/hoangducdt/cfg-backups.").arg(BrowserColors.profiles.length)
            }
            // colour templates of your own (5.83, services/Templates)
            SettingRow {
                visible: Config.get("appearance.export.templates", true)
                icon: "description"; title: I18n.tr("Template màu của bạn")
                description: (Templates.files.length ? I18n.tr("%1 template trong ~/.config/hoangducdt/templates").arg(Templates.files.length)
                                                     : I18n.tr("Tệp trong ~/.config/hoangducdt/templates, dòng đầu \"sell-output: <đường ra>\", màu dạng {{m3primary}}"))
                    + (Templates.problems.length ? "\n" + Templates.problems.join("\n") : "")
                    // (what the examples write at once and the step each one still needs; what goes away
                    // again — audit 7 R4#F2)
                    + "\n" + I18n.tr("Mẫu có sẵn ghi ngay: btop (chọn theme “sell” trong Options), fuzzel (thêm include=~/.config/fuzzel/sell-colors.ini vào fuzzel.ini), Vesktop (bật theme “sell”), fzf (~/.config/fish/conf.d/sell-fzf.fish, fish tự dùng). Tắt mục này hoặc xoá template: tệp đã tạo bị xoá, trừ tệp bạn đã sửa.")
                Chip { text: I18n.tr("Thêm mẫu có sẵn"); icon: "library_add"; onClicked: Templates.addExamples() }
                Chip { text: I18n.tr("Mở thư mục"); icon: "folder_open"; onClicked: Templates.openDir() }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Chữ & hiệu ứng" }
            StyledText { text: I18n.tr("Font giao diện"); font.weight: Font.DemiBold }
            FontPicker { value: Config.get("appearance.font.family", "system"); onPicked: f => Config.set("appearance.font.family", f) }
            StyledText { text: I18n.tr("Font mono (code, terminal trong shell)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            FontPicker { mono: true; value: Config.get("appearance.font.mono", "system"); onPicked: f => Config.set("appearance.font.mono", f) }
            SettingRow {
                icon: "format_size"; title: I18n.tr("Cỡ chữ")
                description: I18n.tr("Chữ của bar, panel, Cài đặt. Đồng hồ và thời tiết trên desktop co theo khung của chúng — kéo góc widget để đổi cỡ.")
                ValueSlider { from: 0.8; to: 1.4; stepSize: 0.05; decimals: 2; suffix: "×"; value: Theme.fontScale; onMoved: v => Config.set("appearance.font.scale", Math.round(v * 100) / 100) }
            }
            SettingRow {
                icon: "opacity"; title: I18n.tr("Độ trong suốt"); description: I18n.tr("Bar, dock và panel cùng một mức · 100 % = đặc · mặc định theo style")
                ValueSlider { from: 30; to: 100; stepSize: 5; suffix: " %"; value: Math.round((Theme.transparency.enabled ? Theme.transparency.base : 1) * 100); onMoved: v => Config.set("appearance.transparency", Math.round(v) / 100) }
                Chip { text: I18n.tr("Theo style"); selected: typeof Config.get("appearance.transparency", null) !== "number"; onClicked: Config.set("appearance.transparency", null) }
            }
            SettingRow {
                icon: "animation"; title: I18n.tr("Tốc độ animation"); description: I18n.tr("Nhỏ hơn = nhanh hơn")
                ValueSlider { from: 0.3; to: 2; stepSize: 0.1; decimals: 1; suffix: "×"; value: Config.get("appearance.animScale", 1); onMoved: v => Config.set("appearance.animScale", Math.round(v * 10) / 10) }
            }
            // accessibility (5.59): Theme.reduceMotion / Theme.highContrast
            SettingRow {
                icon: "motion_photos_off"; title: I18n.tr("Giảm chuyển động"); description: I18n.tr("Hiệu ứng tức thì; dừng quỹ đạo, sóng, đĩa quay, video nền và hiệu ứng của niri")
                StyledSwitch { checked: Theme.reduceMotion; onToggled: Config.set("appearance.reduceMotion", checked) }
            }
            SettingRow {
                icon: "contrast"; title: I18n.tr("Tương phản cao"); description: I18n.tr("Chữ đạt tương phản 7:1 (WCAG AAA), bỏ kính mờ")
                StyledSwitch { checked: Theme.highContrast; onToggled: Config.set("appearance.highContrast", checked) }
            }
            SettingRow {
                icon: "speed"; title: I18n.tr("Chế độ hiệu năng"); description: I18n.tr("Tắt bóng đổ, visualiser, video nền; animation nhanh hơn")
                CfgSwitch { key: "general.performance"; def: false }
            }
            SettingRow {
                visible: Battery.present            // a laptop only
                icon: "battery_saver"; title: I18n.tr("Tự bật khi chạy pin"); description: I18n.tr("Laptop rút sạc: chế độ hiệu năng tự bật, cắm sạc lại thì tắt")
                CfgSwitch { key: "general.performanceOnBattery"; def: true }
            }
        }
    }
}
