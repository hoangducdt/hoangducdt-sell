import QtQuick
import qs.theme
import qs.services
import "../../lib/gamehud.js" as H

// One block of the Game HUD (lib/gamehud.js BLOCKS): fps, frametime, gpu, cpu, ram, vram, game.
// Panel (compact: false) stacks them; Strip (compact: true) lines them up. A block with nothing to
// show (no game yet, a value the machine doesn't give) takes no room.
Item {
    id: root
    property string kind: ""
    property var t: H.texts(null, null)
    property var stat: null
    property var cfg: GameHud.cfg
    property bool compact: false
    property real s: 1
    property string game: ""

    readonly property color gpuColor: cfg.gpuColor !== "" ? cfg.gpuColor : Theme.colors.m3primary
    readonly property color cpuColor: cfg.cpuColor !== "" ? cfg.cpuColor : Theme.colors.m3tertiary
    readonly property color fpsColor: {
        const l = H.level(stat ? stat.fps : 0, cfg.thresholds);
        return l === "low" ? Theme.colors.m3error : l === "mid" ? Theme.colors.m3tertiary : Theme.colors.m3primary;
    }
    readonly property bool has: {
        switch (kind) {
        case "fps": case "frametime": return stat !== null;
        case "gpu": return t.gpu.use !== "" || t.gpu.temp !== "" || t.gpu.power !== "";
        case "cpu": return t.cpu.use !== "" || t.cpu.temp !== "" || t.cpu.power !== "";
        case "ram": return t.ram !== "";
        case "vram": return t.vram !== "";
        case "game": return game !== "";
        }
        return false;
    }
    visible: has
    implicitWidth: has && loader.item ? loader.item.implicitWidth : 0
    implicitHeight: has && loader.item ? loader.item.implicitHeight : 0

    Loader {
        id: loader
        active: root.has
        sourceComponent: ({ fps: fpsC, frametime: graphC, gpu: gpuC, cpu: cpuC, ram: ramC, vram: vramC, game: gameC })[root.kind] ?? null
    }

    Component {
        id: fpsC
        Column {
            spacing: 2 * root.s
            Row {
                spacing: 6 * root.s
                Text {
                    textFormat: Text.PlainText
                    text: root.t.fps
                    color: root.fpsColor
                    font.family: Theme.monoFamily
                    font.pixelSize: (root.compact ? 20 : 36) * root.s
                    font.weight: Font.Bold
                }
                Column {
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 4 * root.s
                    Text { textFormat: Text.PlainText; text: "FPS"; color: root.fpsColor; font.family: Theme.fontFamily; font.pixelSize: 12 * root.s; font.weight: Font.Bold }
                    Text { textFormat: Text.PlainText; visible: !root.compact; text: root.t.ms + " ms"; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily; font.pixelSize: 11 * root.s }
                }
            }
            Row {
                visible: !root.compact
                spacing: 10 * root.s
                Repeater {
                    model: [["AVG", root.t.avg], ["1%", root.t.low1], ["0.1%", root.t.low01]]
                    Row {
                        required property var modelData
                        spacing: 3 * root.s
                        Text { textFormat: Text.PlainText; anchors.baseline: v.baseline; text: modelData[0]; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.fontFamily; font.pixelSize: 10 * root.s }
                        Text { id: v; textFormat: Text.PlainText; text: modelData[1]; color: Theme.colors.m3onSurface; font.family: Theme.monoFamily; font.pixelSize: 14 * root.s; font.weight: Font.DemiBold }
                    }
                }
            }
        }
    }
    Component {
        id: graphC
        FrameGraph {
            implicitWidth: (root.compact ? 80 : 210) * root.s
            implicitHeight: (root.compact ? 20 : 34) * root.s
            values: root.stat ? root.stat.ft : []
            color: root.fpsColor
            lineWidth: 1.5 * root.s
        }
    }
    Component { id: gpuC; HudGroup { s: root.s; compact: root.compact; label: root.t.gpu.name; accent: root.gpuColor; cells: [root.t.gpu.use, root.t.gpu.temp, root.t.gpu.power] } }
    Component { id: cpuC; HudGroup { s: root.s; compact: root.compact; label: root.t.cpu.name; accent: root.cpuColor; cells: [root.t.cpu.use, root.t.cpu.temp, root.t.cpu.power] } }
    Component { id: vramC; HudGroup { s: root.s; compact: root.compact; label: "VRAM"; accent: root.gpuColor; cells: [root.t.vram] } }
    Component { id: ramC; HudGroup { s: root.s; compact: root.compact; label: "RAM"; accent: root.cpuColor; cells: [root.t.ram] } }
    Component {
        id: gameC
        Text {
            textFormat: Text.PlainText
            text: root.game
            width: Math.min(implicitWidth, 240 * root.s)
            elide: Text.ElideRight
            color: Theme.colors.m3onSurfaceVariant
            font.family: Theme.fontFamily
            font.pixelSize: 12 * root.s
        }
    }
}
