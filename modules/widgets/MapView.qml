import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/maptile.js" as M

// 6.73.5: an OpenStreetMap map around a point — the widget's own "lat, lon", else the weather city
// (weather.coords). Tiles come from services/MapTiles.qml (cached); a click opens the place on
// openstreetmap.org. The tiles' attribution stays in a corner (the tile policy asks for it).
ClippingRectangle {
    id: root
    required property Item body
    readonly property var own: M.parsePlace(body.op("place"))
    readonly property var city: Config.get("weather.coords", null)
    readonly property var pt: own ?? city
    readonly property int zoom: Math.max(M.MIN_Z, Math.min(M.MAX_Z, Math.round(body.op("zoom") ?? 12)))
    readonly property var tiles: pt ? M.layout(pt.lat, pt.lon, zoom, Math.ceil(width), Math.ceil(height)) : []
    radius: body.op("radius") ?? 16
    color: Qt.alpha(body.pal.m3surface, 0.6)
    onTilesChanged: if (body.live && tiles.length) MapTiles.need(tiles)
    Connections { target: root.body; function onLiveChanged() { if (root.body.live && root.tiles.length) MapTiles.need(root.tiles); } }
    // no coordinates yet for the weather city: Weather looks them up
    Hold { service: Weather; want: root.body.live && !root.own && !root.city && Weather.city !== "" }

    Item {
        id: map
        anchors.fill: parent
        layer.enabled: root.body.op("dim") !== false && !Theme.light
        layer.effect: MultiEffect { brightness: -0.28; saturation: -0.35; contrast: 0.05 }
        Repeater {
            model: root.tiles
            Image {
                required property var modelData
                x: modelData.left; y: modelData.top
                width: M.TILE; height: M.TILE
                sourceSize: Qt.size(M.TILE, M.TILE)
                asynchronous: true
                cache: false
                source: MapTiles.stateOf(modelData) === "done" ? "file://" + MapTiles.pathOf(modelData) : ""
            }
        }
    }
    MaterialIcon {
        visible: !!root.pt && root.body.op("marker") !== false
        x: root.width / 2 - width / 2
        y: root.height / 2 - height + 4
        icon: "location_on"
        fill: 1
        font.pixelSize: 40
        color: Theme.colors.m3error
        style: Text.Outline; styleColor: Qt.alpha("#000000", 0.35)
    }
    StyledText {
        visible: !root.pt
        anchors.centerIn: parent
        width: parent.width - 24
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: I18n.tr("Nhập toạ độ, hoặc đặt thành phố trong Cài đặt → Chung → Thời tiết")
        color: root.body.pal.m3onSurfaceVariant
    }
    StateLayer {
        radius: root.radius
        disabled: !root.pt
        onActivated: Qt.openUrlExternally(M.osmLink(root.pt.lat, root.pt.lon, root.zoom))
    }
    StyledRect {
        anchors.right: parent.right; anchors.bottom: parent.bottom
        // clear of a rounded corner (the attribution must stay readable)
        anchors.rightMargin: root.radius * 0.3; anchors.bottomMargin: root.radius * 0.3
        implicitWidth: osm.implicitWidth + 10; implicitHeight: osm.implicitHeight + 4
        radius: 4
        color: Qt.alpha("#ffffff", 0.75)
        StyledText { id: osm; anchors.centerIn: parent; text: "© OpenStreetMap"; font.pixelSize: 10; color: "#333333" }
    }
}
