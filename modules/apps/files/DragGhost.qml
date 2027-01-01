import QtQuick
import qs.theme
import qs.components
import "../../../lib/fileops.js" as O

Item {
    id: root

    property var paths: []
    property string label: ""
    property Item face: null
    property url picture: ""
    property bool held: false
    property bool ready: false
    property int turn: 0
    signal started(var paths)
    signal finished

    function lift(list: var, name: string, item: Item): void {
        ready = false;
        paths = list;
        label = name;
        face = item;
        picture = "";
        held = true;
        turn += 1;
        const mine = turn;
        if (!card.grabToImage(r => root.start(mine, r.url))) start(mine, "");
    }
    function start(turn: int, url: url): void {
        if (turn !== root.turn || !held) return;
        picture = url;
        ready = true;
    }
    function drop(): void { held = false; ready = false; }

    x: -10000
    visible: held
    width: card.width
    height: card.height

    Drag.dragType: Drag.Automatic
    Drag.supportedActions: Qt.CopyAction
    Drag.mimeData: ({ "text/uri-list": O.uriListText(paths) })
    Drag.imageSource: picture
    Drag.hotSpot: Qt.point(-12, -8)
    Drag.active: ready
    Drag.onDragStarted: started(paths)
    Drag.onDragFinished: { drop(); finished(); }

    Item {
        id: card
        width: body.width + 10
        height: body.height + 10
        StyledRect {
            id: body
            y: 10
            width: row.width + Theme.padding.normal * 2
            height: row.height + Theme.padding.small * 2
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            border.width: 1
            border.color: Theme.colors.m3outlineVariant
            Row {
                id: row
                anchors.centerIn: parent
                spacing: Theme.spacing.normal
                ShaderEffectSource {
                    anchors.verticalCenter: parent.verticalCenter
                    sourceItem: root.face
                    width: root.face ? Math.min(48, root.face.width) : 0
                    height: width
                }
                StyledText {
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(180, implicitWidth)
                    text: root.label
                    elide: Text.ElideMiddle
                    marquee: false
                }
            }
        }
        StyledRect {
            anchors { right: parent.right; top: parent.top }
            visible: root.paths.length > 1
            width: Math.max(height, count.implicitWidth + 12)
            height: 22
            radius: height / 2
            color: Theme.colors.m3primary
            StyledText { id: count; anchors.centerIn: parent; text: root.paths.length; size: "small"; marquee: false; color: Theme.colors.m3onPrimary }
        }
    }
}
