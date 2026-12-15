import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import "../../lib/mimeapps.js" as M
import "../../lib/proc.js" as Proc

// 6.23: one "default app" row: the apps that can open `mimes` (category `cat` or a .desktop file
// declaring mimes[0]) as chips; picking one runs xdg-mime default for every MIME type of the row.
SettingRow {
    id: row

    property var mimes: []
    property string cat: ""
    property var apps: []
    property string current: ""
    property var handlers: []
    readonly property var list: M.candidates(apps, cat, handlers)

    description: I18n.tr("Hiện tại: ") + (current || "—")
        + (list.length === 0 ? " · " + I18n.tr("Chưa có ứng dụng nào mở được loại này") : "")

    function pick(entry: var): void {
        const argv = M.setArgv(entry.id, row.mimes);
        if (!argv) return;
        Quickshell.execDetached(argv);
        row.current = entry.id + ".desktop";
    }

    Process {
        running: row.mimes.length > 0
        command: Proc.run(["xdg-mime", "query", "default", row.mimes[0] ?? ""])
        stdout: StdioCollector { onStreamFinished: row.current = text.trim() }
    }
    Process {
        running: row.mimes.length > 0
        command: ["sh", "-c", M.HANDLERS_SH, "sh", row.mimes[0] ?? ""]
        stdout: StdioCollector { onStreamFinished: row.handlers = M.parseHandlers(text) }
    }

    ChipPicker {
        options: row.list.map((a, i) => ({ value: i, label: a.name, image: Icons.path(a.icon ?? "", true) }))
        value: row.list.findIndex(a => a.id + ".desktop" === row.current)
        onPicked: i => row.pick(row.list[i])
    }
}
