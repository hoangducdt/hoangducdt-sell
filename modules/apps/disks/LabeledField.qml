import QtQuick
import qs.theme
import qs.components
import "../files"

Column {
    id: root

    property alias title: name.text
    property string value: ""
    property alias hides: field.hides
    property alias bad: field.bad
    property alias hint: field.hint
    signal edited(string text)
    signal sent()

    function take(): void { field.input.forceActiveFocus(); field.input.selectAll(); }

    onValueChanged: if (field.text !== value) field.text = value
    width: parent ? parent.width : 0
    spacing: 4
    StyledText { id: name; width: parent.width; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    DialogField { id: field; width: parent.width; onTextChanged: if (text !== root.value) root.edited(text); onAccepted: root.sent() }
}
