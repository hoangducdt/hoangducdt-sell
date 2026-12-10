import QtQuick
import QtQuick.Shapes
import qs.theme
import qs.components
import "../../../lib/pacman.js" as Pac

// Pac-Man moves to the active workspace and chomps; workspaces are pellets
// (big pellet = has windows, small = empty, red = urgent). On a vertical bar he runs up/down,
// turned that way only while moving (lib/pacman.js facing).
Item {
    id: root

    required property var ws
    property real mouth: 0.22          // half mouth opening, in turns of PI
    property bool backwards: false     // moving toward the start (left / up)
    property int lastIndex: ws.activeIndex

    implicitWidth: ws.vertical ? ws.slot : ws.length
    implicitHeight: ws.vertical ? ws.length : ws.slot

    Connections {
        target: root.ws
        function onActiveIndexChanged() {
            if (root.ws.activeIndex < 0) return;
            root.backwards = root.ws.activeIndex < root.lastIndex;
            root.lastIndex = root.ws.activeIndex;
            chomp.restart();
        }
    }

    SequentialAnimation {
        id: chomp

        loops: 3
        NumberAnimation { target: root; property: "mouth"; to: 0.02; duration: Math.round(70 * Theme.animScale); easing.type: Easing.InOutQuad }
        NumberAnimation { target: root; property: "mouth"; to: 0.22; duration: Math.round(70 * Theme.animScale); easing.type: Easing.InOutQuad }
    }

    Repeater {
        model: root.ws.model

        Item {
            id: slot

            required property var modelData
            required property int index
            readonly property bool active: index === root.ws.activeIndex
            readonly property bool occupied: root.ws.occupied(modelData)

            x: root.ws.vertical ? 0 : root.ws.at(index)
            y: root.ws.vertical ? root.ws.at(index) : 0
            width: root.ws.slot
            height: root.ws.slot

            StyledRect {
                anchors.centerIn: parent
                property real d: Math.round(slot.occupied ? root.ws.slot * 0.34 : root.ws.slot * 0.2)
                width: d
                height: d
                radius: d / 2
                opacity: slot.active ? 0 : 1
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.occupied ? Theme.colors.m3tertiary : Theme.colors.m3outline

                Behavior on opacity {
                    Anim { kind: "effects" }
                }
            }
            StateLayer {
                radius: Theme.rounding.full
                onActivated: root.ws.activate(slot.modelData)
            }
        }
    }

    // vector (a Canvas this small came out jagged and cut at the edges)
    Shape {
        id: pac

        visible: root.ws.activeIndex >= 0
        // a bit smaller than the slot so he sits in line with the other faces' dots/digits
        width: Math.round(root.ws.slot * 0.7)
        height: width
        readonly property real inset: Math.round((root.ws.slot - width) / 2)
        property real along: root.ws.at(Math.max(0, root.ws.activeIndex)) + inset
        x: root.ws.vertical ? inset : Math.round(along)
        y: root.ws.vertical ? Math.round(along) : inset
        preferredRendererType: Shape.CurveRenderer
        // faces the way he last moved: right/left; on a vertical bar down/up only while moving
        readonly property var face: Pac.facing(root.ws.vertical, root.backwards, chomp.running)
        // (turns at once, like the left/right flip: mid-turn angles render the shape speckled)
        rotation: face.rotation
        transform: Scale {
            origin.x: pac.width / 2
            xScale: pac.face.flip ? -1 : 1
        }

        Behavior on along {
            Anim { kind: "standard" }
        }

        readonly property real r: width / 2
        readonly property real a: root.mouth * Math.PI
        ShapePath {
            fillColor: Theme.colors.m3primary
            strokeWidth: -1
            PathSvg {
                path: {
                    const r = pac.r, c = Math.cos(pac.a), s = Math.sin(pac.a);
                    return `M ${r} ${r} L ${r + r * c} ${r + r * s} A ${r} ${r} 0 1 1 ${r + r * c} ${r - r * s} Z`;
                }
            }
        }
        ShapePath {
            fillColor: Theme.colors.m3surface
            strokeWidth: -1
            PathSvg {
                path: {
                    const r = pac.r, e = r * 0.14, cx = r * 1.05, cy = r * 0.5;
                    return `M ${cx - e} ${cy} A ${e} ${e} 0 1 1 ${cx + e} ${cy} A ${e} ${e} 0 1 1 ${cx - e} ${cy} Z`;
                }
            }
        }
    }
}
