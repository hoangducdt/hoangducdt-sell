import QtQuick
import qs.theme
import qs.services
import "../../lib/gamehud.js" as H

// The Game HUD, laid out as the sample overlay (RTSS layout the user gave, docs/5.72-game-hud.md):
// boxes with thin coloured outlines on the game itself — no panel behind them unless Settings asks
// for one. Panel: the sample's grid, sizes and places in its units (169 × 78):
//   [ GPU model | load % | temp °C | power W ]
//   [ FPS (large) | VRAM                     ]
//   [             | AVG  | 1 %  | 0.1 %      ]
//   [             | RAM                      ]
//   [ load % | temp °C | power W | CPU model ]
// Strip: the same boxes in one row, in the order of the blocks. Also the preview in Settings.
Item {
    id: root
    property var cfg: GameHud.cfg
    property var stat: GameHud.stat
    property var hw: GameHud.hw
    property string game: ""
    readonly property real u: 2 * cfg.scale
    readonly property bool strip: cfg.style === "strip"
    readonly property var t: H.texts(stat, hw)
    function has(b: string): bool { return cfg.blocks.indexOf(b) >= 0; }
    function n(v: real): string { return v >= 0 ? String(Math.round(v)) : "–"; }
    readonly property string fpsText: stat ? n(stat.fps) : "–"

    readonly property color gpuColor: cfg.gpuColor !== "" ? cfg.gpuColor : Theme.colors.m3primary
    readonly property color cpuColor: cfg.cpuColor !== "" ? cfg.cpuColor : Theme.colors.m3tertiary
    readonly property color textColor: Theme.deskColors.m3onSurface
    readonly property color fpsColor: {
        const l = H.level(stat ? stat.fps : 1e9, cfg.thresholds);
        return l === "low" ? Theme.deskColors.m3error : l === "mid" ? Theme.deskColors.m3tertiary : textColor;
    }
    readonly property string cpuName: H.shortCpu(hw.cpuName ?? "")

    readonly property real pad: cfg.opacity > 0 ? 3 * u : 0
    implicitWidth: (strip ? stripRow.width : grid.width) + 2 * pad
    implicitHeight: (strip ? stripRow.height : grid.height) + 2 * pad

    // a panel behind the boxes only when asked (Settings: Độ đục nền > 0) — by default the game shows through
    Rectangle {
        anchors.fill: parent
        visible: root.cfg.opacity > 0
        radius: Theme.rounding.small * root.cfg.scale
        color: Qt.alpha(Theme.colors.m3surface, root.cfg.opacity)
    }

    // ── the sample's grid ──
    Column {
        id: grid
        visible: !root.strip
        x: root.pad; y: root.pad
        spacing: -root.u
        Row {
            visible: root.has("gpu")
            spacing: -root.u
            HudTile { u: root.u; cols: 71; value: " " + root.t.gpu.name; size: 150; accent: root.gpuColor; valueColor: root.gpuColor; align: Text.AlignLeft }
            HudTile { u: root.u; cols: 30; value: root.n(root.hw.gpuUse); unit: "%"; accent: root.gpuColor }
            HudTile { u: root.u; cols: 41; value: root.n(root.hw.gpuTemp); unit: "°C"; accent: root.gpuColor }
            HudTile { u: root.u; cols: 30; value: root.n(root.hw.gpuPower); unit: "W"; accent: root.gpuColor }
        }
        Row {
            visible: root.has("fps") || root.has("vram") || root.has("ram")
            spacing: -root.u
            HudTile {
                visible: root.has("fps")
                u: root.u; cols: 57; rows: Math.max(45, rightCol.height / root.u)
                value: root.fpsText; unit: "FPS"; size: 250
                accent: Qt.alpha(Qt.lighter(root.gpuColor, 1.35), 0.55); valueColor: root.fpsColor
            }
            Column {
                id: rightCol
                spacing: -root.u
                HudTile { visible: root.has("vram"); u: root.u; cols: 113; rows: 12; value: "VRAM: " + (root.t.vram || "–"); size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor }
                Row {
                    visible: root.has("fps")
                    spacing: -root.u
                    HudTile { u: root.u; cols: 39; rows: 25; value: root.stat ? root.n(root.stat.avg) : "–"; unit: "AVG"; accent: root.gpuColor }
                    HudTile { u: root.u; cols: 38; rows: 25; value: root.stat ? root.n(root.stat.low1) : "–"; unit: "1%"; accent: root.gpuColor }
                    HudTile { u: root.u; cols: 38; rows: 25; value: root.stat ? root.n(root.stat.low01) : "–"; unit: "0.1%"; accent: root.gpuColor }
                }
                HudTile { visible: root.has("ram"); u: root.u; cols: 113; rows: 10; value: "RAM: " + (root.t.ram || "–"); size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor }
            }
        }
        Row {
            visible: root.has("cpu")
            spacing: -root.u
            HudTile { u: root.u; rows: 16; value: root.n(root.hw.cpuUse); unit: "%"; accent: root.cpuColor }
            HudTile { u: root.u; rows: 16; value: root.n(root.hw.cpuTemp); unit: "°C"; accent: root.cpuColor }
            HudTile { u: root.u; rows: 16; value: root.n(root.hw.cpuPower); unit: "W"; accent: root.cpuColor }
            HudTile { u: root.u; cols: 82; rows: 16; value: root.cpuName + " "; accent: root.cpuColor; valueColor: root.cpuColor; align: Text.AlignRight }
        }
        Item {
            visible: root.has("frametime")
            width: 169 * root.u; height: 16 * root.u
            Rectangle { anchors.fill: parent; color: "transparent"; radius: Math.min(3 * root.u / 2, 4); border.width: Math.max(1, Math.round(root.u / 2)); border.color: root.gpuColor }
            FrameGraph { anchors.fill: parent; anchors.margins: 2 * root.u; values: root.stat ? root.stat.ft : []; color: root.fpsColor; lineWidth: Math.max(1, root.u * 0.7) }
        }
        Text {
            visible: root.has("game") && root.game !== ""
            width: 169 * root.u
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

    // ── one row, in the blocks' order ──
    Row {
        id: stripRow
        visible: root.strip
        x: root.pad; y: root.pad
        spacing: -root.u
        Repeater {
            model: root.strip ? root.cfg.blocks : []
            Row {
                id: grp
                required property string modelData
                spacing: -root.u
                HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 42; value: root.fpsText; unit: "FPS"; size: 130; accent: Qt.alpha(Qt.lighter(root.gpuColor, 1.35), 0.55); valueColor: root.fpsColor }
                HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 34; value: root.stat ? root.n(root.stat.avg) : "–"; unit: "AVG"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 30; value: root.stat ? root.n(root.stat.low1) : "–"; unit: "1%"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "fps"; u: root.u; cols: 34; value: root.stat ? root.n(root.stat.low01) : "–"; unit: "0.1%"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 52; value: " " + root.t.gpu.name; size: 110; accent: root.gpuColor; valueColor: root.gpuColor; align: Text.AlignLeft }
                HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 28; value: root.n(root.hw.gpuUse); unit: "%"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 34; value: root.n(root.hw.gpuTemp); unit: "°C"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "gpu"; u: root.u; cols: 30; value: root.n(root.hw.gpuPower); unit: "W"; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "vram"; u: root.u; cols: 66; value: root.t.vram || "–"; unit: "VRAM"; size: 80; bold: false; accent: root.gpuColor }
                HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 28; value: root.n(root.hw.cpuUse); unit: "%"; accent: root.cpuColor }
                HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 34; value: root.n(root.hw.cpuTemp); unit: "°C"; accent: root.cpuColor }
                HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 30; value: root.n(root.hw.cpuPower); unit: "W"; accent: root.cpuColor }
                HudTile { visible: grp.modelData === "cpu"; u: root.u; cols: 62; value: root.cpuName + " "; accent: root.cpuColor; valueColor: root.cpuColor; align: Text.AlignRight }
                HudTile { visible: grp.modelData === "ram"; u: root.u; cols: 66; value: root.t.ram || "–"; unit: "RAM"; size: 80; bold: false; accent: root.gpuColor }
                Item {
                    visible: grp.modelData === "frametime"
                    width: 70 * root.u; height: 18 * root.u
                    Rectangle { anchors.fill: parent; color: "transparent"; radius: Math.min(3 * root.u / 2, 4); border.width: Math.max(1, Math.round(root.u / 2)); border.color: root.gpuColor }
                    FrameGraph { anchors.fill: parent; anchors.margins: 2 * root.u; values: root.stat ? root.stat.ft : []; color: root.fpsColor; lineWidth: Math.max(1, root.u * 0.7) }
                }
                HudTile { visible: grp.modelData === "game" && root.game !== ""; u: root.u; cols: 80; value: root.game; size: 80; bold: false; align: Text.AlignLeft; accent: root.gpuColor }
            }
        }
    }
}
