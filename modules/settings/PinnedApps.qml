import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D
import "../../lib/barmods.js" as BM

// The dock's pinned apps as chips (icon + name): drag a chip to reorder (an insertion line shows
// where it lands, as the bar's modules do), ✕ to unpin, "Thêm" to pin one of the installed apps.
ColumnLayout {
    id: root

    property string screen: ""              // "" = the common list, else that screen's own (lib/screencfg.js)
    readonly property var pinned: Config.forScreen("dock", screen, "pinned", [])
    function setPinned(v: var): void { Config.setForScreen("dock", screen, "pinned", v); }
    property string dragId: ""
    property point dragPos: Qt.point(0, 0)
    property int dropSlot: -1
    property bool adding: false

    function entryOf(id: string): var { return DesktopEntries.heuristicLookup(id); }
    function nameOf(id: string): string { return entryOf(id)?.name ?? id; }
    function iconOf(id: string): string { return Quickshell.iconPath(entryOf(id)?.icon ?? id, "application-x-executable"); }
    function rects(): var { return flow.children.filter(c => c.appId !== undefined && c.visible).map(c => ({ x: c.x, y: c.y, w: c.width, h: c.height })); }
    function drop(): void {
        if (dragId && dropSlot >= 0) root.setPinned(D.dropPinned(pinned, dragId, dropSlot));
        dragId = ""; dropSlot = -1;
    }

    spacing: Theme.spacing.small
    StyledText { text: I18n.tr("Kéo chip để đổi thứ tự trên dock · ✕ để bỏ ghim"); size: "small"; color: Theme.colors.m3onSurfaceVariant }

    Item {
        Layout.fillWidth: true
        implicitHeight: flow.implicitHeight
        Flow {
            id: flow
            width: parent.width
            spacing: Theme.spacing.small
            Repeater {
                model: root.pinned
                StyledRect {
                    id: chip
                    required property string modelData
                    readonly property string appId: modelData
                    implicitWidth: r.implicitWidth + 20
                    implicitHeight: 38
                    radius: Theme.rounding.full
                    color: Theme.tint(Theme.colors.m3secondaryContainer)
                    opacity: root.dragId === modelData ? 0.35 : 1
                    RowLayout {
                        id: r
                        anchors.centerIn: parent
                        spacing: 6
                        MaterialIcon { icon: "drag_indicator"; font.pixelSize: 16; color: Theme.colors.m3onSecondaryContainer }
                        IconImage { implicitSize: 22; source: root.iconOf(chip.modelData) }
                        StyledText { text: root.nameOf(chip.modelData); size: "small"; color: Theme.colors.m3onSecondaryContainer }
                        IconButton { icon: "close"; padding: 0; onClicked: root.setPinned(root.pinned.filter(p => p !== chip.modelData)) }
                    }
                    DragHandler {
                        target: null
                        cursorShape: Qt.ClosedHandCursor
                        // the page's Flickable must not take the drag over
                        grabPermissions: PointerHandler.TakeOverForbidden
                        onActiveChanged: {
                            if (active) { root.dragId = chip.modelData; root.dropSlot = -1; }
                            else Qt.callLater(root.drop);       // after `canceled`, which clears the slot
                        }
                        onCanceled: root.dropSlot = -1
                        onCentroidChanged: if (active) {
                            root.dragPos = chip.mapToItem(flow, centroid.position.x, centroid.position.y);
                            const p = root.dragPos;
                            const inside = p.x > -12 && p.y > -12 && p.x < flow.width + 12 && p.y < flow.height + 12;
                            root.dropSlot = inside ? BM.insertIndex(root.rects(), p.x, p.y) : -1;
                        }
                    }
                    HoverHandler { cursorShape: Qt.OpenHandCursor }
                }
            }
            Chip { text: I18n.tr("Thêm"); icon: root.adding ? "expand_less" : "add"; selected: root.adding; onClicked: root.adding = !root.adding }
        }
        // insertion line where the dragged chip will land
        Rectangle {
            readonly property var m: root.dragId !== "" && root.dropSlot >= 0 ? BM.dropMarker(root.rects(), root.dropSlot, flow.spacing) : null
            visible: !!m
            z: 99
            x: m ? m.x - 1.5 : 0
            y: m ? m.y : 0
            width: 3; height: m ? m.h : 0
            radius: 1.5
            color: Theme.colors.m3primary
        }
        // ghost following the pointer (beside it, so the line under the pointer stays visible)
        StyledRect {
            visible: root.dragId !== ""
            z: 100
            x: root.dragPos.x + 14
            y: root.dragPos.y - height - 6
            opacity: 0.9
            implicitWidth: gr.implicitWidth + 24
            implicitHeight: 36
            radius: Theme.rounding.full
            color: Theme.colors.m3primary
            RowLayout {
                id: gr
                anchors.centerIn: parent
                spacing: 6
                IconImage { implicitSize: 20; source: root.dragId ? root.iconOf(root.dragId) : "" }
                StyledText { text: root.nameOf(root.dragId); size: "small"; font.weight: Font.Bold; color: Theme.colors.m3onPrimary }
            }
        }
    }

    AppPicker {
        visible: root.adding
        Layout.fillWidth: true
        title: I18n.tr("Ghim ứng dụng")
        exclude: root.pinned
        onPicked: id => root.setPinned(D.addPinned(root.pinned, id))
    }
}
