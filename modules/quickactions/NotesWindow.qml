import QtQuick
import qs.components
import Quickshell
import qs.theme
import qs.services

FloatingWindow {
    ScaleRepaint {}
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
