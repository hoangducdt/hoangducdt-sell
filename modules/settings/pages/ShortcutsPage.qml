import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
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
    // 6.53: change / turn off a shell shortcut (shortcuts.keys → sell-binds.kdl; the user's files untouched)
    readonly property var keys: Config.get("shortcuts.keys", ({}))
    function keyOf(b: var): string { return Object.prototype.hasOwnProperty.call(keys, b.key) ? keys[b.key] : b.key; }
    function setKey(orig: string, k: var): void {
        const m = Object.assign({}, keys);
        if (k === null) delete m[orig]; else m[orig] = k;
        Config.set("shortcuts.keys", m);
    }
    property string editing: ""
    Repeater {
        model: page.shell
        ColumnLayout {
            id: sRow
            required property var modelData
            readonly property string cur: page.keyOf(modelData)
            readonly property bool off: cur === ""
            property string draft: ""
            onDraftChanged: refused = false
            property bool refused: false      // niri validate said no
            readonly property var clash: draft && Be.valid(draft) ? Be.conflict(draft, modelData.key, page.shell, page.userBinds, page.keys, Binds.normKey) : null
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
                    onClicked: {
                        page.editing = page.editing === sRow.modelData.key ? "" : sRow.modelData.key;
                        sRow.draft = sRow.cur; sRow.refused = false;
                    }
                }
            }
            RowLayout {
                visible: page.editing === sRow.modelData.key
                // focus once it is shown and the click that opened it is over
                onVisibleChanged: if (visible) focusLater.restart()
                Timer { id: focusLater; interval: 100; onTriggered: { capture.field.forceActiveFocus(); capture.field.selectAll(); } }
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.large
                spacing: Theme.spacing.small
                InputPill {
                    id: capture
                    Layout.preferredWidth: 220; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: I18n.tr("Bấm tổ hợp phím hoặc gõ, vd Mod+Shift+D")
                    text: sRow.draft
                    error: sRow.draft !== "" && (!Be.valid(sRow.draft) || !!sRow.clash || sRow.refused)
                    onTextChanged: sRow.draft = text
                    // a combo niri does not take for itself reaches here: written as niri names it
                    field.Keys.onPressed: e => {
                        const k = Be.fromEvent(e.key, e.modifiers);
                        if (k && e.modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier) || /^F\d+$/.test(k)) { sRow.draft = k; text = k; e.accepted = true; }
                    }
                    onAccepted: save.clicked()
                }
                Chip { id: save; text: I18n.tr("Lưu"); icon: "check"; enabled: Be.valid(sRow.draft) && !sRow.clash
                       onClicked: {
                           if (sRow.draft === sRow.modelData.key) { page.setKey(sRow.modelData.key, null); page.editing = ""; return; }
                           if (checker.running) return;
                           checker.key = sRow.draft;
                           checker.command = Be.checkArgv(sRow.draft);
                           checker.running = true;
                       } }
                Process {
                    id: checker
                    property string key: ""
                    onExited: code => {
                        if (code === 0 && key === sRow.draft) { page.setKey(sRow.modelData.key, key); page.editing = ""; }
                        else sRow.refused = true;
                    }
                }
                Chip { text: I18n.tr("Mặc định"); icon: "restart_alt"; onClicked: { page.setKey(sRow.modelData.key, null); page.editing = ""; } }
                Chip { text: I18n.tr("Tắt"); icon: "block"; onClicked: { page.setKey(sRow.modelData.key, ""); page.editing = ""; } }
                StyledText {
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                    text: sRow.draft && (!Be.valid(sRow.draft) || sRow.refused) ? I18n.tr("Phím không hợp lệ")
                        : sRow.clash ? (sRow.clash.who === "user" ? I18n.tr("Trùng phím tắt của bạn: ") : I18n.tr("Trùng phím tắt của shell: "))
                            + sRow.clash.key + " — " + (page.desc(sRow.clash) || sRow.clash.action) : ""
                }
            }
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
