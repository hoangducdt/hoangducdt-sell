import QtQuick
import QtQuick.Shapes
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import "../../lib/edgeshape.js" as Edge
import "../../lib/smarthide.js" as SH

// One bar per screen. With the screen frame on the window covers the whole
// screen and draws the frame (bar band + thin border with rounded inner corners); only the bar
// band takes input. Separate zero-size windows reserve space on each edge.
Scope {
    id: scope

    readonly property var allNames: Quickshell.screens.map(s => s.name)
    // (none of the chosen screens connected: every screen — never no bar at all)
    readonly property var barNames: Edge.allowedScreens(Config.screensOf("bar"), allNames)
    readonly property var dockNames: Config.get("dock.enabled", true) ? Edge.allowedScreens(Config.screensOf("dock"), allNames) : []
    readonly property var screensModel: Quickshell.screens.filter(s => barNames.indexOf(s.name) >= 0)
    // reserved space also where only the dock is shown
    readonly property var reserveModel: {
        const names = Edge.reserveScreens(barNames, dockNames, allNames);
        return Quickshell.screens.filter(s => names.indexOf(s.name) >= 0);
    }

    Variants {
        model: scope.screensModel

        PanelWindow {
            id: win

            required property ShellScreen modelData
            readonly property bool framed: Theme.frameOn
            // bar.position: the edge the bar sits on; left/right = a vertical bar
            // (this screen's own bar.position / thickness / iconSize: Theme.*For)
            readonly property string edge: Theme.barEdgeFor((modelData?.name ?? ""))
            readonly property bool vertical: Theme.barVerticalFor((modelData?.name ?? ""))
            readonly property var barS: Theme.barFor((modelData?.name ?? ""))
            readonly property bool atFar: edge === "bottom" || edge === "right"   // slides toward +x/+y to hide
            readonly property real thick: barS.height + gap * 2
            readonly property int gap: !framed && Theme.bar.floating ? Theme.bar.margin : 0
            // bar.autoHide (frameless styles): slides off the edge, back when the pointer touches
            // the edge or while a panel is open; windows then use the whole screen.
            readonly property bool autoHide: (Config.forScreen("bar", (modelData?.name ?? ""), "autoHide", false) || Focus.hidesBars) && !framed   // (focus mode tucks it away too, 5.54)
            // bar.smartHide (6.47): shown while no window of this screen's active workspace reaches into the bar's strip
            readonly property bool smartClear: Config.forScreen("bar", (modelData?.name ?? ""), "smartHide", false) && !Focus.hidesBars
                && !SH.covered(Niri.state, (modelData?.name ?? ""), edge, thick, { width: modelData?.width ?? 0, height: modelData?.height ?? 0 })
            property bool revealed: wantShown   // start hidden when auto-hide is on
            readonly property bool wantShown: !autoHide || smartClear || edgeHover.hovered || ShellState.openPanel !== "" || ShellState.settingsOpen || (ShellState.barInfo !== null && ShellState.barInfoScreen === (modelData?.name ?? ""))
            onWantShownChanged: { if (wantShown) { hideTimer.stop(); revealed = true; } else hideTimer.restart(); }
            Timer { id: hideTimer; interval: Config.forScreen("bar", (modelData?.name ?? ""), "autoHideDelay", 600); onTriggered: win.revealed = win.wantShown }
            HoverHandler { id: edgeHover }

            screen: modelData
            visible: Theme.barOn || framed
            color: "transparent"
            WlrLayershell.namespace: "sell-bar"
            // Above the drawers (they grow out from behind the bar); below fullscreen apps.
            // (this screen's own fullscreen window, wherever the focus is)
            WlrLayershell.layer: Niri.fullscreenOn((modelData?.name ?? "")) ? WlrLayer.Top : WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            anchors {
                top: win.framed || win.edge !== "bottom"
                bottom: win.framed || win.edge !== "top"
                left: win.framed || win.edge !== "right"
                right: win.framed || win.edge !== "left"
            }
            // edge style: room past the band for the fillets that curve the end groups into the
            // screen's sides (outside the input mask, so clicks pass through)
            readonly property real extra: Theme.barOn && !framed && Theme.bar.attached && Theme.bar.separatePills ? Theme.rounding.large : 0
            implicitHeight: framed || vertical ? 0 : thick + extra
            implicitWidth: framed || !vertical ? 0 : thick + extra
            mask: Region { item: !Theme.barOn ? null : (win.revealed ? band : edgeStrip) }
            // 2 px along the bar's edge: touching it brings an auto-hidden bar back
            Item {
                id: edgeStrip
                x: win.edge === "right" ? parent.width - 2 : 0
                y: win.edge === "bottom" ? parent.height - 2 : 0
                width: win.vertical ? 2 : parent.width
                height: win.vertical ? parent.height : 2
            }
            // Frosted pills: niri blurs behind each (separate, translucent) group.
            // only while the bar is shown: the regions don't follow the band sliding away (auto-hide
            // left a blurred ghost of the pills behind)
            BackgroundEffect.blurRegion: Theme.barOn && Theme.transparency.enabled && !win.framed && Theme.bar.separatePills && win.revealed && band.y === band.restY && band.x === band.restX ? pillBlur : null
            Region {
                id: pillBlur
                // each group as drawn: its corner radii and fillets (GroupBlur.qml)
                regions: [
                    GroupBlur { group: content.leftGroup; attached: content.leftGroup.att },
                    GroupBlur { group: content.centerGroup; attached: content.centerGroup.att },
                    GroupBlur { group: content.rightGroup; attached: content.rightGroup.att }
                ]
            }

            // Frame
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
                // hidden: slid off its edge by its own thickness
                readonly property real away: win.revealed ? 0 : (win.atFar ? t : -t)
                x: restX + (win.vertical ? away : 0)
                y: restY + (win.vertical ? 0 : away)
                Behavior on x { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }
                Behavior on y { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }

                BarContent {
                    id: content
                    // along the bar: clear the frame's rounded corners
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

    // Reserved space: one window per edge (layer-shell exclusive zones are per edge), on every screen
    // with the bar or the dock.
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

            // only the edges that reserve space get a window (lib/edgeshape.js reservedEdges)
            Variants {
                model: Edge.reservedEdges(ex.zoneArgs)

                PanelWindow {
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
                    // (lib/edgeshape.js edgeZone: an auto-hidden bar reserves nothing on its edge)
                    exclusiveZone: Edge.edgeZone(Object.assign({ edge: edge }, ex.zoneArgs))
                }
            }
        }
    }
}
