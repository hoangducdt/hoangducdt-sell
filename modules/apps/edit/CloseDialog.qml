import QtQuick
import qs.theme
import qs.services
import qs.components

FocusScope {
    id: root
    FocusFence {}

    property string name: ""
    property bool open: false
    signal answered(string what)

    function ask(title: string): void { name = title; open = true; forceActiveFocus(); }
    function answer(what: string): void { open = false; answered(what); }

    visible: open
    anchors.fill: parent
    z: 50
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Tab || e.key === Qt.Key_Backtab) { e.accepted = false; return; }
        e.accepted = true;
        if (e.key === Qt.Key_Escape) answer("");
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) answer("save");
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; onClicked: root.answer("") }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(440, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: I18n.tr("Lưu thay đổi?"); size: "larger"; font.weight: Font.Medium }
            StyledText { width: parent.width; text: root.name; wrapMode: Text.Wrap; marquee: false; color: Theme.colors.m3onSurfaceVariant }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Huỷ"); onClicked: root.answer("") }
                Chip { text: I18n.tr("Không lưu"); onClicked: root.answer("drop") }
                Chip { text: I18n.tr("Lưu"); selected: true; onClicked: root.answer("save") }
            }
        }
    }
}
