import QtQuick
import qs.theme
import "../../../lib/textbuf.js" as T
import qs.services

Item {
    id: row

    required property int index
    required property var pane
    readonly property var spot: { T.setTab(pane.tab); return pane.layout[index] ?? null; }
    readonly property int line: spot ? spot.l : -1
    readonly property string content: spot ? pane.doc.live.buf.lines[line] ?? "" : ""
    readonly property real from: spot ? spot.x + pane.leftCell : 0
    readonly property real until: spot && spot.more ? T.seen(content, spot.e) : from + pane.cells + 1
    readonly property var colors: EditLang.js.COLORS[Theme.light ? "light" : "dark"]
    readonly property var tokens: spot ? pane.tokensOf(line) : []
    readonly property var runs: spot ? T.runs(content, from, until, { c: spot.c, x: spot.x }, pane.hidden) : []
    readonly property var picked: spot ? T.spans(pane.doc.live.buf, pane.carets, line).filter(s => s.x < until && s.x + s.w >= from) : []
    readonly property var found: spot && pane.query ? pane.hitsOf(content) : []
    readonly property var folded: spot && pane.doc.live ? T.foldOn(pane.doc.live.buf, line) : null
    readonly property bool marked: spot ? T.has(pane.doc.live.buf.marks, line) : false
    readonly property var tints: spot && pane.doc.live.buf.tints.length ? T.tintsOn(pane.doc.live.buf, line) : []
    readonly property int news: !spot ? 0 : T.has(pane.doc.live.buf.fresh, line) ? 1 : T.has(pane.doc.live.buf.stale, line) ? 2 : 0
    readonly property int guides: spot && pane.options.guides && spot.n === 0 ? Math.ceil(Math.max(0, T.indentOf(content)) / pane.tab) : 0
    readonly property string ending: !spot || spot.more ? pane.options.wrapMark && spot && spot.more ? "↩" : "" : pane.options.ends && line < pane.count - 1 ? pane.doc.live.buf.eol === "\n" ? content.endsWith("\r") ? "CR LF" : "LF" : pane.doc.live.buf.eol === "\r" ? "CR" : "CR LF" : ""
    readonly property bool current: !!spot && pane.main.h.l === line
    readonly property string kind: spot ? pane.kindOf(line) : ""
    readonly property var differs: kind === "changed" || kind === "conflict" ? pane.spansOf(line) : []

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
        color: row.kind === "only" ? Qt.alpha(row.colors.added, 0.2) : row.kind === "changed" ? Qt.alpha(row.colors.head, 0.2) : row.kind === "conflict" ? Qt.alpha(Theme.colors.m3error, 0.2) : Theme.colors.m3surfaceContainer
    }
    Item {
        x: row.pane.gutter
        width: parent.width - x
        height: parent.height
        clip: true
        Repeater {
            model: row.guides
            Rectangle { required property int index; visible: index > 0; x: row.cellX(index * row.pane.tab); width: 1; height: row.height; color: Theme.colors.m3outlineVariant; opacity: 0.6 }
        }
        Repeater {
            model: row.tints.length
            Rectangle {
                required property int index
                readonly property var span: row.tints[index] ?? { a: { c: 0 }, b: { c: 0 }, n: 0 }
                x: row.cellX(T.seen(row.content, span.a.c))
                width: (T.seen(row.content, span.b.c) - T.seen(row.content, span.a.c)) * row.pane.cell
                height: row.height
                radius: 3
                color: Qt.alpha(["transparent", "#e8b84a", "#6fbf73", "#5aa9e6", "#ef8354", "#b388eb", "#e57373"][span.n], 0.42)
            }
        }
        Repeater {
            model: row.differs.length
            Rectangle {
                required property int index
                readonly property var span: row.differs[index] ?? { a: 0, b: 0 }
                x: row.cellX(T.seen(row.content, span.a))
                width: (T.seen(row.content, span.b) - T.seen(row.content, span.a)) * row.pane.cell
                height: row.height
                radius: 2
                color: Qt.alpha(row.colors.head, 0.45)
            }
        }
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
                text: EditLang.js.html(run.t, run.c, run.c < 0 ? [] : row.tokens, row.colors)
            }
        }
        Rectangle {
            visible: row.ending !== ""
            x: row.cellX(row.spot && row.spot.more ? row.until : T.seen(row.content, T.end(row.content))) + 3
            anchors.verticalCenter: parent.verticalCenter
            width: tail.implicitWidth + 6; height: Math.round(row.height * 0.7)
            radius: 3
            color: Theme.colors.m3surfaceContainerHighest
            Text { id: tail; anchors.centerIn: parent; textFormat: Text.PlainText; text: row.ending; font { family: Theme.monoFamily; pixelSize: Math.max(6, Math.round(row.pane.font.pixelSize * 0.65)) } color: Theme.colors.m3outline }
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
            visible: row.news > 0
            anchors.right: parent.right
            width: 3; height: parent.height
            color: row.news === 1 ? row.colors.head : row.colors.added
        }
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
