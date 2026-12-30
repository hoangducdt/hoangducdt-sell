import QtQuick
import qs.theme
import qs.components

StyledRect {
    id: root

    property alias text: edit.text
    property bool bad: false
    property string hint: ""
    signal escaped()

    implicitHeight: Math.max(72, Math.min(140, edit.implicitHeight + Theme.padding.normal * 2))
    radius: Theme.rounding.small
    color: Theme.colors.m3surfaceContainerHighest
    border.width: bad || edit.activeFocus ? 2 : 1
    border.color: bad ? Theme.colors.m3error : edit.activeFocus ? Theme.colors.m3primary : Theme.colors.m3outline

    Flickable {
        id: view
        anchors { fill: parent; margins: Theme.padding.normal }
        contentHeight: edit.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        TextEdit {
            id: edit
            width: view.width
            height: Math.max(implicitHeight, view.height)
            wrapMode: TextEdit.WrapAnywhere
            textFormat: TextEdit.PlainText
            color: Theme.colors.m3onSurface
            selectionColor: Theme.colors.m3primary
            selectedTextColor: Theme.colors.m3onPrimary
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            selectByMouse: true
            KeyNavigation.priority: KeyNavigation.BeforeItem
            Keys.onEscapePressed: root.escaped()
            onCursorRectangleChanged: {
                const c = cursorRectangle;
                if (c.y < view.contentY) view.contentY = c.y;
                else if (c.y + c.height > view.contentY + view.height) view.contentY = c.y + c.height - view.height;
            }
        }
    }
    StyledText { anchors { fill: parent; margins: Theme.padding.normal } visible: edit.text === ""; text: root.hint; color: Theme.colors.m3outline; wrapMode: Text.Wrap; elide: Text.ElideRight }
}
