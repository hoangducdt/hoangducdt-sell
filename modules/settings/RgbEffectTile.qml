import QtQuick
import qs.theme
import qs.components
import "../../lib/rgb.js" as R

// 6.143.2: one RGB effect as a tile — a strip of 8 "LEDs" playing the effect (lib/rgb.js kind) with the
// colors, brightness and speed chosen, its name under it. The animation runs only while it is shown.
StyledRect {
    id: tile

    property string mode
    property var colors: []           // "RRGGBB"
    property int brightness: 100
    property int speed: 50
    property bool selected: false
    signal clicked

    readonly property string kind: R.kind(mode)
    readonly property var cols: colors.length ? colors.map(c => "#" + c) : [Theme.colors.m3primary]
    property real phase: 0

    implicitWidth: 132
    implicitHeight: 76
    radius: Theme.rounding.normal
    color: selected ? Theme.tint(Theme.colors.m3primaryContainer) : Theme.tint(Theme.colors.m3surfaceContainerHighest)
    border.width: selected ? 2 : 1
    border.color: selected ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.15)

    // one cycle: speed 0 → 4.2 s, 100 → 0.8 s; still (the first frame) with reduced motion
    readonly property int cycleMs: 4200 - speed * 34
    NumberAnimation on phase {
        from: 0; to: 1
        loops: Animation.Infinite
        duration: tile.cycleMs
        running: tile.visible && Theme.animScale > 0 && tile.kind !== "off" && tile.kind !== "static"
    }

    // the color of LED i (0–7) at the current phase
    function ledColor(i: int): color {
        const p = phase, n = cols.length;
        switch (kind) {
        case "off": return "#000000";
        case "breathing": return Qt.alpha(cols[Math.floor(p * n) % n], 0.15 + 0.85 * Math.sin(Math.PI * ((p * n) % 1)));
        case "flashing": return ((p * n * 2) % 2) < 1 ? cols[Math.floor(p * n) % n] : Qt.alpha(cols[0], 0.08);
        case "spectrum": return Qt.hsva(p, 1, 1, 1);
        case "rainbow": return Qt.hsva((p + i / 8) % 1, 1, 1, 1);
        case "wave": return n > 1 || R.usesColor(mode) ? cols[Math.floor(((p * 8 + i) / 8) * n) % n] : Qt.hsva((p + i / 8) % 1, 1, 1, 1);
        case "chase": return Math.floor(p * 8) % 8 === i ? cols[Math.floor(p * n) % n] : Qt.alpha(cols[0], 0.08);
        case "static": return cols[i % n];
        default: return cols[(i + Math.floor(p * 8)) % n];
        }
    }

    Row {
        id: strip
        anchors.horizontalCenter: parent.horizontalCenter
        y: 14
        spacing: 4
        Repeater {
            model: 8
            Rectangle {
                required property int index
                width: 11; height: 18; radius: 3
                color: tile.ledColor(index)
                opacity: 0.25 + 0.75 * tile.brightness / 100
                border.width: 1
                border.color: Qt.alpha(Theme.colors.m3onSurface, 0.12)
            }
        }
    }
    StyledText {
        anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: 8 }
        width: parent.width - 12
        horizontalAlignment: Text.AlignHCenter
        elide: Text.ElideRight
        size: "small"
        text: tile.mode
        color: tile.selected ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurface
    }
    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: tile.clicked() }
}
