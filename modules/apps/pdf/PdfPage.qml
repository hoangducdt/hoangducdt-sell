import QtQuick
import QtQuick.Window
import qs.theme
import qs.services
import qs.components
import "../../../lib/pdf.js" as P

Item {
    id: root

    required property var desk
    required property int slot
    readonly property int page: P.slotPage(slot, desk.slots, desk.first, desk.pages.length)
    readonly property var size: page >= 0 ? desk.pages[page] : [1, 1]
    readonly property var flat: P.turned(size, desk.rot)
    readonly property real unit: desk.unit
    readonly property real wish: unit * Screen.devicePixelRatio
    readonly property real base: P.baseScale(size, wish)
    readonly property bool fine: page >= 0 && wish > base * 1.02
    readonly property var words: desk.texts[page] ?? null
    readonly property var chosen: words ? P.partOf(desk.selection, page, words.chars) : null
    readonly property var hits: page >= 0 ? desk.hitsOn(page, desk.hitCount) : []

    function sharpen(): void {
        if (!fine) { sharp.part = null; return; }
        const see = pad => P.seenPart(size, desk.rot, -x / unit, -y / unit, desk.width / unit, desk.height / unit, pad / unit);
        const now = see(0);
        if (!now) { sharp.part = null; return; }
        if (!P.covers(sharp.part, now) || sharp.page !== page) sharp.part = see(Math.max(desk.width, desk.height) * 0.3);
    }

    visible: page >= 0
    width: Math.round(flat[0] * unit)
    height: Math.round(flat[1] * unit)
    x: page >= 0 ? Math.round(desk.leftOf(page) - desk.scrollX) : 0
    y: page >= 0 ? Math.round(desk.spots.tops[page] - desk.scrollY) : 0
    onXChanged: Qt.callLater(sharpen)
    onYChanged: Qt.callLater(sharpen)
    onFineChanged: Qt.callLater(sharpen)
    onUnitChanged: Qt.callLater(sharpen)

    Rectangle { anchors.fill: parent; color: root.desk.dark ? "#141414" : "white"; border { width: 1; color: Theme.colors.m3outlineVariant } }
    Item {
        id: sheet
        anchors.centerIn: parent
        width: Math.round(root.size[0] * root.unit)
        height: Math.round(root.size[1] * root.unit)
        rotation: root.desk.rot

        PdfPicture { id: whole; anchors.fill: parent; reader: root.desk.reader; page: root.page; detail: root.base; dark: root.desk.dark; rank: root.page >= root.desk.seen.first && root.page <= root.desk.seen.last ? 0 : 2 }
        PdfPicture {
            id: sharp
            visible: root.fine && !!shown && shown.length === 4
            reader: root.desk.reader
            page: root.fine && part ? root.page : -1
            detail: root.wish
            dark: root.desk.dark
            rank: 1
            x: visible ? shown[0] * root.unit : 0
            y: visible ? shown[1] * root.unit : 0
            width: visible ? shown[2] * root.unit : 0
            height: visible ? shown[3] * root.unit : 0
        }
        Repeater {
            model: root.hits
            Item {
                id: hit
                required property var modelData
                Repeater {
                    model: hit.modelData.boxes
                    Rectangle {
                        required property var modelData
                        x: modelData[0] * root.unit - 1
                        y: modelData[1] * root.unit
                        width: (modelData[2] - modelData[0]) * root.unit + 2
                        height: (modelData[3] - modelData[1]) * root.unit
                        radius: 2
                        color: hit.modelData.index === root.desk.hitAt ? "#80ff7a00" : "#66ffd400"
                    }
                }
            }
        }
        Repeater {
            model: root.chosen ? P.lineBoxes(root.words.rects, root.chosen[0], root.chosen[1]) : []
            Rectangle {
                required property var modelData
                x: modelData[0] * root.unit
                y: modelData[1] * root.unit
                width: (modelData[2] - modelData[0]) * root.unit
                height: (modelData[3] - modelData[1]) * root.unit
                color: Qt.alpha(Theme.colors.m3primary, 0.35)
            }
        }
    }
    StyledText { anchors.centerIn: parent; visible: whole.bad; width: parent.width - Theme.padding.large * 2; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: I18n.tr("Không vẽ được trang này"); color: Theme.colors.m3error }
}
