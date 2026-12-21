import QtQuick
import Quickshell
import qs.config
import qs.theme
import qs.services
import "../../lib/baractions.js" as A

MouseArea {
    id: root
    property string mod: ""
    property string screenName: ""
    readonly property var spec: A.of(Config.get("bar.actions", ({})), mod)
    readonly property bool wheel: A.hasWheel(spec)

    anchors.fill: parent
    z: 10
    acceptedButtons: A.buttons(spec)
    enabled: acceptedButtons !== 0 || wheel
    hoverEnabled: false
    cursorShape: acceptedButtons !== 0 ? Qt.PointingHandCursor : Qt.ArrowCursor
    onClicked: mouse => {
        if (A.opensMenu(root.spec, mouse.button)) {
            if (ShellState.openPanel === "barmenu" && ShellState.barMenuMod === root.mod) { ShellState.close(); return; }
            const p = root.mapToItem(null, root.width / 2, root.height / 2);
            ShellState.showBarMenu(Theme.barVerticalFor(root.screenName) ? p.y : p.x, root.screenName, root.mod);
            return;
        }
        const argv = A.command(root.spec, "button", mouse.button);
        if (argv) Quickshell.execDetached(argv);
    }
    onWheel: wheel => {
        const argv = A.command(root.spec, "wheel", wheel.angleDelta.y);
        if (argv) Quickshell.execDetached(argv);
        else wheel.accepted = false;
    }
}
