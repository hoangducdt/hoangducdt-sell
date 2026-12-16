import QtQuick
import Quickshell
import qs.config
import "../../lib/baractions.js" as A

// 6.57: the user's mouse actions on a bar module (config bar.actions.<mod>, lib/baractions.js),
// laid over the module. It takes only the buttons / wheel set there: any other click, scroll or
// hover goes on to the module underneath as before.
MouseArea {
    id: root
    property string mod: ""
    readonly property var spec: A.of(Config.get("bar.actions", ({})), mod)
    readonly property bool wheel: A.hasWheel(spec)

    anchors.fill: parent
    z: 10
    acceptedButtons: A.buttons(spec)
    enabled: acceptedButtons !== 0 || wheel
    hoverEnabled: false
    cursorShape: acceptedButtons !== 0 ? Qt.PointingHandCursor : Qt.ArrowCursor
    onClicked: mouse => {
        const argv = A.command(root.spec, "button", mouse.button);
        if (argv) Quickshell.execDetached(argv);
    }
    onWheel: wheel => {
        const argv = A.command(root.spec, "wheel", wheel.angleDelta.y);
        if (argv) Quickshell.execDetached(argv);
        else wheel.accepted = false;
    }
}
