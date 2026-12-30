import QtQuick
import qs.components
import QtQuick.Shapes
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import "../../lib/hotspots.js" as H

Scope {
    id: scope
    readonly property real radius: Config.get("screenCorners.radius", 16)
    readonly property var hot: Config.get("hotCorners", ({}))

    function run(action: string, screenName: string): void {
        switch (action) {
        case "overview": Niri.action("toggle-overview"); break;
        case "launcher": ShellState.openLauncher(""); break;
        case "dashboard": ShellState.toggle("dashboard", screenName); break;
        case "syspanel": ShellState.openSyspanel("main"); break;
        case "ai": ShellState.toggle("ai", ""); break;
        case "wallpaper": ShellState.toggle("wallpaper", ""); break;
        case "session": ShellState.toggle("session", screenName); break;
        case "scratch": ScratchTerm.toggle(); break;
        }
    }

    Variants {
        model: Config.get("screenCorners.enabled", true) && scope.radius > 0 ? Quickshell.screens.filter(s => !Niri.fullscreenOn(s.name)) : []
        PanelWindow {
            ScaleRepaint {}
            required property ShellScreen modelData
            screen: modelData
            color: "transparent"
            WlrLayershell.namespace: "sell-corners"
            WlrLayershell.layer: WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }
            mask: Region {}
            Shape {
                id: cornerShape
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    fillColor: "black"
                    strokeWidth: -1
                    PathSvg {
                        path: {
                            const r = scope.radius, w = cornerShape.width, h = cornerShape.height;
                            return `M 0 0 L ${r} 0 Q 0 0 0 ${r} Z `
                                + `M ${w} 0 L ${w} ${r} Q ${w} 0 ${w - r} 0 Z `
                                + `M ${w} ${h} L ${w - r} ${h} Q ${w} ${h} ${w} ${h - r} Z `
                                + `M 0 ${h} L 0 ${h - r} Q 0 ${h} ${r} ${h} Z`;
                        }
                    }
                }
            }
        }
    }

    function spotsOn(screenName: string): var {
        return H.active(hot, { barEdge: Theme.barOnScreen(screenName) ? Theme.barEdgeFor(screenName) : "",
            dockEdge: Theme.dockEdgeFor(screenName), dockOn: Theme.dockOnScreen(screenName) });
    }
    Variants {
        model: Quickshell.screens.filter(s => !Niri.fullscreenOn(s.name)).map(s => scope.spotsOn(s.name).map(p => ({ screen: s, spot: p })))
            .reduce((a, b) => a.concat(b), [])
        PanelWindow {
            id: hc
            required property var modelData
            readonly property var spot: modelData.spot
            screen: modelData.screen
            color: "transparent"
            WlrLayershell.namespace: "sell-hotcorner"
            WlrLayershell.layer: WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            anchors {
                top: hc.spot.anchors.top
                bottom: hc.spot.anchors.bottom
                left: hc.spot.anchors.left
                right: hc.spot.anchors.right
            }
            implicitWidth: hc.spot.edge && hc.spot.horizontal ? 120 : 2
            implicitHeight: hc.spot.edge && !hc.spot.horizontal ? 120 : 2
            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                onEntered: dwell.restart()
                onExited: dwell.stop()
            }
            Timer {
                id: dwell
                interval: Config.get("hotCornersDelay", 150)
                onTriggered: scope.run(hc.spot.action, hc.modelData.screen.name)
            }
        }
    }
}
