import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import Quickshell.Widgets
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../dashboard"
import "../../lib/widgets.js" as W

Variants {
    model: Widgets.list.filter(w => Quickshell.screens.some(s => s.name === w.screen))

    PanelWindow {
        ScaleRepaint {}
        id: win
        required property var modelData
        readonly property var wd: modelData
        readonly property var r: screen ? W.clampRect(Widgets.rectOf(wd), screen.width, screen.height) : Widgets.rectOf(wd)
        readonly property var info: Widgets.types[wd.type] ?? ({})
        readonly property bool live: ShellState.locked ? false : wd.type === "visualiser" ? shownDesktop : (!Theme.calm || shownDesktop)
        readonly property bool shownDesktop: {
            const ws = Niri.workspaces.find(w => w.output === wd.screen && w.is_active);
            if (!ws) return true;
            return Theme.calm ? Niri.windowsOn(ws.id).length === 0 : !Niri.fullscreenOn(wd.screen) && !Niri.mostlyCovered(wd.screen);
        }

        screen: Quickshell.screens.find(s => s.name === wd.screen) ?? null
        color: "transparent"
        WlrLayershell.namespace: "sell-widget-" + wd.type
        WlrLayershell.layer: WlrLayer.Bottom
        WlrLayershell.keyboardFocus: wd.type === "notes" ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
        exclusionMode: ExclusionMode.Ignore
        anchors { top: true; left: true }
        margins { left: r.x; top: r.y }
        implicitWidth: r.w
        implicitHeight: r.h
        mask: Region { item: win.info.interactive ? content : null }

        WidgetBody {
            id: content
            anchors.fill: parent
            wd: win.wd
            box: win.r
            live: win.live
            corner: W.cornerOf(win.r, win.screen ? win.screen.width : 1, win.screen ? win.screen.height : 1)
        }

    }
}
