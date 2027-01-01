import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileops.js" as O

Item {
    id: root
    FocusFence {}
    Keys.onEscapePressed: close()

    property string title: ""
    property string own: ""
    property var names: []
    property bool open: false
    readonly property string typed: O.cleanName(field.text)
    readonly property string problem: O.nameProblem(typed, names, own)
    readonly property var problemText: ({ empty: I18n.tr("Tên không được để trống"), slash: I18n.tr("Tên không được chứa / hay ký tự rỗng"), dot: I18n.tr("Tên này không dùng được"), long: I18n.tr("Tên quá dài"), exists: I18n.tr("Đã có mục cùng tên") })
    signal accepted(string name)
    signal closed()

    function ask(heading: string, start: string, ownName: string, taken: var, stem: bool): void {
        title = heading;
        own = ownName;
        names = taken;
        field.text = start;
        const dot = start.lastIndexOf(".");
        field.input.select(0, dot > 0 && stem ? dot : start.length);
        open = true;
        field.input.forceActiveFocus();
    }
    function close(): void { open = false; closed(); }
    function commit(): void {
        if (problem !== "") return;
        close();
        if (typed !== own) accepted(typed);
    }

    visible: open
    anchors.fill: parent
    z: 50

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; onClicked: root.close() }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(420, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: root.title; size: "larger"; font.weight: Font.Medium }
            DialogField {
                id: field
                width: parent.width
                bad: root.problem !== ""
                onAccepted: root.commit()
                onEscaped: root.close()
            }
            StyledText {
                width: parent.width
                visible: text !== ""
                text: root.problem !== "" ? root.problemText[root.problem] || "" : ""
                size: "small"
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
                marquee: false
            }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Huỷ"); onClicked: root.close() }
                Chip { text: I18n.tr("Đồng ý"); selected: true; onClicked: root.commit() }
            }
        }
    }
}
