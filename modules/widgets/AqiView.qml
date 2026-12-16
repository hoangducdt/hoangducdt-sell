import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/aqi.js" as A

// 6.73.4: air quality at the weather city — the index in a disc of its band's colour, the band,
// the place, PM2.5 / PM10. Laid out at 320×120 (a "fit" type). Without the city's coordinates
// yet it holds Weather, which looks them up.
Item {
    id: root
    required property Item body
    readonly property string band: body.op("scale") === "eu" ? "eu" : "us"
    readonly property var v: AirQuality.now[band] ?? null
    readonly property var lv: v ? A.level(v.aqi, band) : null

    // hold the scale while live (a new scale: the old one is let go)
    property string held: ""
    readonly property string want: body.live && Weather.city !== "" ? band : ""
    onWantChanged: sync()
    Component.onCompleted: sync()
    Component.onDestruction: if (held) AirQuality.release(held)
    function sync(): void {
        if (held === want) return;
        if (held) AirQuality.release(held);
        held = want;
        if (held) AirQuality.acquire(held);
    }
    Hold { service: Weather; want: root.body.live && Weather.city !== "" && !AirQuality.coords }

    RowLayout {
        anchors.fill: parent
        anchors.margins: root.body.op("card") === true ? Theme.padding.large : 0
        spacing: 14
        Rectangle {
            Layout.alignment: Qt.AlignVCenter
            implicitWidth: 64; implicitHeight: 64
            radius: 32
            color: root.lv ? root.lv.color : Qt.alpha(root.body.pal.m3onSurface, 0.15)
            StyledText {
                anchors.centerIn: parent
                text: root.v ? root.v.aqi : "–"
                font.pixelSize: 26; font.weight: Font.Black
                // dark digits on the light bands, white on the dark ones
                color: root.lv && root.lv.index >= 3 ? "#ffffff" : "#1c1b1f"
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.alignment: Qt.AlignVCenter
            spacing: 0
            StyledText {
                Layout.fillWidth: true
                text: !Weather.city ? I18n.tr("Chất lượng không khí") : root.lv ? I18n.tr(root.lv.label) : AirQuality.error ? I18n.tr("Không tải được chất lượng không khí") : "…"
                elide: Text.ElideRight
                font.pixelSize: 20; font.weight: Font.Bold
                color: root.body.pal.m3onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
            StyledText {
                visible: text !== ""
                Layout.fillWidth: true
                text: !Weather.city ? I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
                    : [root.body.op("place") !== false ? (Weather.shortPlace || Weather.city) : "", root.band === "eu" ? "European AQI" : "US AQI"].filter(x => x).join("  ·  ")
                elide: Text.ElideRight
                wrapMode: Weather.city ? Text.NoWrap : Text.Wrap
                font.pixelSize: 14
                color: root.body.pal.m3onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
            StyledText {
                visible: root.body.op("pm") !== false && !!root.v
                Layout.fillWidth: true
                text: root.v ? "PM2.5 " + (root.v.pm25 ?? "–") + "  ·  PM10 " + (root.v.pm10 ?? "–") + " µg/m³" : ""
                elide: Text.ElideRight
                font.pixelSize: 13
                color: root.body.pal.m3onSurfaceVariant; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
        }
    }
}
