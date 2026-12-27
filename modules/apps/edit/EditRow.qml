import QtQuick
import qs.theme
import "../../../lib/textbuf.js" as T
import "../../../lib/editlang.js" as L

Item {
    id: row

    required property int index
    required property var pane
    readonly property var spot: pane.layout[index] ?? null
    readonly property int line: spot ? spot.l : -1
    readonly property string content: spot ? pane.doc.live.buf.lines[line] ?? "" : ""
    readonly property real from: spot ? spot.x + pane.leftCell : 0
    readonly property real until: spot && spot.more ? T.seen(content, spot.e) : from + pane.cells + 1
    readonly property var colors: L.COLORS[Theme.light ? "light" : "dark"]
    readonly property var tokens: spot ? pane.tokensOf(line) : []
    readonly property var runs: spot ? T.runs(content, from, until, { c: spot.c, x: spot.x }, pane.hidden) : []
    readonly property var picked: spot ? T.spans(pane.doc.live.buf, pane.carets, line).filter(s => s.x < until && s.x + s.w >= from) : []
    readonly property var found: spot && pane.query ? pane.hitsOf(content) : []
    readonly property var folded: spot && pane.doc.live ? T.foldOn(pane.doc.live.buf, line) : null
    readonly property bool marked: spot ? pane.doc.live.buf.marks.indexOf(line) >= 0 : false
    readonly property bool current: !!spot && pane.main.h.l === line
    readonly property string kind: spot ? pane.kindOf(line) : ""

    function cellX(x: real): real { return (x - from) * pane.cell + pane.pad; }

    y: (index - pane.shift) * pane.lineHeight
    width: pane.width
    height: pane.lineHeight
    visible: !!spot

    Rectangle {
        visible: row.current && row.pane.active || row.kind !== ""
        x: row.pane.gutter
        width: parent.width - x
        height: parent.height
        color: row.kind === "only" ? Qt.alpha(row.colors.added, 0.2) : row.kind === "changed" ? Qt.alpha(row.colors.head, 0.2) : Theme.colors.m3surfaceContainer
    }
    Item {
        x: row.pane.gutter
        width: parent.width - x
        height: parent.height
        clip: true
        Repeater {
            model: row.found.length
            Rectangle {
                required property int index
                readonly property var span: row.found[index] ?? { a: 0, b: 0 }
                x: row.cellX(T.seen(row.content, span.a))
                width: (T.seen(row.content, span.b) - T.seen(row.content, span.a)) * row.pane.cell
                height: row.height
                radius: 3
                color: Qt.alpha(row.colors.head, 0.35)
            }
        }
        Repeater {
            model: row.picked.length
            Rectangle {
                required property int index
                readonly property var span: row.picked[index] ?? { x: 0, w: 0 }
                x: row.cellX(Math.max(span.x, row.from))
                width: (Math.min(span.x + span.w, row.until + 1) - Math.max(span.x, row.from)) * row.pane.cell
                height: row.height
                color: Theme.colors.m3primary
                opacity: 0.32
            }
        }
        Repeater {
            model: row.runs.length
            Text {
                required property int index
                readonly property var run: row.runs[index] ?? { x: 0, c: 0, t: "" }
                x: Math.round(row.cellX(run.x))
                height: row.height
                verticalAlignment: Text.AlignVCenter
                textFormat: Text.StyledText
                renderType: Text.NativeRendering
                font: row.pane.font
                color: run.faint ? Theme.colors.m3outlineVariant : Theme.colors.m3onSurface
                text: L.html(run.t, run.c, run.c < 0 ? [] : row.tokens, row.colors)
            }
        }
        Rectangle {
            visible: !!row.folded && !row.spot.more
            x: row.cellX(T.seen(row.content, row.content.length)) + 8
            anchors.verticalCenter: parent.verticalCenter
            width: dots.implicitWidth + 12
            height: Math.round(row.height * 0.75)
            radius: 4
            color: Theme.colors.m3surfaceContainerHighest
            Text { id: dots; anchors.centerIn: parent; textFormat: Text.PlainText; text: "⋯ " + (row.folded ? row.folded.b - row.folded.a : 0); font: row.pane.font; color: Theme.colors.m3onSurfaceVariant }
            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: row.pane.fold(row.line) }
        }
    }
    Item {
        visible: !!row.spot && row.spot.n === 0
        width: row.pane.gutter
        height: parent.height
        MouseArea { anchors.fill: parent; onClicked: m => { if (m.x > width - 16 && arrow.visible) row.pane.fold(row.line); else row.pane.mark(row.line); } }
        Rectangle {
            visible: row.marked
            anchors { left: parent.left; leftMargin: 4; verticalCenter: parent.verticalCenter }
            width: 8; height: 8; radius: 4
            color: Theme.colors.m3primary
        }
        Text {
            anchors { right: parent.right; rightMargin: 18; verticalCenter: parent.verticalCenter }
            text: row.line + 1
            textFormat: Text.PlainText
            renderType: Text.NativeRendering
            font: row.pane.font
            color: row.current ? Theme.colors.m3onSurface : Theme.colors.m3outline
        }
        Text {
            id: arrow
            visible: !!row.folded || !!row.spot && T.canFold(row.pane.doc.live.buf, row.line)
            anchors { right: parent.right; rightMargin: 4; verticalCenter: parent.verticalCenter }
            text: row.folded ? "›" : "⌄"
            textFormat: Text.PlainText
            font: row.pane.font
            color: row.folded ? Theme.colors.m3primary : Theme.colors.m3outline
        }
    }
}
