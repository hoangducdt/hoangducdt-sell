import QtQuick
import Quickshell
import qs.theme
import qs.services
import "../../../lib/editcmds.js" as C

FloatingWindow {
    id: win

    required property var doc
    required property var options
    required property string name
    property string note: ""
    signal running(string id)
    signal gone()

    title: (doc && doc.changed ? "● " : "") + name + " — " + I18n.tr("Trình soạn thảo")
    implicitWidth: 820
    implicitHeight: 620
    minimumSize: Qt.size(320, 200)
    color: Theme.colors.m3surface
    onClosed: gone()

    EditView {
        id: pane
        anchors { left: parent.left; right: parent.right; top: parent.top; bottom: foot.top }
        doc: win.doc
        side: 2
        focus: true
        options: win.options
        onKey: id => { if (id === "close" || id === "quit") win.gone(); else win.running(id); }
        onSaid: text => { win.note = text; quiet.restart(); }
        onMenu: (x, y) => popup.show(C.textMenu(), x, y)
        Component.onCompleted: forceActiveFocus()
    }
    Rectangle {
        id: foot
        anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
        height: 24
        color: Theme.colors.m3surfaceContainer
        Text { anchors { left: parent.left; leftMargin: 12; verticalCenter: parent.verticalCenter } textFormat: Text.PlainText; font { family: Theme.fontFamily; pixelSize: Theme.fontSize.small } color: Theme.colors.m3onSurfaceVariant; text: win.note || I18n.tr("Dòng") + " " + (pane.main.h.l + 1) + ", " + I18n.tr("cột") + " " + (pane.main.h.c + 1) }
    }
    Timer { id: quiet; interval: 4000; onTriggered: win.note = "" }
    EditMenu {
        id: popup
        onPicked: id => { if (C.inView(id)) pane.act(id, null); else win.running(id); pane.forceActiveFocus(); }
        onClosed: pane.forceActiveFocus()
    }
}
