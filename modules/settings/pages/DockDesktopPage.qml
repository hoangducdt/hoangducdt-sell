import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    spacing: Theme.spacing.small

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: "Dock", icon: "dock_to_bottom" }, { label: I18n.tr("Widget desktop"), icon: "widgets" }, { label: I18n.tr("Góc màn hình"), icon: "picture_in_picture" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Dock" }
            ScreenScope { id: dsc; section: "dock" }
            SettingRow {
                enabled: !dsc.scoped; opacity: enabled ? 1 : 0.4; icon: "dock_to_bottom"; title: I18n.tr("Hiện dock")
                CfgSwitch { key: "dock.enabled"; def: true }
            }
            SettingRow {
                icon: "unfold_less"; title: I18n.tr("Tự ẩn"); description: I18n.tr("Hiện khi đưa chuột chạm mép màn hình; tắt = dock chiếm chỗ cố định")
                StyledSwitch { checked: dsc.get("autoHide", true); onToggled: dsc.put("autoHide", checked) }
            }
            SettingRow {
                icon: "blur_on"; title: I18n.tr("Làm mờ nền sau dock")
                StyledSwitch { checked: dsc.get("blur", true); onToggled: dsc.put("blur", checked) }
            }
            SettingRow {
                icon: "photo_size_select_small"; title: I18n.tr("Kích thước icon")
                ValueSlider { from: 16; to: 72; stepSize: 2; suffix: " px"; value: dsc.get("iconSize", 30); onMoved: v => dsc.put("iconSize", Math.round(v)) }
            }
            SettingRow {
                icon: "apps"; title: I18n.tr("Nút ứng dụng"); description: I18n.tr("Mở launcher, ở đầu dock")
                StyledSwitch { checked: dsc.get("launcherButton", false); onToggled: dsc.put("launcherButton", checked) }
            }
            SettingRow {
                icon: "delete"; title: I18n.tr("Nút thùng rác"); description: I18n.tr("Ở cuối dock: bấm mở thùng rác, chuột phải để dọn sạch; số trên icon là số mục")
                StyledSwitch { checked: dsc.get("trashButton", false); onToggled: dsc.put("trashButton", checked) }
            }
            SettingRow {
                icon: "more_horiz"; title: I18n.tr("Số ô tối đa trên dock"); description: I18n.tr("Phần dư vào nút … (bấm mở lưới app); 0 = vừa 90% chiều dài màn hình")
                ValueSlider { from: 0; to: 40; stepSize: 1; value: dsc.get("maxItems", 0); onMoved: v => dsc.put("maxItems", Math.round(v)) }
            }
            SectionTitle { text: I18n.tr("Ứng dụng ghim") }
            PinnedApps { Layout.fillWidth: true; screen: dsc.scope }

            StyledText { text: I18n.tr("Vị trí"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            // the bar's edge: picking it swaps the dock and the bar
            EdgePicker { which: "dock"; screen: dsc.scope }
            StyledText { text: I18n.tr("Kiểu dock"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 170
                previewHeight: 80
                value: dsc.get("style", "auto")
                options: [{ value: "auto", label: I18n.tr("Theo theme") }, { value: "floating", label: I18n.tr("Nổi") }, { value: "attached", label: I18n.tr("Dính mép") },
                          { value: "flat", label: I18n.tr("Phẳng") }, { value: "glass", label: I18n.tr("Kính") }, { value: "compact", label: I18n.tr("Gọn") }]
                preview: DockPreview { kind: parent.optValue; width: parent.availWidth; height: parent.availHeight }
                onPicked: v => dsc.put("style", v)
            }
            SettingRow {
                icon: "auto_awesome_motion"; title: I18n.tr("Tự ẩn thông minh"); description: I18n.tr("Hiện khi workspace trống, ẩn khi có cửa sổ (cần bật Tự ẩn)")
                StyledSwitch { checked: dsc.get("smartHide", false); onToggled: dsc.put("smartHide", checked) }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Độ trễ khi ẩn")
                ValueSlider { from: 0; to: 2000; stepSize: 100; suffix: " ms"; value: dsc.get("autoHideDelay", 400); onMoved: v => dsc.put("autoHideDelay", Math.round(v)) }
            }
            SettingRow {
                icon: "zoom_in"; title: I18n.tr("Phóng to khi rê chuột"); description: I18n.tr("1 = tắt")
                ValueSlider { from: 1; to: 2.5; stepSize: 0.05; decimals: 2; suffix: "×"; value: dsc.get("magnify", 1.7); onMoved: v => dsc.put("magnify", Math.round(v * 100) / 100) }
            }
            // 6.136.1: modules/dock/DockWindows.qml (one setting for every screen)
            SettingRow {
                icon: "preview"; title: I18n.tr("Xem trước cửa sổ khi rê icon")
                description: I18n.tr("Các cửa sổ của app mọc ra từ dock; có ảnh khi biết cửa sổ nằm đâu trên màn (cửa sổ nổi, cửa sổ gần kín màn), còn lại là thẻ icon")
                CfgSwitch { key: "dock.windowPreviews"; def: true }
            }
            SettingRow {
                icon: "filter_center_focus"; title: I18n.tr("Cửa sổ được tính"); description: I18n.tr("Ứng dụng đang chạy hiện trên dock")
                Segmented {
                    options: [{ value: "all", label: I18n.tr("Tất cả") }, { value: "output", label: I18n.tr("Màn hình này") }, { value: "workspace", label: I18n.tr("Workspace hiện tại") }]
                    value: dsc.get("scope", "all")
                    onPicked: v => dsc.put("scope", v)
                }
            }
            SettingRow {
                icon: "apps"; title: I18n.tr("Hiện app đang chạy (không ghim)")
                StyledSwitch { checked: dsc.get("showRunning", true); onToggled: dsc.put("showRunning", checked) }
            }
            SettingRow {
                icon: "more_horiz"; title: I18n.tr("Chấm chỉ báo app đang chạy")
                StyledSwitch { checked: dsc.get("indicators", true); onToggled: dsc.put("indicators", checked) }
            }
            SettingRow {
                icon: "filter_2"; title: I18n.tr("Số cửa sổ trên icon")
                StyledSwitch { checked: dsc.get("badges", true); onToggled: dsc.put("badges", checked) }
            }
            SettingRow {
                icon: "rectangle"; title: I18n.tr("Nền dock"); description: I18n.tr("Tắt để chỉ còn icon")
                StyledSwitch { checked: dsc.get("background", true); onToggled: dsc.put("background", checked) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Widget desktop" }
            SettingRow {
                icon: "widgets"; title: I18n.tr("Widget trên desktop")
                description: Widgets.list.length + I18n.tr(" widget · kéo thả, đổi cỡ, thêm/xoá trong chế độ chỉnh (hoặc chuột phải desktop → Chỉnh widget)")
                Chip { text: I18n.tr("Chỉnh widget"); icon: "edit"; selected: true; onClicked: { ShellState.settingsOpen = false; Widgets.startEdit(Niri.focusedOutput ?? ""); } }
            }
            Repeater {
                model: Widgets.list
                SettingRow {
                    required property var modelData
                    icon: Widgets.types[modelData.type]?.icon ?? "widgets"
                    title: (Widgets.types[modelData.type]?.label ?? modelData.type) + " · " + modelData.screen
                    description: modelData.x + ", " + modelData.y + " · " + modelData.w + "×" + modelData.h
                    IconButton { icon: "delete"; padding: 4; onClicked: Widgets.remove(modelData.id) }
                }
            }
            SettingRow {
                icon: "partly_cloudy_day"; title: I18n.tr("Thời tiết"); description: Weather.city ? I18n.tr("Thành phố: ") + Weather.city : I18n.tr("Widget thời tiết cần đặt thành phố ở Thông báo & Nguồn → Thời tiết")
            }
            SettingRow {
                icon: "equalizer"; title: I18n.tr("Số cột sóng nhạc"); description: I18n.tr("Cava, cho widget và module sóng nhạc; nhiều cột tốn CPU hơn")
                CfgSlider { from: 8; to: 256; stepSize: 4; key: "desktop.visualiser.bars"; def: 220 }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Góc màn hình" }
            SettingRow {
                icon: "rounded_corner"; title: I18n.tr("Bo góc màn hình")
                CfgSlider { from: 0; to: 32; stepSize: 1; suffix: " px"; key: "screenCorners.radius"; def: 16 }
                CfgSwitch { key: "screenCorners.enabled"; def: true }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Hot corner: giữ chuột trước khi kích hoạt")
                CfgSlider { from: 0; to: 1000; stepSize: 25; suffix: " ms"; key: "hotCornersDelay"; def: 150 }
            }
            Repeater {
                model: [{ k: "topLeft", t: I18n.tr("Góc trên trái"), i: "north_west" }, { k: "topRight", t: I18n.tr("Góc trên phải"), i: "north_east" },
                        { k: "bottomLeft", t: I18n.tr("Góc dưới trái"), i: "south_west" }, { k: "bottomRight", t: I18n.tr("Góc dưới phải"), i: "south_east" },
                        { k: "top", t: I18n.tr("Giữa cạnh trên"), i: "north" }, { k: "bottom", t: I18n.tr("Giữa cạnh dưới"), i: "south" },
                        { k: "left", t: I18n.tr("Giữa cạnh trái"), i: "west" }, { k: "right", t: I18n.tr("Giữa cạnh phải"), i: "east" }]
                SettingRow {
                    id: hcRow
                    required property var modelData
                    readonly property var acts: ["", "overview", "launcher", "dashboard", "syspanel", "ai", "wallpaper", "session", "scratch"]
                    readonly property var labels: [I18n.tr("Không"), I18n.tr("Tổng quan niri"), "Launcher", "Dashboard", I18n.tr("Bảng hệ thống"), "AI", I18n.tr("Hình nền"), I18n.tr("Menu nguồn"), I18n.tr("Terminal thả xuống")]
                    // an edge midpoint is off while the bar or the dock sits on that edge
                    readonly property bool blocked: ["top", "bottom", "left", "right"].includes(modelData.k)
                        && ((Theme.barOn && Theme.barEdge === modelData.k) || (Config.get("dock.enabled", true) && Theme.dockEdge === modelData.k))
                    enabled: !blocked
                    opacity: blocked ? 0.5 : 1
                    icon: modelData.i; title: I18n.tr("Góc nóng: ") + modelData.t
                    description: blocked ? I18n.tr("Không dùng được: bar hoặc dock đang ở cạnh này") : I18n.tr("Đưa chuột vào góc để kích hoạt")
                    ChipPicker {
                        readonly property var icons: ["block", "grid_view", "search", "dashboard", "tune", "smart_toy", "wallpaper", "power_settings_new", "terminal"]
                        options: hcRow.acts.map((a, i) => ({ value: a, label: hcRow.labels[i], icon: icons[i] }))
                        value: Config.get("hotCorners." + hcRow.modelData.k, "")
                        onPicked: v => Config.set("hotCorners." + hcRow.modelData.k, v)
                    }
                }
            }
        }
    }
}
