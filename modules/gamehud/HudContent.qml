import QtQuick
import qs.theme
import qs.services
import "../../lib/gamehud.js" as H
import "../../lib/netping.js" as N

Item {
    id: root
    property var cfg: GameHud.cfg
    property var stat: GameHud.stat
    property var hw: GameHud.hw
    property string game: ""
    readonly property string blocksKey: JSON.stringify(cfg.blocks)
    readonly property real u: 2 * cfg.scale
    readonly property real lw: Math.max(1, Math.round(u / 2))
    readonly property real r: Theme.rounding.small * cfg.scale
    readonly property bool strip: cfg.style === "strip"
    readonly property var t: H.texts(stat, hw)
    function has(b: string): bool { return cfg.blocks.indexOf(b) >= 0; }
    function n(v: real): string { return v >= 0 ? String(Math.round(v)) : "–"; }
    readonly property string fpsText: stat ? n(stat.fps) : "–"

    readonly property color gpuColor: H.colorFor(cfg.gpuColor, hw.gpuVendor ?? "") || Theme.colors.m3primary
    readonly property color cpuColor: H.colorFor(cfg.cpuColor, hw.cpuVendor ?? "") || Theme.colors.m3tertiary
    readonly property color textColor: Theme.deskColors.m3onSurface
    readonly property color fpsColor: {
        const l = H.level(stat ? stat.fps : 1e9, cfg.thresholds);
        return l === "low" ? Theme.deskColors.m3error : l === "mid" ? Theme.deskColors.m3tertiary : textColor;
    }
    readonly property string gpuName: H.shortGpu(hw.gpuName ?? "")
    readonly property bool cpuWatts: hw.cpuPower >= 0 || hw.cpuCounter === true
    readonly property string cpuName: H.shortCpu(hw.cpuName ?? "")

    readonly property bool showA: has("gpu")
    readonly property bool showB: has("fps") || has("vram") || has("ram")
    readonly property bool showFt: has("frametime")
    readonly property bool showC: has("cpu")
    readonly property real rightW: has("fps") ? 113 : 169
    readonly property real rightH: has("fps") ? 45 : (has("vram") ? 11 : 0) + (has("ram") ? 10 : 0)
    readonly property real upperH: (showA ? 17 : 0) + (showB ? rightH : 0) + (showFt ? 16 : 0)

    readonly property real pad: cfg.opacity > 0 ? 3 * u : 0
    readonly property real gridW: 169 * u
    readonly property bool showN: has("net")
    property var net: GameHud.net
    readonly property color netColor: {
        const l = N.level(net);
        return l === "bad" ? Theme.deskColors.m3error : l === "fair" ? Theme.deskColors.m3tertiary : textColor;
    }
    function ms(v: real): string { return v >= 0 ? (v < 10 ? v.toFixed(1) : String(Math.round(v))) : "–"; }
    readonly property real gridH: (upperH + (showC ? 16 : 0) + (showN ? 16 : 0)) * u + (gameText.visible ? gameText.height : 0)
    implicitWidth: (strip ? stripBox.width : gridW) + 2 * pad
    implicitHeight: (strip ? stripBox.height : gridH) + 2 * pad

    Rectangle {
        anchors.fill: parent
        visible: root.cfg.opacity > 0
        radius: root.r + root.pad
        color: Qt.alpha(Theme.colors.m3surface, root.cfg.opacity)
    }

    Item {
        id: grid
        visible: !root.strip
        x: root.pad; y: root.pad
        width: root.gridW; height: root.gridH

        Rectangle {
            visible: root.upperH > 0
            width: parent.width; height: root.upperH * root.u
            color: "transparent"
            border.width: root.lw; border.color: root.gpuColor
            topLeftRadius: root.r; topRightRadius: root.r
            bottomLeftRadius: root.showC || root.showN ? 0 : root.r; bottomRightRadius: root.showC || root.showN ? 0 : root.r
        }
        Rectangle {
            visible: root.showC
            y: root.upperH * root.u
            width: parent.width; height: 16 * root.u
            color: "transparent"
            border.width: root.lw; border.color: root.cpuColor
            topLeftRadius: root.upperH > 0 ? 0 : root.r; topRightRadius: root.upperH > 0 ? 0 : root.r
            bottomLeftRadius: root.showN ? 0 : root.r; bottomRightRadius: root.showN ? 0 : root.r
        }
        Rectangle {
            visible: root.showN
            y: (root.upperH + (root.showC ? 16 : 0)) * root.u
            width: parent.width; height: 16 * root.u
            color: "transparent"
            border.width: root.lw; border.color: root.gpuColor
            topLeftRadius: root.upperH > 0 || root.showC ? 0 : root.r; topRightRadius: root.upperH > 0 || root.showC ? 0 : root.r
            bottomLeftRadius: root.r; bottomRightRadius: root.r
        }

        Column {
            Row {
                visible: root.showA
                HudTile { u: root.u; cols: root.hw.gpuPower >= 0 ? 70 : 103; rows: 17; value: " " + root.gpuName; size: 150; accent: root.gpuColor; valueColor: root.gpuColor; align: Text.AlignLeft; bottomLine: root.showB || root.showFt }
                HudTile { u: root.u; cols: 33; rows: 17; value: root.n(root.hw.gpuUse); unit: "%"; accent: root.gpuColor; bottomLine: root.showB || root.showFt }
                HudTile { u: root.u; cols: 33; rows: 17; value: root.n(root.hw.gpuTemp); unit: "°C"; accent: root.gpuColor; rightLine: root.hw.gpuPower >= 0; bottomLine: root.showB || root.showFt }
                HudTile { visible: root.hw.gpuPower >= 0; u: root.u; cols: 33; rows: 17; value: root.n(root.hw.gpuPower); unit: "W"; accent: root.gpuColor; rightLine: false; bottomLine: root.showB || root.showFt }
            }
            Row {
                visible: root.showB
                HudTile {
                    visible: root.has("fps")
                    u: root.u; cols: 56; rows: root.rightH
                    value: root.fpsText; unit: "FPS"; size: 250
                    accent: root.gpuColor; valueColor: root.fpsColor
                    bottomLine: root.showFt
                }
                Column {
                    HudTile { visible: root.has("vram"); u: root.u; cols: root.rightW; rows: 11; value: "VRAM: " + (root.t.vram || "–"); size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor; rightLine: false; bottomLine: root.has("fps") || root.has("ram") || root.showFt }
                    Row {
                        visible: root.has("fps")
                        HudTile { u: root.u; cols: 38; rows: !root.has("vram") && !root.has("ram") ? 45 : !root.has("vram") || !root.has("ram") ? (root.has("vram") ? 34 : 35) : 24; value: root.stat ? root.n(root.stat.avg) : "–"; unit: "AVG"; accent: root.gpuColor; bottomLine: root.has("ram") || root.showFt }
                        HudTile { u: root.u; cols: 37; rows: !root.has("vram") && !root.has("ram") ? 45 : !root.has("vram") || !root.has("ram") ? (root.has("vram") ? 34 : 35) : 24; value: root.stat ? root.n(root.stat.low1) : "–"; unit: "1%"; accent: root.gpuColor; bottomLine: root.has("ram") || root.showFt }
                        HudTile { u: root.u; cols: 38; rows: !root.has("vram") && !root.has("ram") ? 45 : !root.has("vram") || !root.has("ram") ? (root.has("vram") ? 34 : 35) : 24; value: root.stat ? root.n(root.stat.low01) : "–"; unit: "0.1%"; accent: root.gpuColor; rightLine: false; bottomLine: root.has("ram") || root.showFt }
                    }
                    HudTile { visible: root.has("ram"); u: root.u; cols: root.rightW; rows: 10; value: "RAM: " + (root.t.ram || "–"); size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor; rightLine: false; bottomLine: root.showFt }
                }
            }
            Item {
                visible: root.showFt
                width: root.gridW; height: 16 * root.u
                FrameGraph { anchors.fill: parent; anchors.margins: 2 * root.u; values: root.stat ? root.stat.ft : []; color: root.fpsColor; lineWidth: Math.max(1, root.u * 0.7) }
            }
            Row {
                visible: root.showC
                HudTile { u: root.u; cols: 29; rows: 16; value: root.n(root.hw.cpuUse); unit: "%"; accent: root.cpuColor }
                HudTile { u: root.u; cols: 29; rows: 16; value: root.n(root.hw.cpuTemp); unit: "°C"; accent: root.cpuColor }
                HudTile { visible: root.cpuWatts; u: root.u; cols: 29; rows: 16; value: root.n(root.hw.cpuPower); unit: "W"; accent: root.cpuColor }
                HudTile { u: root.u; cols: root.cpuWatts ? 82 : 111; rows: 16; value: root.cpuName + " "; accent: root.cpuColor; valueColor: root.cpuColor; align: Text.AlignRight; rightLine: false }
            }
            Row {
                visible: root.showN
                HudTile { u: root.u; cols: 40; rows: 16; value: root.ms(root.net.ping); unit: "ms"; accent: root.gpuColor; valueColor: root.netColor }
                HudTile { u: root.u; cols: 40; rows: 16; value: root.ms(root.net.jitter); unit: "±ms"; accent: root.gpuColor }
                HudTile { u: root.u; cols: 36; rows: 16; value: root.net.loss >= 0 ? String(root.net.loss) : "–"; unit: "%"; accent: root.gpuColor; valueColor: root.net.loss > 0 ? Theme.deskColors.m3error : root.textColor }
                HudTile { u: root.u; cols: 53; rows: 16; value: "PING " + (GameHud.netHost || "–") + " "; size: 80; bold: false; accent: root.gpuColor; align: Text.AlignRight; rightLine: false }
            }
            Text {
                id: gameText
                visible: root.has("game") && root.game !== ""
                width: root.gridW
                leftPadding: 2 * root.u; topPadding: 2 * root.u
                textFormat: Text.PlainText
                elide: Text.ElideRight
                text: root.game
                color: root.textColor
                font.family: Theme.fontFamily
                font.pixelSize: 9 * root.u * 0.8
                style: Text.Outline
                styleColor: Qt.alpha("#000000", 0.75)
            }
        }
    }

    Item {
        id: stripBox
        visible: root.strip
        x: root.pad; y: root.pad
        width: stripRow.width; height: 18 * root.u
        Rectangle {
            anchors.fill: parent
            color: "transparent"
            radius: root.r
            border.width: root.lw; border.color: root.gpuColor
        }
        Row {
            id: stripRow
            Repeater {
                model: root.strip ? JSON.parse(root.blocksKey) : []
                Row {
                    id: grp
                    required property string modelData
                    required property int index
                    readonly property bool last: index === root.cfg.blocks.length - 1
                    HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 42; value: root.fpsText; unit: "FPS"; size: 130; accent: root.gpuColor; valueColor: root.fpsColor }
                    HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 34; value: root.stat ? root.n(root.stat.avg) : "–"; unit: "AVG"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 30; value: root.stat ? root.n(root.stat.low1) : "–"; unit: "1%"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 34; value: root.stat ? root.n(root.stat.low01) : "–"; unit: "0.1%"; accent: root.gpuColor; rightLine: !grp.last }
                    HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 52; value: " " + root.gpuName; size: 110; accent: root.gpuColor; valueColor: root.gpuColor; align: Text.AlignLeft }
                    HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 28; value: root.n(root.hw.gpuUse); unit: "%"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 34; value: root.n(root.hw.gpuTemp); unit: "°C"; accent: root.gpuColor; rightLine: root.hw.gpuPower >= 0 || !grp.last }
                    HudTile { visible: grp.modelData === "gpu" && root.hw.gpuPower >= 0; u: root.u; cols: 30; value: root.n(root.hw.gpuPower); unit: "W"; accent: root.gpuColor; rightLine: !grp.last }
                    HudTile { visible: grp.modelData === "vram"; u: root.u; cols: 66; value: root.t.vram || "–"; unit: "VRAM"; size: 80; bold: false; accent: root.gpuColor; rightLine: !grp.last }
                    HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 28; value: root.n(root.hw.cpuUse); unit: "%"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 34; value: root.n(root.hw.cpuTemp); unit: "°C"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "cpu" && root.cpuWatts; u: root.u; cols: 30; value: root.n(root.hw.cpuPower); unit: "W"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 62; value: root.cpuName + " "; accent: root.gpuColor; valueColor: root.cpuColor; align: Text.AlignRight; rightLine: !grp.last }
                    HudTile { visible: grp.modelData === "ram"; u: root.u; cols: 66; value: root.t.ram || "–"; unit: "RAM"; size: 80; bold: false; accent: root.gpuColor; rightLine: !grp.last }
                    Item {
                        visible: grp.modelData === "frametime"
                        width: 70 * root.u; height: 18 * root.u
                        FrameGraph { anchors.fill: parent; anchors.margins: 2 * root.u; values: root.stat ? root.stat.ft : []; color: root.fpsColor; lineWidth: Math.max(1, root.u * 0.7) }
                        Rectangle { visible: !grp.last; x: parent.width - root.lw; width: root.lw; height: parent.height; color: root.gpuColor }
                    }
                    HudTile { visible: grp.modelData === "net"; u: root.u; cols: 40; value: root.ms(root.net.ping); unit: "ms"; accent: root.gpuColor; valueColor: root.netColor }
                    HudTile { visible: grp.modelData === "net"; u: root.u; cols: 40; value: root.ms(root.net.jitter); unit: "±ms"; accent: root.gpuColor }
                    HudTile { visible: grp.modelData === "net"; u: root.u; cols: 34; value: root.net.loss >= 0 ? String(root.net.loss) : "–"; unit: "%"; accent: root.gpuColor; valueColor: root.net.loss > 0 ? Theme.deskColors.m3error : root.textColor; rightLine: !grp.last }
                    HudTile { visible: grp.modelData === "game" && root.game !== ""; u: root.u; cols: 80; value: root.game; size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor; rightLine: !grp.last }
                }
            }
        }
    }
}
