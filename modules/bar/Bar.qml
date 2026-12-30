import QtQuick
import qs.components
import QtQuick.Shapes
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import "../../lib/edgeshape.js" as Edge
import "../../lib/smarthide.js" as SH

Scope {
    id: scope

    readonly property var allNames: Quickshell.screens.map(s => s.name)
    readonly property var barNames: Edge.allowedScreens(Config.screensOf("bar"), allNames)
    readonly property var dockNames: Config.get("dock.enabled", true) ? Edge.allowedScreens(Config.screensOf("dock"), allNames) : []
    readonly property var screensModel: Quickshell.screens.filter(s => barNames.indexOf(s.name) >= 0)
    readonly property var reserveModel: {
        const names = Edge.reserveScreens(barNames, dockNames, allNames);
        return Quickshell.screens.filter(s => names.indexOf(s.name) >= 0);
    }

    Variants {
        model: scope.screensModel

        PanelWindow {
            ScaleRepaint {}
            id: win

            required property ShellScreen modelData
            readonly property bool framed: Theme.frameOn
            readonly property string edge: Theme.barEdgeFor((modelData?.name ?? ""))
            readonly property bool vertical: Theme.barVerticalFor((modelData?.name ?? ""))
            readonly property var barS: Theme.barFor((modelData?.name ?? ""))
            readonly property bool atFar: edge === "bottom" || edge === "right"
            readonly property real thick: barS.height + gap * 2
            readonly property int gap: !framed && Theme.bar.floating ? Theme.bar.margin : 0
            readonly property bool autoHide: (Config.forScreen("bar", (modelData?.name ?? ""), "autoHide", false) || Focus.hidesBars) && !framed
            readonly property bool smartClear: Config.forScreen("bar", (modelData?.name ?? ""), "smartHide", false) && !Focus.hidesBars
                && !SH.covered(Niri.state, (modelData?.name ?? ""), edge, thick, { width: modelData?.width ?? 0, height: modelData?.height ?? 0 })
            property bool revealed: wantShown
            onRevealedChanged: ShellState.setBarShown(modelData?.name ?? "", revealed)
            Component.onCompleted: ShellState.setBarShown(modelData?.name ?? "", revealed)
            Component.onDestruction: ShellState.setBarShown(modelData?.name ?? "", false)
            readonly property bool wantShown: !autoHide || smartClear || edgeHover.hovered || (ShellState.openPanel !== "" && (ShellState.openPanel !== "desktopmenu" || ShellState.barHold === (modelData?.name ?? ""))) || ShellState.settingsOpen || (ShellState.barInfo !== null && ShellState.barInfoScreen === (modelData?.name ?? ""))
            onWantShownChanged: { if (wantShown) { hideTimer.stop(); revealed = true; } else hideTimer.restart(); }
            Timer { id: hideTimer; interval: Config.forScreen("bar", (modelData?.name ?? ""), "autoHideDelay", 600); onTriggered: win.revealed = win.wantShown }
            HoverHandler { id: edgeHover }

            screen: modelData
            visible: Theme.barOn || framed
            color: "transparent"
            WlrLayershell.namespace: "sell-bar"
            WlrLayershell.layer: Niri.fullscreenOn((modelData?.name ?? "")) ? WlrLayer.Top : WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            anchors {
                top: win.framed || win.edge !== "bottom"
                bottom: win.framed || win.edge !== "top"
                left: win.framed || win.edge !== "right"
                right: win.framed || win.edge !== "left"
            }
            readonly property real extra: Theme.barOn && !framed && Theme.bar.attached && Theme.bar.separatePills ? Theme.rounding.large : 0
            implicitHeight: framed || vertical ? 0 : thick + extra
            implicitWidth: framed || !vertical ? 0 : thick + extra
            mask: Region { item: !Theme.barOn ? null : (win.revealed ? band : edgeStrip) }
            Item {
                id: edgeStrip
                x: win.edge === "right" ? parent.width - 2 : 0
                y: win.edge === "bottom" ? parent.height - 2 : 0
                width: win.vertical ? 2 : parent.width
                height: win.vertical ? parent.height : 2
            }
            BackgroundEffect.blurRegion: Theme.barOn && Theme.transparency.enabled && !win.framed && Theme.bar.separatePills && win.revealed && band.y === band.restY && band.x === band.restX ? pillBlur : null
            Region {
                id: pillBlur
                regions: [
                    GroupBlur { group: content.leftGroup; attached: content.leftGroup.att },
                    GroupBlur { group: content.centerGroup; attached: content.centerGroup.att },
                    GroupBlur { group: content.rightGroup; attached: content.rightGroup.att }
                ]
            }

            Shape {
                visible: win.framed
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    fillColor: Theme.frameColor
                    strokeWidth: -1
                    fillRule: ShapePath.OddEvenFill
                    PathSvg { path: Edge.frame(win.width, win.height, Theme.insetsFor((win.modelData?.name ?? "")), Theme.panelRadius) }
                }
            }

            Item {
                id: band
                visible: Theme.barOn
                readonly property real t: Theme.barOn ? win.thick : 0
                width: win.vertical ? t : parent.width
                height: win.vertical ? parent.height : t
                readonly property real restX: win.edge === "right" ? parent.width - width : 0
                readonly property real restY: win.edge === "bottom" ? parent.height - height : 0
                readonly property real away: win.revealed ? 0 : (win.atFar ? t : -t)
                x: restX + (win.vertical ? away : 0)
                y: restY + (win.vertical ? 0 : away)
                Behavior on x { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }
                Behavior on y { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }

                BarContent {
                    id: content
                    readonly property real endPad: win.gap + (win.framed ? Theme.frame.thickness + 4 : 0)
                    anchors.fill: parent
                    anchors.margins: win.gap
                    anchors.leftMargin: win.vertical ? win.gap : endPad
                    anchors.rightMargin: win.vertical ? win.gap : endPad
                    anchors.topMargin: win.vertical ? endPad : win.gap
                    anchors.bottomMargin: win.vertical ? endPad : win.gap
                    screenName: (win.modelData?.name ?? "")
                    framed: win.framed
                    vertical: win.vertical
                    revealed: win.revealed
                    edgeGap: win.gap
                }
            }
        }
    }

    Variants {
        model: scope.reserveModel

        Scope {
            id: ex
            required property ShellScreen modelData
            readonly property string sname: modelData?.name ?? ""
            readonly property var zoneArgs: ({ barEdge: Theme.barEdgeFor(sname), insets: Theme.insetsFor(sname),
                onBar: scope.barNames.indexOf(sname) >= 0, onDock: scope.dockNames.indexOf(sname) >= 0,
                barAutoHidden: Config.forScreen("bar", sname, "autoHide", false) && !Theme.frameOn,
                dockEdge: Theme.dockEdgeFor(sname), dockReserve: Theme.dockReserveFor(sname) })

            Variants {
                model: Edge.reservedEdges(ex.zoneArgs)

                PanelWindow {
                    ScaleRepaint {}
                    required property string modelData
                    readonly property string edge: modelData
                    screen: ex.modelData
                    color: "transparent"
                    mask: Region {}
                    WlrLayershell.namespace: "sell-exclusion"
                    WlrLayershell.layer: WlrLayer.Bottom
                    anchors {
                        top: edge !== "bottom"
                        bottom: edge !== "top"
                        left: edge !== "right"
                        right: edge !== "left"
                    }
                    implicitWidth: 1
                    implicitHeight: 1
                    exclusiveZone: Edge.edgeZone(Object.assign({ edge: edge }, ex.zoneArgs))
                }
            }
        }
    }
}
