import QtQuick
import Quickshell

QtObject {
    required property string follow
    property string name: ""
    property bool ready: false
    readonly property var screen: Quickshell.screens.find(s => s.name === name) ?? Quickshell.screens[0]

    function settle(): void { name = follow; ready = true; }
    onFollowChanged: { ready = follow === name; if (!ready) Qt.callLater(settle); }
    Component.onCompleted: settle()
}
