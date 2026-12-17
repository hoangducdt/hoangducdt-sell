import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// A small picture of one "style" choice (clock / visualiser widgets) instead of a text chip.
StyledRect {
    id: root

    property string type: ""        // widget type: clock | visualiser | sparkline (6.43: the bar's resource graphs)
    property string value: ""
    property string label: ""
    property bool selected: false
    signal clicked()

    readonly property var sample: [0.35, 0.6, 0.85, 0.55, 0.95, 0.7, 0.4, 0.65, 0.9, 0.5, 0.3, 0.55]
    implicitWidth: 96
    implicitHeight: 70
    radius: Theme.rounding.normal
    color: selected ? Qt.alpha(Theme.colors.m3primary, 0.14) : Qt.alpha(Theme.colors.m3onSurface, 0.05)
    border.width: selected ? 2 : 1
    border.color: selected ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.12)

    Item {
        id: pic
        x: 6; y: 6
        width: parent.width - 12
        height: 40

        // clock faces
        Loader {
            anchors.centerIn: parent
            active: root.type === "clock"
            sourceComponent: root.value === "digital" ? digitalC : root.value === "rolling" ? rollingC : root.value === "stacked" ? stackedC : textC
        }
        Component { id: textC; StyledText { text: "12:34"; font.pixelSize: root.value === "minimal" ? 20 : 24; font.weight: root.value === "minimal" ? Font.Light : Font.Bold; color: Theme.colors.m3primary } }
        Component { id: digitalC; SegmentClock { text: "12:34"; digitHeight: 20; color: Theme.colors.m3primary } }
        Component { id: rollingC; RollingText { text: "12:34"; pixelSize: 20; color: Theme.colors.m3primary } }
        Component {
            id: stackedC
            ColumnLayout {
                spacing: -4
                StyledText { text: "12"; font.pixelSize: 17; font.weight: Font.Black; color: Theme.colors.m3primary }
                StyledText { text: "34"; font.pixelSize: 17; font.weight: Font.Black; color: Theme.colors.m3tertiary }
            }
        }

        // visualiser styles: a still frame of each
        Canvas {
            anchors.fill: parent
            visible: root.type === "visualiser" || root.type === "sparkline"
            readonly property color c: Theme.colors.m3primary
            onCChanged: requestPaint()
            Component.onCompleted: requestPaint()
            onPaint: {
                const ctx = getContext("2d");
                ctx.reset();
                ctx.fillStyle = c;
                const v = root.sample, n = v.length, w = width / n, mid = height / 2;
                if (root.type === "sparkline") {
                    ctx.strokeStyle = c; ctx.lineWidth = 2;
                    if (root.value === "off") { ctx.font = "bold 18px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText("42%", width / 2 - 20, mid); return; }
                    if (root.value === "gauge") {
                        ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(width / 2, mid, mid - 3, 0, 2 * Math.PI); ctx.stroke();
                        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(width / 2, mid, mid - 3, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * 0.62); ctx.stroke();
                        return;
                    }
                    if (root.value === "line") {
                        ctx.beginPath();
                        for (let i = 0; i < n; i++) { const x = i * width / (n - 1), y = height - v[i] * height; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
                        ctx.stroke();
                        return;
                    }
                    for (let i = 0; i < n; i++) ctx.fillRect(i * w + 1, height - v[i] * height, w - 2, v[i] * height);
                    return;
                }
                if (root.value === "wave") {
                    ctx.beginPath();
                    ctx.moveTo(0, mid);
                    for (let i = 0; i < n; i++) ctx.lineTo((i + 0.5) * w, mid - v[i] * mid * 0.9);
                    ctx.lineTo(width, mid);
                    for (let i = n - 1; i >= 0; i--) ctx.lineTo((i + 0.5) * w, mid + v[i] * mid * 0.9);
                    ctx.closePath();
                    ctx.fill();
                    return;
                }
                for (let i = 0; i < n; i++) {
                    const h = v[i] * (root.value === "centered" ? height * 0.9 : height);
                    const y = root.value === "centered" ? mid - h / 2 : height - h;
                    ctx.fillRect(i * w + w * 0.2, y, w * 0.6, h);
                }
            }
        }
    }
    StyledText {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 5
        text: root.label
        size: "small"
        color: root.selected ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
    }
    StateLayer { onActivated: root.clicked() }
}
