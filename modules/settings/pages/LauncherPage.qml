import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/launcher.js" as L
import "../../../lib/clipboard.js" as C

ColumnLayout {
    spacing: Theme.spacing.small

    SectionTitle { text: "Trình mở ứng dụng" }
    SettingRow {
        icon: "vertical_align_bottom"; title: I18n.tr("Vị trí"); description: I18n.tr("Trượt ra từ mép trên hoặc mép dưới màn hình")
        Segmented { options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") }]; value: Config.get("launcher.position", "bottom"); onPicked: v => Config.set("launcher.position", v) }
    }
    SettingRow {
        icon: "width"; title: I18n.tr("Độ rộng")
        CfgSlider { from: 480; to: 1100; stepSize: 10; suffix: " px"; key: "launcher.width"; def: 680 }
    }
    SettingRow {
        icon: "grid_view"; title: I18n.tr("Dạng hiển thị"); description: I18n.tr("Cũng đổi được bằng nút ở góc phải launcher")
        Segmented { options: [{ value: false, label: I18n.tr("Danh sách") }, { value: true, label: I18n.tr("Lưới icon") }]; value: Config.get("launcher.grid", false); onPicked: v => Config.set("launcher.grid", v) }
    }
    SettingRow {
        icon: "jump_to_element"; title: I18n.tr("Mở app đang chạy thì nhảy tới cửa sổ")
        description: I18n.tr("Mở lại thì qua cửa sổ kế tiếp của app; Ctrl+Enter luôn mở cửa sổ mới")
        CfgSwitch { key: "launcher.focusRunning"; def: true }
    }
    SettingRow {
        icon: "tab"; title: I18n.tr("Mở ở tab"); description: I18n.tr("Tab hiện khi ô tìm kiếm trống (Tab / Shift+Tab để chuyển)")
        Segmented {
            options: [{ value: "all", label: I18n.tr("Tất cả") }, { value: "recent", label: I18n.tr("Gần đây") }, { value: "pinned", label: I18n.tr("Đã ghim") }, { value: "categories", label: I18n.tr("Danh mục") }]
            value: Config.get("launcher.defaultView", "all"); onPicked: v => Config.set("launcher.defaultView", v)
        }
    }

    StyledText { text: I18n.tr("Tìm trên web (tiền tố ?)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
    Flow {
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: L.ENGINES
            Chip {
                required property var modelData
                text: modelData.label
                icon: "travel_explore"
                selected: Config.get("launcher.webEngine", "google") === modelData.id
                onClicked: Config.set("launcher.webEngine", modelData.id)
            }
        }
    }

    SectionTitle { text: "Ứng dụng đã ghim" }
    StyledText {
        visible: Apps.pinned.length === 0
        text: I18n.tr("Chưa có. Chuột phải vào một ứng dụng trong launcher (hoặc Shift+Enter) → Ghim vào launcher.")
        color: Theme.colors.m3onSurfaceVariant
        size: "small"
        wrapMode: Text.Wrap
        Layout.fillWidth: true
    }
    Repeater {
        model: Apps.pinnedApps()
        SettingRow {
            id: pr
            required property var modelData
            required property int index
            title: modelData.name
            description: modelData.id
            IconImage { implicitSize: 28; source: Icons.path(pr.modelData.icon ?? "", "application-x-executable") }
            IconButton { icon: "arrow_upward"; padding: 4; enabled: pr.index > 0
                // swap by id: Apps.pinned may hold ids of uninstalled apps that aren't listed here
                onClicked: {
                    const vis = Apps.pinnedApps(), l = Apps.pinned.slice();
                    const a = l.indexOf(pr.modelData.id), b = l.indexOf(vis[pr.index - 1]?.id);
                    if (a < 0 || b < 0) return;
                    [l[a], l[b]] = [l[b], l[a]];
                    Config.set("launcher.pinned", l);
                } }
            IconButton { icon: "close"; padding: 4; onClicked: Apps.togglePin(pr.modelData.id) }
        }
    }

    // 6.4 private mode: the watchers stop, nothing copied meanwhile is stored (services/Clipboard.qml)
    SectionTitle { text: "Lịch sử clipboard" }
    SettingRow {
        icon: "content_paste_off"; title: I18n.tr("Tạm dừng ghi lịch sử"); description: I18n.tr("Chế độ riêng tư: thứ chép lúc dừng không được lưu")
        CfgSwitch { key: "clipboard.paused"; def: false }
    }
    SettingRow {
        icon: "password"; title: I18n.tr("Không ghi khi app này đang focus")
        description: I18n.tr("App id niri, cách nhau dấu phẩy, * ? được; mặc định: trình quản lý mật khẩu") + (Clipboard.skipping ? " · " + I18n.tr("đang bỏ qua") : "")
        TextBox {
            boxWidth: 260
            text: Config.get("clipboard.excludeApps", []).join(", ")
            onCommitted: t => Config.set("clipboard.excludeApps", C.excludeList(t))
        }
    }
    // 6.40: tidy, export / import (services/Clipboard.qml, lib/cliptidy.js); pins are never wiped
    SettingRow {
        icon: "restart_alt"; title: I18n.tr("Xoá lịch sử mỗi lần đăng nhập"); description: I18n.tr("Mục đã ghim giữ nguyên; nạp lại shell không xoá")
        CfgSwitch { key: "clipboard.clearOnStart"; def: false }
    }
    SettingRow {
        icon: "auto_delete"; title: I18n.tr("Tự xoá lịch sử định kỳ")
        Segmented {
            options: [{ value: 0, label: I18n.tr("Không") }, { value: 1, label: I18n.tr("1 giờ") }, { value: 6, label: I18n.tr("6 giờ") }, { value: 24, label: I18n.tr("1 ngày") }, { value: 168, label: I18n.tr("1 tuần") }]
            value: Clipboard.clearEveryHours
            onPicked: v => Config.set("clipboard.clearEveryHours", v)
        }
    }
    SettingRow {
        icon: "import_export"; title: I18n.tr("Xuất / nhập lịch sử")
        description: I18n.tr("Chỉ các mục chữ (bỏ ảnh), tệp chỉ bạn đọc được — trong đó có thể có mật khẩu đã chép")
        Chip {
            text: I18n.tr("Xuất"); icon: "upload"
            enabled: Clipboard.available && !FilePicker.busy
            onClicked: FilePicker.pick({ folder: true, start: Paths.home }, p => Clipboard.exportTo(p))
        }
        Chip {
            text: I18n.tr("Nhập"); icon: "download"
            enabled: Clipboard.available && !FilePicker.busy
            onClicked: FilePicker.pick({ start: Paths.home, filters: [I18n.tr("Lịch sử clipboard") + " | clipboard-*.txt", I18n.tr("Mọi tệp") + " | *"] }, p => Clipboard.importFrom(p))
        }
    }

    SectionTitle { text: "Tiền tố" }
    Repeater {
        model: L.PROVIDERS
        SettingRow {
            required property var modelData
            icon: modelData.icon
            title: modelData.prefix + "   " + modelData.label
        }
    }
}
