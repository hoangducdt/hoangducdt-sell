import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editcmds.js" as C

FocusScope {
    id: root

    property bool open: false
    property string command: ""
    property string combo: ""
    readonly property string owner: { const o = combo ? C.COMMANDS.find(c => c.keys.indexOf(combo) >= 0) : null; return o && o.id !== command ? I18n.tr(o.name) : ""; }
    signal answered(string id, var key)

    function ask(id: string): void { command = id; combo = C.COMMANDS.find(c => c.id === id).keys[0] ?? ""; open = true; forceActiveFocus(); }
    function finish(key: var): void { const id = command; open = false; answered(id, key); }

    visible: open
    anchors.fill: parent
    z: 50
    Keys.onPressed: e => {
        e.accepted = true;
        if (e.key === Qt.Key_Escape) { finish(null); return; }
        if (e.key === Qt.Key_Return && !e.modifiers) { finish(combo); return; }
        if (e.key === Qt.Key_Backspace && !e.modifiers) { combo = ""; return; }
        const shift = !!(e.modifiers & Qt.ShiftModifier), name = C.nameOfKey(e.key, shift);
        const k = name ? C.combo(name, !!(e.modifiers & Qt.ControlModifier), shift, !!(e.modifiers & Qt.AltModifier)) : "";
        if (C.goodKey(k)) combo = k;
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; onClicked: root.finish(null) }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(460, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { width: parent.width; wrapMode: Text.Wrap; marquee: false; text: root.command ? I18n.tr("Bấm phím mới cho") + " “" + I18n.tr(C.COMMANDS.find(c => c.id === root.command).name) + "”" : "" }
            StyledText { text: root.combo ? C.keyName({ keys: [root.combo] }) : "—"; size: "larger"; font.weight: Font.Medium; color: Theme.colors.m3primary }
            StyledText { visible: root.owner !== ""; width: parent.width; wrapMode: Text.Wrap; marquee: false; text: I18n.tr("Phím này đang dùng cho") + " “" + root.owner + "”"; color: Theme.colors.m3error }
            StyledText { text: I18n.tr("Esc để thôi, Backspace để bỏ phím"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Huỷ"); onClicked: root.finish(null) }
                Chip { text: I18n.tr("Lưu"); selected: true; onClicked: root.finish(root.combo) }
            }
        }
    }
}
