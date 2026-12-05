import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components

// Scratch notes, autosaved to ~/.local/state/hoangducdt/notes.md
ColumnLayout {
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
    StyledText { text: area.text.length + I18n.tr(" ký tự · tự lưu"); size: "small"; color: Theme.colors.m3outline }
}
