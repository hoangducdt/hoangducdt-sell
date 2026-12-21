import QtQuick
import qs.theme

Item {
    id: root

    property real radius: Math.min(width, height) / 2 - amplitude - 2
    property real amplitude: 4
    property int waves: 9
    property color color: Theme.colors.m3primary
    property real strokeOpacity: 0.45
    property real lineWidth: 2
    property bool running: true
    property int duration: 6000

    onRadiusChanged: repaint()
    onAmplitudeChanged: repaint()
    onWavesChanged: repaint()
    onColorChanged: repaint()
    onStrokeOpacityChanged: repaint()
    onLineWidthChanged: repaint()
    function repaint(): void { front.requestPaint(); back.requestPaint(); }

    WaveStroke { id: front; ring: root }
    WaveStroke { id: back; ring: root; phase: 1.7; amp: root.amplitude * 0.7; alpha: root.strokeOpacity * 0.55; w: root.lineWidth * 0.75; turn: -root.duration * 1.6 }
}
