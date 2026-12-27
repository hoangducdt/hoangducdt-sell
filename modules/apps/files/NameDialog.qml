import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileops.js" as O

Item {
    id: root

    property string title: ""
    property string own: ""
    property var names: []
    property bool open: false
    readonly property string typed: O.cleanName(input.text)
    readonly property string problem: O.nameProblem(typed, names, own)
    readonly property var problemText: ({ empty: I18n.tr("Tên không được để trống"), slash: I18n.tr("Tên không được chứa / hay ký tự rỗng"), dot: I18n.tr("Tên này không dùng được"), long: I18n.tr("Tên quá dài"), exists: I18n.tr("Đã có mục cùng tên") })
    signal accepted(string name)
    signal closed()

    function ask(heading: string, start: string, ownName: string, taken: var, stem: bool): void {
        title = heading;
        own = ownName;
        names = taken;
        input.text = start;
        const dot = start.lastIndexOf(".");
        input.select(0, dot > 0 && stem ? dot : start.length);
        open = true;
        input.forceActiveFocus();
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
            StyledRect {
                width: parent.width
                height: 40
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainerHighest
                border.width: root.problem !== "" ? 2 : 1
                border.color: root.problem !== "" ? Theme.colors.m3error : Theme.colors.m3outline
                TextInput {
                    id: input
                    anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.colors.m3onSurface
                    selectionColor: Theme.colors.m3primary
                    selectedTextColor: Theme.colors.m3onPrimary
                    font.family: Theme.fontFamily
                    font.pixelSize: Theme.fontSize.normal
                    clip: true
                    selectByMouse: true
                    onAccepted: root.commit()
                    Keys.onEscapePressed: root.close()
                }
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
