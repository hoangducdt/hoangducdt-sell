import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/binds.js" as Binds
import "../../../lib/kdl.js" as Kdl
import "../../../lib/bindedit.js" as Be
import qs.config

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
    Component.onCompleted: { NiriConf.checkIncludes(); NiriBinds.ensure(); }

    Chip {
        text: I18n.tr("Mở bảng phím tắt (Mod+/)")
        icon: "keyboard"
        onClicked: { ShellState.settingsOpen = false; ShellState.toggle("cheatsheet", ""); }
    }
    // 6.130: entries of your own in the cheatsheet (lib/binds.js customItems)
    SettingRow {
        icon: "note_add"; title: I18n.tr("Mục tự thêm vào bảng phím tắt")
        description: I18n.tr("Mỗi mục: Nhóm | Phím | Việc (bỏ nhóm: vào nhóm Của tôi), vd. Vim | :wq | Lưu và thoát")
    }
    ListEditor {
        Layout.fillWidth: true
        values: Config.get("cheatsheet.custom", [])
        placeholder: I18n.tr("+ Nhóm | Phím | Việc")
        onEdited: list => Config.set("cheatsheet.custom", list)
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
    // 6.53: change / turn off a shell shortcut (shortcuts.keys → sell-binds.kdl; the user's files untouched)
    readonly property var keys: Config.get("shortcuts.keys", ({}))
    function keyOf(b: var): string { return Object.prototype.hasOwnProperty.call(keys, b.key) ? keys[b.key] : b.key; }
    function setKey(orig: string, k: var): void {
        const m = Object.assign({}, keys);
        if (k === null) delete m[orig]; else m[orig] = k;
        Config.set("shortcuts.keys", m);
    }
    property string editing: ""      // the row being edited: "" · a shell bind's key in sell.kdl · "u:<user key>"
    function labelled(c: var): var { return c ? Object.assign({ label: page.desc(c) || c.action }, c) : null; }
    Repeater {
        model: page.shell
        ColumnLayout {
            id: sRow
            required property var modelData
            readonly property string cur: page.keyOf(modelData)
            readonly property bool off: cur === ""
            Layout.fillWidth: true
            spacing: 4
            BindRow {
                keys: sRow.off ? sRow.modelData.key : sRow.cur
                text: page.desc(sRow.modelData)
                note: sRow.off ? I18n.tr("Đã tắt")
                    : page.skipped[sRow.cur] ? I18n.tr("Không dùng: phím này bạn đã gán cho ") + (page.desc(page.userBinds.find(b => Binds.normKey(b.key) === Binds.normKey(sRow.cur))) || page.skipped[sRow.cur].userAction)
                    : sRow.cur !== sRow.modelData.key ? I18n.tr("Mặc định: ") + sRow.modelData.key : ""
                opacity: sRow.off || page.skipped[sRow.cur] ? 0.6 : 1
                IconButton {
                    icon: "edit"
                    tooltip: I18n.tr("Đổi phím")
                    onClicked: page.editing = page.editing === sRow.modelData.key ? "" : sRow.modelData.key
                }
            }
            BindEditor {
                visible: page.editing === sRow.modelData.key
                current: sRow.cur || sRow.modelData.key
                shellRow: true
                conflictOf: k => page.labelled(Be.conflict(k, sRow.modelData.key, page.shell, page.userBinds, page.keys, Binds.normKey))
                onSaved: k => { page.setKey(sRow.modelData.key, k === sRow.modelData.key ? null : k); page.editing = ""; }
                onReset: { page.setKey(sRow.modelData.key, null); page.editing = ""; }
                onTurnedOff: { page.setKey(sRow.modelData.key, ""); page.editing = ""; }
            }
        }
    }

    SectionTitle { text: "Phím tắt của niri" }
    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: I18n.tr("Từ cấu hình niri của bạn. Bút chì: đổi phím ngay trong tệp chứa nó (niri kiểm tra trước, có sao lưu). Phím bạn tự thêm mà không có mô tả thì để trống.")
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    // 6.53.1: a user bind given a new key in the file that holds it (NiriBinds → niri-cfg-write.sh)
    function userBindOf(b: var): var { return NiriBinds.binds.find(x => x.key === b.key && x.raw === b.raw) ?? null; }
    Repeater {
        model: page.own
        ColumnLayout {
            id: uRow
            required property var modelData
            readonly property var where: page.userBindOf(modelData)
            readonly property string rowId: "u:" + modelData.key
            Layout.fillWidth: true
            spacing: 4
            BindRow {
                keys: uRow.modelData.key
                text: page.desc(uRow.modelData)
                IconButton {
                    icon: "edit"
                    visible: !!uRow.where
                    tooltip: I18n.tr("Đổi phím")
                    onClicked: page.editing = page.editing === uRow.rowId ? "" : uRow.rowId
                }
            }
            BindEditor {
                visible: page.editing === uRow.rowId
                current: uRow.modelData.key
                // the user's other keys, and the keys the shell holds now (it would give its own up)
                conflictOf: k => page.labelled(Be.conflict(k, "", [], page.userBinds.filter(b => b.key !== uRow.modelData.key), {}, Binds.normKey)
                                  ?? Be.conflict(k, "", page.shell, [], page.keys, Binds.normKey))
                onSaved: k => { if (k !== uRow.modelData.key) NiriBinds.rekey(uRow.where, k); page.editing = ""; }
            }
        }
    }
    StyledText {
        Layout.fillWidth: true; visible: NiriBinds.message !== ""; wrapMode: Text.Wrap; size: "small"
        text: NiriBinds.message
        color: NiriBinds.messageOk ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
    }
}
