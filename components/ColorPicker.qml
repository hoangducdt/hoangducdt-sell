import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import "../lib/colorpick.js" as C

// Colour picker: saturation/value square, hue bar, hex field, eyedropper (niri pick-color).
ColumnLayout {
    id: root

    property string value: "#7fa9cc"
    signal picked(string hex)

    property real hue: 0
    property real sat: 0
    property real val: 1
    function syncFrom(hex: string): void {
        const h = C.hexToHsv(hex);
        if (!h) return;
        if (h.s > 0) hue = h.h;
        sat = h.s;
        val = h.v;
    }
    function emit(): void { const hx = C.hsvToHex(hue, sat, val); value = hx; picked(hx); }
    onValueChanged: if (C.hsvToHex(hue, sat, val) !== value) syncFrom(value)
    Component.onCompleted: syncFrom(value)

    spacing: Theme.spacing.small

    // Saturation (x) × value (y) square for the current hue
    Item {
        Layout.fillWidth: true
        implicitHeight: 150
        Rectangle {
            id: sv
            anchors.fill: parent
            radius: Theme.rounding.normal
            color: C.hsvToHex(root.hue, 1, 1)
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient { orientation: Gradient.Horizontal; GradientStop { position: 0; color: "white" } GradientStop { position: 1; color: "#00ffffff" } }
            }
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient { GradientStop { position: 0; color: "#00000000" } GradientStop { position: 1; color: "black" } }
            }
        }
        Rectangle {
            x: root.sat * sv.width - width / 2
            y: (1 - root.val) * sv.height - height / 2
            width: 14; height: 14; radius: 7
            color: root.value
            border.width: 2
            border.color: "white"
        }
        MouseArea {
            anchors.fill: parent
            cursorShape: Qt.CrossCursor
            function at(m: var): void {
                root.sat = Math.max(0, Math.min(1, m.x / width));
                root.val = 1 - Math.max(0, Math.min(1, m.y / height));
                root.emit();
            }
            onPressed: m => at(m)
            onPositionChanged: m => { if (pressed) at(m); }
        }
    }

    // Hue bar
    Item {
        Layout.fillWidth: true
        implicitHeight: 16
        Rectangle {
            id: hueBar
            anchors.fill: parent
            radius: height / 2
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0.0; color: "#ff0000" }
                GradientStop { position: 0.17; color: "#ffff00" }
                GradientStop { position: 0.33; color: "#00ff00" }
                GradientStop { position: 0.5; color: "#00ffff" }
                GradientStop { position: 0.67; color: "#0000ff" }
                GradientStop { position: 0.83; color: "#ff00ff" }
                GradientStop { position: 1.0; color: "#ff0000" }
            }
        }
        Rectangle {
            x: root.hue / 360 * hueBar.width - width / 2
            anchors.verticalCenter: parent.verticalCenter
            width: 18; height: 18; radius: 9
            color: C.hsvToHex(root.hue, 1, 1)
            border.width: 3
            border.color: "white"
        }
        MouseArea {
            anchors.fill: parent
            anchors.margins: -4
            function at(m: var): void { root.hue = Math.max(0, Math.min(359.9, (m.x - 4) / hueBar.width * 360)); root.emit(); }
            onPressed: m => at(m)
            onPositionChanged: m => { if (pressed) at(m); }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Rectangle { implicitWidth: 32; implicitHeight: 32; radius: Theme.rounding.small; color: root.value; border.width: 1; border.color: Theme.colors.m3outlineVariant }
        StyledRect {
            Layout.fillWidth: true
            implicitHeight: 32
            radius: Theme.rounding.full
            color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
            TextInput {
                id: hexIn
                Keys.onPressed: e => EmacsKeys.handle(hexIn, e, [], false)   // 6.106
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.large
                verticalAlignment: TextInput.AlignVCenter
                text: root.value
                color: Theme.colors.m3onSurface
                font.family: Theme.monoFamily
                font.pixelSize: Theme.fontSize.normal
                onEditingFinished: { const n = C.normHex(text); if (n) { root.value = n; root.picked(n); } else text = root.value; }
            }
        }
        IconButton {
            icon: "colorize"
            padding: 6
            onClicked: Screenshot.pickColorFor(hex => { root.value = hex; root.picked(hex); })
        }
    }
}
