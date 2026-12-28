import QtQuick
import qs.theme
import "../../../lib/textbuf.js" as T
import qs.services

Item {
    id: root

    required property var view
    readonly property int rows: Math.floor(height / 3)
    readonly property int count: view ? view.count : 1
    readonly property int first: view ? Math.max(0, Math.min(count - rows, Math.round((view.topLine / Math.max(1, view.last.l)) * Math.max(0, count - rows)))) : 0

    onFirstChanged: soon.restart()
    onViewChanged: soon.restart()
    onHeightChanged: soon.restart()
    Connections { target: root.view?.doc ?? null; function onRevChanged(): void { soon.restart(); } }
    Connections { target: root.view; function onDocChanged(): void { soon.restart(); } }
    Connections { target: Theme; function onLightChanged(): void { soon.restart(); } }
    Timer { id: soon; interval: 40; onTriggered: canvas.requestPaint() }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3surfaceContainerLow }
    Canvas {
        id: canvas
        anchors.fill: parent
        onPaint: {
            T.setTab(root.view ? root.view.tab : 4);
            const g = getContext("2d");
            g.clearRect(0, 0, width, height);
            const v = root.view;
            if (!v || !v.doc.ready || v.doc.hex) return;
            const lines = v.doc.buf.lines, colors = EditLang.js.COLORS[Theme.light ? "light" : "dark"], ink = Qt.alpha(Theme.colors.m3onSurface, 0.45);
            for (let i = 0; i < root.rows && root.first + i < lines.length; i++) {
                const line = lines[root.first + i].slice(0, 160), lead = T.indentOf(line);
                if (lead < 0) continue;
                g.fillStyle = ink;
                g.fillRect(4 + lead * 0.8, i * 3, Math.min(width, (T.seen(line, line.length) - lead) * 0.8), 2);
                for (const t of v.tokensOf(root.first + i)) {
                    if (t.s >= line.length || !colors[t.k]) continue;
                    g.fillStyle = colors[t.k];
                    g.fillRect(4 + T.seen(line, t.s) * 0.8, i * 3, (Math.min(t.e, line.length) - t.s) * 0.8, 2);
                }
            }
        }
    }
    Rectangle {
        visible: !!root.view
        y: root.view ? (root.view.topLine - root.first) * 3 : 0
        width: parent.width
        height: root.view ? Math.max(8, root.view.rows * 3) : 0
        color: Qt.alpha(Theme.colors.m3primary, 0.16)
    }
    MouseArea {
        anchors.fill: parent
        preventStealing: true
        function go(y: real): void { root.view.goLine(root.first + y / 3 - root.view.rows / 2); root.view.remember(); root.view.scrolled(); }
        onPressed: m => go(m.y)
        onPositionChanged: m => go(m.y)
    }
}
