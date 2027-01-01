import QtQuick
import qs.theme
import qs.services
import qs.components

Item {
    id: root
    FocusFence {}
    Keys.onEscapePressed: close()

    property var locked: null
    signal answered(string secret)
    signal closed()

    function close(): void { field.text = ""; closed(); }
    function commit(): void {
        if (field.text === "") return;
        const secret = field.text;
        field.text = "";
        answered(secret);
    }

    visible: locked !== null
    anchors.fill: parent
    z: 50
    onLockedChanged: if (locked) { field.text = ""; field.peek = false; field.input.forceActiveFocus(); }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(460, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: I18n.tr("Gói có mật khẩu"); size: "larger"; font.weight: Font.Medium }
            StyledText { width: parent.width; text: root.locked ? root.locked.name : ""; color: Theme.colors.m3onSurfaceVariant }
            DialogField {
                id: field
                width: parent.width
                hides: true
                bad: root.locked !== null && root.locked.wrong
                hint: I18n.tr("Mật khẩu")
                onAccepted: root.commit()
                onEscaped: root.close()
            }
            StyledText {
                visible: root.locked !== null && root.locked.wrong
                text: I18n.tr("Sai mật khẩu")
                size: "small"
                color: Theme.colors.m3error
            }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Bỏ qua"); onClicked: root.close() }
                Chip { text: I18n.tr("Giải nén"); selected: true; onClicked: root.commit() }
            }
        }
    }
}
