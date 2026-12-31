import QtQuick
import QtQuick.Window
import Quickshell.Io
import "../lib/winthumb.js" as T

Image {
    id: root
    property var win: null
    readonly property int winId: win?.id ?? -1
    readonly property bool taken: status === Image.Ready
    property bool failed: false
    property size box: Qt.size(width, height)

    fillMode: Image.PreserveAspectFit
    cache: false
    onWinIdChanged: { source = ""; failed = false; Qt.callLater(take); }
    onBoxChanged: Qt.callLater(take)
    onStatusChanged: if (status === Image.Error) failed = true
    Component.onCompleted: Qt.callLater(take)
    function take(): void {
        if (winId < 0 || box.width <= 0 || box.height <= 0 || shot.running || source.toString() !== "" || failed) return;
        const cmd = T.shotArgv(win, box.width, box.height, Screen.devicePixelRatio);
        if (!cmd.length) { failed = true; return; }
        shot.command = cmd;
        shot.of = winId;
        shot.running = true;
    }
    Process {
        id: shot
        property int of: -1
        stdout: StdioCollector { id: out }
        onExited: code => {
            if (of !== root.winId) { Qt.callLater(root.take); return; }
            if (code === 0 && out.text) root.source = out.text; else root.failed = true;
        }
    }
}
