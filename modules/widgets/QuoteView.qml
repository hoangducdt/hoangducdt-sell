import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.components
import "../../lib/deskinfo.js" as D

// 6.73.2: a quote — the same all day (or hour), from the built-in list or the user's own.
// Long ones shrink to fit the box.
Item {
    id: root
    required property Item body
    readonly property var list: body.op("list") === "custom" ? D.parseQuotes(body.op("custom")) : D.QUOTES
    readonly property var q: D.pickQuote(list, ck.date, body.op("every") ?? "day")
    readonly property real px: body.op("size") ?? 20
    readonly property real pad: body.op("card") === true ? Theme.padding.large : 0
    SystemClock { id: ck; precision: SystemClock.Minutes }

    MaterialIcon {
        id: mark
        x: root.pad; y: root.pad
        icon: "format_quote"
        fill: 1
        font.pixelSize: root.px * 1.6
        color: Qt.alpha(root.body.pal.m3primary, 0.8)
    }
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: root.pad
        anchors.leftMargin: root.pad + mark.width + 8
        spacing: 4
        StyledText {
            Layout.fillWidth: true
            Layout.fillHeight: true
            text: root.q ? root.q.text : "…"
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            fontSizeMode: Text.Fit
            minimumPixelSize: 10
            font.pixelSize: root.px
            font.italic: true
            verticalAlignment: Text.AlignVCenter
            color: root.body.pal.m3onSurface
            style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
        }
        StyledText {
            visible: root.body.op("author") !== false && !!root.q?.by
            Layout.fillWidth: true
            horizontalAlignment: Text.AlignRight
            text: "— " + (root.q?.by ?? "")
            elide: Text.ElideRight
            font.pixelSize: Math.max(11, root.px * 0.7)
            font.weight: Font.DemiBold
            color: root.body.pal.m3primary
            style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
        }
    }
}
