import QtQuick
import qs.theme
import "../../../lib/textbuf.js" as T

Item {
    id: row

    required property int index
    required property var pane
    readonly property int line: pane.first + index
    readonly property bool real: line < pane.count
    readonly property string content: real ? pane.doc.live.buf.lines[line] ?? "" : ""
    readonly property var runs: T.runs(content, pane.leftCell, pane.leftCell + pane.cells + 1)
    readonly property var picked: real ? T.spans(pane.doc.live.buf, pane.carets, line) : []
    readonly property bool marked: pane.doc.live.buf.marks.indexOf(line) >= 0
    readonly property bool current: real && pane.main.h.l === line

    y: (index - pane.shift) * pane.lineHeight
    width: pane.width
    height: pane.lineHeight
    visible: real

    Rectangle {
        visible: row.current && row.pane.active
        x: row.pane.gutter
        width: parent.width - x
        height: parent.height
        color: Theme.colors.m3surfaceContainer
    }
    Item {
        x: row.pane.gutter
        width: parent.width - x
        height: parent.height
        clip: true
        Repeater {
            model: row.picked.length
            Rectangle {
                required property int index
                readonly property var span: row.picked[index] ?? { x: 0, w: 0 }
                x: (span.x - row.pane.leftCell) * row.pane.cell + row.pane.pad
                width: span.w * row.pane.cell
                height: row.height
                color: Theme.colors.m3primary
                opacity: 0.32
            }
        }
        Repeater {
            model: row.runs.length
            Text {
                required property int index
                readonly property var run: row.runs[index] ?? { x: 0, t: "" }
                x: Math.round((run.x - row.pane.leftCell) * row.pane.cell + row.pane.pad)
                height: row.height
                verticalAlignment: Text.AlignVCenter
                textFormat: Text.PlainText
                renderType: Text.NativeRendering
                font: row.pane.font
                color: Theme.colors.m3onSurface
                text: run.t
            }
        }
    }
    MouseArea {
        width: row.pane.gutter
        height: parent.height
        onClicked: row.pane.mark(row.line)
        Rectangle {
            visible: row.marked
            anchors { left: parent.left; leftMargin: 4; verticalCenter: parent.verticalCenter }
            width: 8; height: 8; radius: 4
            color: Theme.colors.m3primary
        }
        Text {
            anchors { right: parent.right; rightMargin: 8; verticalCenter: parent.verticalCenter }
            text: row.line + 1
            textFormat: Text.PlainText
            renderType: Text.NativeRendering
            font: row.pane.font
            color: row.current ? Theme.colors.m3onSurface : Theme.colors.m3outline
        }
    }
}
