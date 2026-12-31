import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/mimeapps.js" as M

ColumnLayout {
    id: page

    readonly property var apps: DesktopEntries.applications.values.filter(a => !a.noDisplay)
    readonly property var custom: M.customList(Config.get("defaultApps.custom", []))

    spacing: Theme.spacing.small

    SectionTitle { text: "Ứng dụng mặc định" }
    SettingRow {
        icon: "terminal"; title: "Terminal"; description: I18n.tr("Dùng cho mọi lệnh mở terminal của shell, kể cả launcher")
        TextBox { boxWidth: 200; text: Config.terminal(); onCommitted: t => Config.set("general.terminal", t.trim() || "kitty") }
    }
    SettingRow {
        icon: "edit"; title: I18n.tr("Trình chỉnh ảnh chụp")
        description: I18n.tr("Dựng sẵn: mũi tên, hộp, bút, chữ, làm mờ, cắt — không cần cài gì · Ngoài: satty / swappy nếu có")
        Segmented {
            options: [{ value: "builtin", label: I18n.tr("Dựng sẵn") }, { value: "external", label: "satty / swappy" }]
            value: String(Config.get("screenshot.editor", "builtin"))
            onPicked: v => Config.set("screenshot.editor", v)
        }
    }
    MagnifierSection {}
    SettingRow {
        icon: "vertical_align_top"; title: I18n.tr("Terminal thả xuống")
        description: I18n.tr("Bật/tắt bằng góc nóng. Đổi tuỳ chọn: đóng terminal (Ctrl+D) rồi mở lại")
        Segmented {
            options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") }]
            value: Config.get("scratchTerminal.edge", "top")
            onPicked: v => Config.set("scratchTerminal.edge", v)
        }
        Chip { text: I18n.tr("Mở thử"); icon: "terminal"; onClicked: ScratchTerm.toggle() }
    }
    SettingRow {
        icon: "height"; title: I18n.tr("Chiều cao terminal thả xuống")
        CfgSlider { from: 5; to: 60; stepSize: 1; suffix: I18n.tr(" dòng"); key: "scratchTerminal.lines"; def: 25 }
    }
    SettingRow {
        icon: "opacity"; title: I18n.tr("Độ đục terminal thả xuống")
        CfgSlider { from: 50; to: 100; stepSize: 5; suffix: "%"; key: "scratchTerminal.opacity"; def: 90 }
    }
    SettingRow {
        icon: "visibility_off"; title: I18n.tr("Ẩn khi bấm ra ngoài")
        description: I18n.tr("Terminal thả xuống tự ẩn khi mất focus")
        CfgSwitch { key: "scratchTerminal.hideOnFocusLoss"; def: false }
    }
    DefaultAppRow {
        icon: "public"; apps: page.apps; cat: M.kind("browser").cat; mimes: M.kind("browser").mimes
        title: I18n.tr("Trình duyệt")
    }
    DefaultAppRow {
        icon: "folder_open"; apps: page.apps; cat: M.kind("files").cat; mimes: M.kind("files").mimes
        title: I18n.tr("Quản lý tệp")
    }
    SettingRow {
        id: chooserRow
        readonly property var reasons: ({
            userconf: I18n.tr("Bạn đang có cấu hình portal riêng (xdg-desktop-portal/*portals.conf) — Sell không ghi đè"),
            etcconf: I18n.tr("Hệ thống có cấu hình portal trong /etc/xdg-desktop-portal — Sell không ghi đè"),
            nobinary: I18n.tr("Chưa dựng tiến trình nền của app Tệp (scripts/files-build.sh)"),
            noportal: I18n.tr("Chưa cài xdg-desktop-portal"),
            nodesktop: I18n.tr("Không rõ tên phiên (XDG_CURRENT_DESKTOP)"),
            stuck: I18n.tr("Tiến trình cổng cũ của Sell không chịu dừng — đăng xuất rồi vào lại"),
            path: I18n.tr("Đường dẫn có ký tự lạ, không ghi được vào tệp dịch vụ")
        })
        property string state: ""
        function run(verb: string): void { portalProc.command = [Quickshell.shellDir + "/scripts/file-portal.sh", verb]; portalProc.running = true; }
        icon: "file_open"; title: I18n.tr("Hộp chọn tệp")
        description: state.indexOf("blocked:") === 0 ? (reasons[state.slice(8)] || state)
            : I18n.tr("Hộp Mở / Lưu mà app GTK, Qt, Electron, Flatpak dùng qua portal · Đổi sẽ khởi động lại dịch vụ portal (đang chia sẻ màn hình thì bị ngắt)")
        Component.onCompleted: run("status")
        Process {
            id: portalProc
            stdout: StdioCollector { onStreamFinished: chooserRow.state = text.trim() }
        }
        Segmented {
            enabled: !portalProc.running && chooserRow.state !== "" && (chooserRow.state === "on" || chooserRow.state === "off")
            opacity: enabled ? 1 : 0.5
            options: [{ value: "off", label: I18n.tr("Hệ thống") }, { value: "on", label: "Sell" }]
            value: chooserRow.state === "on" ? "on" : "off"
            onPicked: v => { if (v !== value) chooserRow.run(v); }
        }
    }
    DefaultAppRow {
        icon: "mail"; apps: page.apps; cat: M.kind("mail").cat; mimes: M.kind("mail").mimes
        title: I18n.tr("Email")
    }
    DefaultAppRow {
        icon: "movie"; apps: page.apps; cat: M.kind("video").cat; mimes: M.kind("video").mimes
        title: "Video"
    }
    DefaultAppRow {
        icon: "image"; apps: page.apps; cat: M.kind("image").cat; mimes: M.kind("image").mimes
        title: I18n.tr("Ảnh")
    }
    DefaultAppRow {
        icon: "folder_zip"; apps: page.apps; cat: M.kind("archive").cat; mimes: M.kind("archive").mimes
        title: I18n.tr("Tệp nén")
    }
    DefaultAppRow {
        icon: "picture_as_pdf"; apps: page.apps; cat: M.kind("pdf").cat; mimes: M.kind("pdf").mimes
        title: I18n.tr("PDF")
    }
    DefaultAppRow {
        icon: "music_note"; apps: page.apps; cat: M.kind("music").cat; mimes: M.kind("music").mimes
        title: I18n.tr("Nhạc")
    }
    DefaultAppRow {
        icon: "edit_note"; apps: page.apps; cat: M.kind("text").cat; mimes: M.kind("text").mimes
        title: I18n.tr("Soạn văn bản")
    }

    SectionTitle { text: "Loại tệp khác" }
    SettingRow {
        icon: "add"; title: I18n.tr("Thêm loại MIME")
        description: I18n.tr("Ví dụ application/zip, text/x-python, x-scheme-handler/steam")
        TextBox {
            id: mimeBox
            boxWidth: 220
            placeholder: "type/subtype"
            onCommitted: t => {
                const next = M.addCustom(page.custom, t);
                if (next.length !== page.custom.length) { Config.set("defaultApps.custom", next); mimeBox.text = ""; }
            }
        }
    }
    Repeater {
        model: page.custom
        DefaultAppRow {
            id: cr
            required property string modelData
            icon: "description"; apps: page.apps; mimes: [modelData]
            title: modelData
            IconButton { icon: "delete"; padding: 4; onClicked: Config.set("defaultApps.custom", M.removeCustom(page.custom, cr.modelData)) }
        }
    }
}
