import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/binds.js" as Binds
import "../../../lib/kdl.js" as Kdl

// The shell's shortcuts (niri/sell.kdl → ~/.config/niri/sell-binds.kdl, written by NiriConf) and
// the user's own niri binds, each with what it does. Keys the user bound themselves are never
// taken by the shell; their own binds without a description show none.
ColumnLayout {
    id: page

    readonly property var shell: Binds.listBinds(NiriConf.sellKdl, Kdl.parse)
    readonly property var skipped: { const m = {}; for (const s of NiriConf.shellBinds.skipped) m[s.key] = s; return m; }
    // the user's binds, minus the dead ones the shell takes over
    readonly property var takenKeys: NiriConf.shellBinds.applied.map(Binds.normKey)
    readonly property var userBinds: Binds.listBinds(NiriConf.userKdl, Kdl.parse)
    readonly property var own: userBinds.filter(b => takenKeys.indexOf(Binds.normKey(b.key)) < 0)
    function desc(b: var): string {
        const d = Binds.describe(b);
        return d.own ? d.text : d.text ? I18n.tr(d.text).replace("%1", d.arg) : "";
    }
    spacing: Theme.spacing.small
    Component.onCompleted: NiriConf.checkIncludes()

    Chip {
        text: I18n.tr("Mở bảng phím tắt (Mod+/)")
        icon: "keyboard"
        onClicked: { ShellState.settingsOpen = false; ShellState.toggle("cheatsheet", ""); }
    }
    SectionTitle { text: "Phím tắt của shell" }
    IncludeHint { file: "sell-binds.kdl" }
    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: I18n.tr("Từ niri/sell.kdl, ghi vào ~/.config/niri/sell-binds.kdl. Phím bạn đã tự gán được giữ nguyên.")
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    Repeater {
        model: page.shell
        BindRow {
            required property var modelData
            keys: modelData.key
            text: page.desc(modelData)
            note: page.skipped[modelData.key] ? I18n.tr("Không dùng: phím này bạn đã gán cho ") + (page.desc(page.userBinds.find(b => Binds.normKey(b.key) === Binds.normKey(modelData.key))) || page.skipped[modelData.key].userAction) : ""
            opacity: page.skipped[modelData.key] ? 0.6 : 1
        }
    }

    SectionTitle { text: "Phím tắt của niri" }
    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: I18n.tr("Từ cấu hình niri của bạn (chỉ xem). Phím bạn tự thêm mà không có mô tả thì để trống.")
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    Repeater {
        model: page.own
        BindRow {
            required property var modelData
            keys: modelData.key
            text: page.desc(modelData)
        }
    }
}
