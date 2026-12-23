import QtQuick
import Quickshell

Item {
    id: root
    readonly property real ratio: QsWindow.window?.devicePixelRatio ?? 0
    onRatioChanged: settled.restart()
    Timer { id: settled; interval: 100; onTriggered: root.Window.window?.update() }
}
