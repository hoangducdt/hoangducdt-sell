import QtQuick
import Quickshell
import qs.theme
import qs.services

// 6.118.2: the notes in a window of their own (docs/6.118.2-notes-popout.md) — an ordinary niri
// window (moved, resized, floating or tiled like any other) holding the same editor as Quick
// Actions: tabs, to-dos, quick add. Closing it (niri's close, Esc) ends Notes.popped.
FloatingWindow {
    id: win
    title: I18n.tr("Ghi chú")
    implicitWidth: 480
    implicitHeight: 600
    minimumSize: Qt.size(320, 280)
    color: Theme.colors.m3surfaceContainer
    onVisibleChanged: if (!visible) Notes.popped = false

    NotesAction {
        anchors.fill: parent
        anchors.margins: Theme.padding.large
        inWindow: true
        focus: true
        Keys.onPressed: e => { if (e.key === Qt.Key_Escape) { Notes.popped = false; e.accepted = true; } }
    }
}
