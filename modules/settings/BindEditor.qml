import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/bindedit.js" as Be

// 6.53: the key editor under a shortcut row — capture or type a combo, checked (well formed, no
// clash, `niri validate` on a temp file) before saved(key). Shell rows add Default / Off.
RowLayout {
    id: ed
    property string current: ""          // the key now (filled in when opened)
    property var conflictOf: k => null    // key → { who, key, action, label } | null
    property bool shellRow: false         // Default / Off buttons
    signal saved(string key)
    signal reset()
    signal turnedOff()

    property string draft: ""
    property bool refused: false          // niri validate said no
    onDraftChanged: refused = false
    readonly property var clash: draft && Be.valid(draft) && draft !== current ? conflictOf(draft) : null

    Layout.fillWidth: true
    Layout.leftMargin: Theme.padding.large
    spacing: Theme.spacing.small
    // focus once shown and the click that opened it is over
    onVisibleChanged: if (visible) { draft = current; refused = false; focusLater.restart(); }
    Timer { id: focusLater; interval: 100; onTriggered: { capture.field.forceActiveFocus(); capture.field.selectAll(); } }

    InputPill {
        id: capture
        Layout.preferredWidth: 220; implicitHeight: 36; fontSize: Theme.fontSize.normal
        placeholder: I18n.tr("Bấm tổ hợp phím hoặc gõ, vd Mod+Shift+D")
        emacs: false                     // (records key combos: Ctrl+letters are binds here)
        text: ed.draft
        error: ed.draft !== "" && (!Be.valid(ed.draft) || !!ed.clash || ed.refused)
        onTextChanged: ed.draft = text
        // a combo niri does not take for itself reaches here: written as niri names it
        field.Keys.onPressed: e => {
            const k = Be.fromEvent(e.key, e.modifiers);
            if (k && e.modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier) || /^F\d+$/.test(k)) { ed.draft = k; text = k; e.accepted = true; }
        }
        onAccepted: save.clicked()
    }
    Chip {
        id: save
        text: I18n.tr("Lưu"); icon: "check"
        enabled: Be.valid(ed.draft) && !ed.clash && !checker.running
        onClicked: {
            if (!enabled) return;
            if (ed.draft === ed.current) { ed.saved(ed.draft); return; }
            checker.key = ed.draft;
            checker.command = Be.checkArgv(ed.draft);
            checker.running = true;
        }
    }
    Chip { visible: ed.shellRow; text: I18n.tr("Mặc định"); icon: "restart_alt"; onClicked: ed.reset() }
    Chip { visible: ed.shellRow; text: I18n.tr("Tắt"); icon: "block"; onClicked: ed.turnedOff() }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: ed.draft && (!Be.valid(ed.draft) || ed.refused) ? I18n.tr("Phím không hợp lệ")
            : ed.clash ? (ed.clash.who === "user" ? I18n.tr("Trùng phím tắt của bạn: ") : I18n.tr("Trùng phím tắt của shell: "))
                + ed.clash.key + (ed.clash.label ? " — " + ed.clash.label : "") : ""
    }
    Process {
        id: checker
        property string key: ""
        onExited: code => { if (code === 0 && key === ed.draft) ed.saved(key); else ed.refused = true; }
    }
}
