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

// One Bottom-layer window per desktop widget, placed at its own (x, y).
// Click-through unless the widget type is interactive (media controls, notes, timer).
Variants {
    model: Widgets.list.filter(w => Quickshell.screens.some(s => s.name === w.screen))

    PanelWindow {
        id: win
        required property var modelData
        readonly property var wd: modelData
        // kept inside its screen (a smaller logical size after a scale change, another monitor on the port)
        readonly property var r: screen ? W.clampRect(Widgets.rectOf(wd), screen.width, screen.height) : Widgets.rectOf(wd)
        readonly property var info: Widgets.types[wd.type] ?? ({})
        // Desktop visible on this output (active workspace has no windows): live widgets run.
        // Widgets keep running while windows cover the desktop: windows are often translucent, so
        // the desktop stays visible (and data widgets keep their history). Performance mode pauses
        // whatever is covered.
        // (the visualiser is the exception: behind blurred windows it is only a smear, and it redraws
        // every frame — it runs only while the desktop shows)
        readonly property bool live: wd.type === "visualiser" ? shownDesktop : (!Theme.performance || shownDesktop)
        readonly property bool shownDesktop: {
            const ws = Niri.workspaces.find(w => w.output === wd.screen && w.is_active);
            return !ws || Niri.windowsOn(ws.id).length === 0;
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
