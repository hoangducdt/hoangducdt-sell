import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/todos.js" as Todo

// Scratch notes, autosaved to ~/.local/state/hoangducdt/notes.md
ColumnLayout {
    id: notesRoot
    spacing: Theme.spacing.small

    // one source for every notes editor (services/Notes.qml): a change elsewhere shows here unless
    // this one is being typed in
    Component.onCompleted: area.text = Notes.text
    Connections { target: Notes; function onTextChanged() { if (area.text !== Notes.text && !area.activeFocus) area.text = Notes.text; } }

    StyledRect {
        Layout.fillWidth: true
        Layout.fillHeight: true
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        ScrollView {
            anchors.fill: parent
            anchors.margins: Theme.padding.normal
            TextArea {
                id: area
                wrapMode: TextEdit.Wrap
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                placeholderText: I18n.tr("Ghi chú nhanh… (tự lưu)")
                placeholderTextColor: Theme.colors.m3outline
                background: null
                onTextChanged: Notes.set(text)
            }
        }
    }
    // task lines (5.45): "- [ ] …" in the notes → a checkbox here; a click flips that line in the text
    readonly property var todos: Todo.parse(Notes.text)
    ColumnLayout {
        Layout.fillWidth: true
        visible: notesRoot.todos.length > 0
        spacing: 2
        StyledText {
            text: I18n.tr("Việc cần làm · %1/%2 xong").arg(notesRoot.todos.filter(t => t.done).length).arg(notesRoot.todos.length)
            size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant
        }
        Repeater {
            model: notesRoot.todos.slice(0, 8)
            RowLayout {
                id: todo
                required property var modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                IconButton {
                    icon: todo.modelData.done ? "check_box" : "check_box_outline_blank"
                    padding: 2
                    onClicked: { const t = Todo.toggle(area.text, todo.modelData.line); area.text = t; Notes.set(t); }
                }
                StyledText {
                    Layout.fillWidth: true
                    text: todo.modelData.text
                    elide: Text.ElideRight
                    font.strikeout: todo.modelData.done
                    color: todo.modelData.done ? Theme.colors.m3outline : Theme.colors.m3onSurface
                }
            }
        }
    }
    StyledText { text: area.text.length + I18n.tr(" ký tự · tự lưu"); size: "small"; color: Theme.colors.m3outline }
}
