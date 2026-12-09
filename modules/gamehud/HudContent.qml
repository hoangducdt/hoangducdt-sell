import QtQuick
import qs.theme
import qs.services
import "../../lib/gamehud.js" as H

// The Game HUD's card: the blocks in the order Settings gives, stacked (Panel) or in a row (Strip).
// Also the live preview in Settings (fed sample numbers there).
Rectangle {
    id: root
    property var cfg: GameHud.cfg
    property var stat: GameHud.stat
    property var hw: GameHud.hw
    property string game: ""
    readonly property real s: cfg.scale
    readonly property bool strip: cfg.style === "strip"
    readonly property var t: H.texts(stat, hw)

    implicitWidth: (strip ? row.implicitWidth : col.implicitWidth) + 2 * pad
    implicitHeight: (strip ? row.implicitHeight : col.implicitHeight) + 2 * pad
    readonly property real pad: (strip ? 6 : 10) * s
    radius: Theme.rounding.normal * s
    color: Qt.alpha(Theme.colors.m3surface, cfg.opacity)

    Column {
        id: col
        visible: !root.strip
        x: root.pad; y: root.pad
        spacing: 6 * root.s
        Repeater {
            model: root.strip ? [] : root.cfg.blocks
            HudBlock { required property string modelData; kind: modelData; t: root.t; stat: root.stat; cfg: root.cfg; s: root.s; game: root.game }
        }
    }
    Row {
        id: row
        visible: root.strip
        x: root.pad; y: root.pad
        spacing: 14 * root.s
        Repeater {
            model: root.strip ? root.cfg.blocks : []
            HudBlock { required property string modelData; anchors.verticalCenter: parent.verticalCenter; kind: modelData; t: root.t; stat: root.stat; cfg: root.cfg; s: root.s; compact: true; game: root.game }
        }
    }
}
