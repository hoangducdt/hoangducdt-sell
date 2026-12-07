import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/proc.js" as Proc

// Freehand sketch pad. Save writes a PNG to ~/Pictures/sell-sketch-<time>.png and copies it.
ColumnLayout {
    id: root

    property color pen: Theme.colors.m3primary
    property real width_: 4
    property var strokes: []   // [{ color, w, pts: [[x,y],...] }]
    property string picturesDir: Paths.home + "/Pictures"

    // Localised XDG pictures dir (e.g. ~/Ảnh); created on save.
    Process {
        running: true
        command: Proc.run(["xdg-user-dir", "PICTURES"])
        stdout: StdioCollector { onStreamFinished: if (text.trim()) root.picturesDir = text.trim() }
    }

    spacing: Theme.spacing.small

    RowLayout {
        spacing: Theme.spacing.small
        Repeater {
            model: [Theme.colors.m3primary, Theme.colors.m3tertiary, Theme.colors.m3error, Theme.colors.m3onSurface, "#4caf50", "#ffb300"]
            Rectangle {
                required property color modelData
                width: 26; height: 26; radius: 13
                color: modelData
                border.width: root.pen === modelData ? 3 : 0
                border.color: Theme.colors.m3onSurface
                MouseArea { anchors.fill: parent; onClicked: root.pen = parent.modelData }
            }
        }
        Item { Layout.fillWidth: true }
        IconButton { icon: "undo"; padding: 4; onClicked: { root.strokes = root.strokes.slice(0, -1); canvas.requestPaint(); } }
        IconButton { icon: "delete"; padding: 4; onClicked: { root.strokes = []; canvas.requestPaint(); } }
        IconButton {
            icon: "save"
            padding: 4
            onClicked: {
                const file = root.picturesDir + "/sell-sketch-" + Qt.formatDateTime(new Date(), "yyyyMMdd-hhmmss") + ".png";
                mkdir.file = file;
                mkdir.command = ["mkdir", "-p", root.picturesDir];
                mkdir.running = true;
            }
        }
    }

    Process {
        id: mkdir
        property string file: ""
        onExited: canvas.grabToImage(r => {
            if (r.saveToFile(file)) {
                Quickshell.execDetached(["sh", "-c", 'wl-copy --type image/png < "$1"', "sh", file]);
                Quickshell.execDetached(["notify-send", "-a", "sell", I18n.tr("Đã lưu bản vẽ"), file]);
            } else {
                Quickshell.execDetached(["notify-send", "-a", "sell", "-u", "critical", I18n.tr("Không lưu được bản vẽ"), file]);
            }
        })
    }

    StyledRect {
        Layout.fillWidth: true
        Layout.fillHeight: true
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        clip: true

        Canvas {
            id: canvas
            anchors.fill: parent
            onPaint: {
                const ctx = getContext("2d");
                ctx.reset();
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                for (const s of root.strokes) {
                    if (s.pts.length < 2) continue;
                    ctx.strokeStyle = s.color;
                    ctx.lineWidth = s.w;
                    ctx.beginPath();
                    ctx.moveTo(s.pts[0][0], s.pts[0][1]);
                    for (const p of s.pts) ctx.lineTo(p[0], p[1]);
                    ctx.stroke();
                }
            }
        }
        MouseArea {
            anchors.fill: parent
            cursorShape: Qt.CrossCursor
            onPressed: m => { root.strokes = root.strokes.concat([{ color: String(root.pen), w: root.width_, pts: [[m.x, m.y]] }]); }
            onPositionChanged: m => {
                if (!pressed) return;
                root.strokes[root.strokes.length - 1].pts.push([m.x, m.y]);
                canvas.requestPaint();
            }
        }
    }
}
