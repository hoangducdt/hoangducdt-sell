import QtQuick
import QtQuick.Layouts
import Quickshell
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
    DefaultAppRow {
        icon: "public"; apps: page.apps; cat: M.kind("browser").cat; mimes: M.kind("browser").mimes
        title: I18n.tr("Trình duyệt")
    }
    DefaultAppRow {
        icon: "folder_open"; apps: page.apps; cat: M.kind("files").cat; mimes: M.kind("files").mimes
        title: I18n.tr("Quản lý tệp")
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
