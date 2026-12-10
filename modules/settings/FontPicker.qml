import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import qs.theme
import qs.services
import qs.components
import "../../lib/syslook.js" as LK

// Visual font chooser: search + a grid of samples, each drawn in its own font.
// value: family name or "system"; mono: only monospace-looking families.
ColumnLayout {
    id: root
    property string value: "system"
    property bool mono: false
    property bool allowSystem: true     // first tile "Theo hệ thống" (off for the GTK fonts themselves)
    property string query: ""
    signal picked(string family)

    readonly property var all: {
        let l = LK.usableFonts(Qt.fontFamilies(), SysLook.bitmapFonts);
        if (mono) l = l.filter(f => /mono|code|nerd|consol|courier|terminal|hack|iosevka|fira|jetbrains|cascadia|source code/i.test(f));
        return (allowSystem ? ["system"] : []).concat(l);
    }
    readonly property var shown: {
        const q = query.trim().toLowerCase();
        const l = q ? all.filter(f => f.toLowerCase().includes(q)) : all;
        // keep the current choice visible at the top of an unfiltered list
        if (q || value === "system" || l.indexOf(value) < 0) return l;
        const head = allowSystem ? [l[0], value] : [value];
        return head.concat(l.filter(f => head.indexOf(f) < 0));
    }

    spacing: Theme.spacing.small
    Layout.fillWidth: true

    RowLayout {
        Layout.fillWidth: true
        TextBox { id: q; boxWidth: 260; placeholder: I18n.tr("Tìm font… (") + (root.all.length - 1) + " font)"; onCommitted: t => root.query = t }
        Connections { target: q; function onTextChanged() { root.query = q.text; } }
        StyledText { text: I18n.tr("Đang dùng: ") + (root.value === "system" ? I18n.tr("theo hệ thống") : root.value); size: "small"; color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true; elide: Text.ElideRight }
    }
    GridView {
        id: grid
        Layout.fillWidth: true
        Layout.preferredHeight: 3 * cellHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        cellWidth: width / Math.max(1, Math.floor(width / 190))
        cellHeight: 78
        model: root.shown
        delegate: StyledRect {
            id: tile
            required property string modelData
            readonly property bool sel: root.value === modelData
            readonly property string fam: modelData === "system" ? (root.mono ? Theme.systemMono : Theme.systemFont) : modelData
            width: grid.cellWidth - 6
            height: grid.cellHeight - 6
            radius: Theme.rounding.normal
            color: sel ? Qt.alpha(Theme.colors.m3primary, 0.14) : Theme.tint(Theme.colors.m3surfaceContainerHighest)
            border.width: sel ? 2 : 1
            border.color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3outlineVariant, 0.5)
            Text { textFormat: Text.PlainText;
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: 10
                text: root.mono ? "0Oo {}[] => 123" : I18n.tr("Aa Ăâ Đđ 123")
                font.family: tile.fam
                font.pixelSize: 20
                color: Theme.colors.m3onSurface
                elide: Text.ElideRight
            }
            StyledText {
                anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                anchors.margins: 8
                text: tile.modelData === "system" ? I18n.tr("Theo hệ thống (") + tile.fam + ")" : tile.modelData
                size: "small"
                font.weight: tile.sel ? Font.Bold : Font.Normal
                color: tile.sel ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                elide: Text.ElideRight
            }
            StateLayer { radius: tile.radius; onActivated: { Sounds.play("tick"); root.picked(tile.modelData); } }
        }
        ScrollBar.vertical: ScrollBar { contentItem: Rectangle { implicitWidth: 4; radius: 2; color: Qt.alpha(Theme.colors.m3onSurface, 0.35) } background: null }
    }
}
