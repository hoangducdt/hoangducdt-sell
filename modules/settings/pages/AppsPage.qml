import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    id: page

    readonly property var apps: DesktopEntries.applications.values.filter(a => !a.noDisplay)
    readonly property var kinds: [
        { key: "browser", label: I18n.tr("Trình duyệt"), icon: "public", cat: "WebBrowser", mimes: ["x-scheme-handler/http", "x-scheme-handler/https", "text/html"] },
        { key: "files", label: I18n.tr("Quản lý tệp"), icon: "folder_open", cat: "FileManager", mimes: ["inode/directory"] },
        { key: "mail", label: "Email", icon: "mail", cat: "Email", mimes: ["x-scheme-handler/mailto"] },
        { key: "video", label: "Video", icon: "movie", cat: "Video", mimes: ["video/mp4", "video/x-matroska", "video/webm"] },
        { key: "image", label: I18n.tr("Ảnh"), icon: "image", cat: "Viewer", mimes: ["image/png", "image/jpeg", "image/webp"] }
    ]
    property var current: ({})

    function candidates(cat: string): var { return apps.filter(a => (a.categories ?? []).includes(cat)); }
    function setDefault(kind: var, entry: var): void {
        Quickshell.execDetached(["xdg-mime", "default", entry.id + ".desktop", ...kind.mimes]);
        const c = Object.assign({}, current);
        c[kind.key] = entry.id + ".desktop";
        current = c;
    }

    spacing: Theme.spacing.small

    Component.onCompleted: {
        for (const k of kinds)
            query.createObject(page, { key: k.key, command: ["xdg-mime", "query", "default", k.mimes[0]] });
    }
    Component {
        id: query
        Process {
            id: q
            property string key
            running: true
            stdout: StdioCollector {
                onStreamFinished: {
                    const c = Object.assign({}, page.current);
                    c[q.key] = text.trim();
                    page.current = c;
                }
            }
            onExited: destroy()
        }
    }

    SectionTitle { text: "Ứng dụng mặc định" }
    SettingRow {
        icon: "terminal"; title: "Terminal"; description: I18n.tr("Dùng cho các lệnh mở terminal của shell")
        TextBox { boxWidth: 200; text: Config.get("general.terminal", "kitty"); onCommitted: t => Config.set("general.terminal", t.trim() || "kitty") }
    }
    Repeater {
        model: page.kinds
        SettingRow {
            id: row
            required property var modelData
            readonly property var list: page.candidates(modelData.cat)
            icon: modelData.icon
            title: modelData.label
            description: I18n.tr("Hiện tại: ") + (page.current[modelData.key] || "—")
            ChipPicker {
                options: row.list.map((a, i) => ({ value: i, label: a.name, image: Quickshell.iconPath(a.icon ?? "", true) }))
                value: row.list.findIndex(a => a.id + ".desktop" === page.current[row.modelData.key])
                onPicked: i => page.setDefault(row.modelData, row.list[i])
            }
        }
    }
}
