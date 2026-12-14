import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/bolt.js" as Bolt

// Under the player: lyrics, or the 10-band system equaliser with presets.
ColumnLayout {
    id: win
    property bool open: true             // the hosting panel is shown
    property string tab: "eq"
    property real lyricsHeight: 300
    property real bandLabelH: 16          // the band labels' height (the bolt finds the knobs above them)
    readonly property var bandLabels: ["31", "63", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"]
    spacing: Theme.spacing.large

    // A lightning bolt through the band knobs: when the tab is opened and when a preset is picked.
    function strike(): void { if (!Theme.calm) { bolt.seed = Math.floor(Math.random() * 1e9); boltAnim.restart(); } }
    onTabChanged: if (tab === "eq") Qt.callLater(strike)
    readonly property bool shown: open && visible
    onShownChanged: if (shown && tab === "eq") Qt.callLater(strike)

    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        Chip { text: I18n.tr("Lời bài hát"); icon: "lyrics"; selected: win.tab === "lyrics"; onClicked: win.tab = "lyrics" }
        Chip { text: I18n.tr("Bộ cân bằng âm"); icon: "equalizer"; selected: win.tab === "eq"; onClicked: win.tab = "eq" }
    }
    LyricsView {
        visible: win.tab === "lyrics"
        active: win.open
        Layout.fillWidth: true
        Layout.preferredHeight: win.lyricsHeight
    }

    // Equaliser
    RowLayout {
        visible: win.tab === "eq"
        Layout.fillWidth: true
        StyledText { text: I18n.tr("Bộ cân bằng âm"); font.weight: Font.Bold; color: Theme.colors.m3primary }
        StyledRect {
            visible: Equalizer.enabled
            implicitWidth: presetName.implicitWidth + Theme.padding.normal * 2
            implicitHeight: 22
            radius: 11
            color: Theme.tint(Theme.colors.m3secondaryContainer)
            StyledText { id: presetName; anchors.centerIn: parent; text: Equalizer.preset === "Custom" ? I18n.tr("Tuỳ chỉnh") : Equalizer.preset; size: "small"; color: Theme.colors.m3onSecondaryContainer }
        }
        Item { Layout.fillWidth: true }
        StyledSwitch { checked: Equalizer.enabled; onToggled: Equalizer.setEnabled(checked) }
    }
    Item {
        id: bandsBox
        visible: win.tab === "eq"
        Layout.fillWidth: true
        Layout.preferredHeight: 150
    Row {
        id: bandsRow
        anchors.fill: parent
        Repeater {
            model: Equalizer.bands.length
            Item {
                id: band
                required property int index
                width: bandsRow.width / Equalizer.bands.length
                height: bandsRow.height
                VSlider {
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.top: parent.top
                    anchors.bottom: bandLabel.top
                    anchors.bottomMargin: 8
                    enabled: Equalizer.enabled
                    value: Equalizer.gains[band.index] ?? 0
                    onMoved: v => Equalizer.setGain(band.index, v)
                }
                StyledText {
                    id: bandLabel
                    anchors.bottom: parent.bottom
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: win.bandLabels[band.index]
                    Component.onCompleted: win.bandLabelH = height
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                }
            }
        }
    }
    // the bolt, over the sliders (drawn only while it runs)
    Canvas {
        id: bolt
        anchors.fill: parent
        anchors.margins: -12
        z: 10
        property real t: 0            // how far the front has run (0..1)
        property real glow: 0         // the flash fading out after it has run
        property int seed: 1
        visible: t > 0 || glow > 0
        onTChanged: requestPaint()
        onGlowChanged: requestPaint()
        renderStrategy: Canvas.Cooperative
        // the knob centres (VSlider: 16 px knob, 8 px above the band's label)
        function knobs(): var {
            const n = Equalizer.bands.length, w = bandsRow.width / Math.max(1, n);
            const sliderH = bandsRow.height - 8 - (win.bandLabelH || 16);
            return Array.from({ length: n }, (_, i) => {
                const g = Equalizer.gains[i] ?? 0, frac = (g + 12) / 24;
                return [12 + (i + 0.5) * w, 12 + (1 - frac) * Math.max(1, sliderH - 16) + 8];
            });
        }
        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            if (t <= 0 && glow <= 0) return;
            const nodes = knobs();
            // flickers: a fresh jag a few times along the run
            const path = Bolt.partial(Bolt.boltPath(nodes, seed + Math.floor(t * 6), 7, 5), t);
            const a = t < 1 ? 1 : glow;
            const line = (w, col, alpha) => {
                ctx.beginPath();
                path.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
                ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.lineCap = "round";
                ctx.strokeStyle = Qt.alpha(col, alpha); ctx.stroke();
            };
            line(9, Theme.colors.m3primary, 0.18 * a);
            line(4, Theme.colors.m3primary, 0.45 * a);
            line(1.6, Qt.lighter(Theme.colors.m3primary, 1.7), 0.95 * a);
            // the knobs the bolt has reached light up
            const head = path[path.length - 1];
            nodes.forEach(p => {
                if (p[0] > head[0] + 0.5) return;
                ctx.beginPath(); ctx.arc(p[0], p[1], 11, 0, Math.PI * 2);
                ctx.fillStyle = Qt.alpha(Theme.colors.m3primary, 0.35 * a); ctx.fill();
            });
        }
        SequentialAnimation {
            id: boltAnim
            PropertyAction { target: bolt; property: "glow"; value: 1 }
            NumberAnimation { target: bolt; property: "t"; from: 0; to: 1; duration: Math.round(650 * Theme.animScale); easing.type: Easing.InOutQuad }
            NumberAnimation { target: bolt; property: "glow"; from: 1; to: 0; duration: Math.round(450 * Theme.animScale); easing.type: Easing.OutCubic }
            PropertyAction { target: bolt; property: "t"; value: 0 }
        }
    }
    }
    GridLayout {
        visible: win.tab === "eq"
        Layout.fillWidth: true
        columns: 4
        rowSpacing: Theme.spacing.small
        columnSpacing: Theme.spacing.small
        Repeater {
            model: Equalizer.presets
            StyledRect {
                required property string modelData
                readonly property bool sel: Equalizer.enabled && Equalizer.preset === modelData
                Layout.fillWidth: true
                implicitHeight: 30
                radius: Theme.rounding.full
                color: sel ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHighest)
                opacity: Equalizer.enabled ? 1 : 0.5
                StyledText { anchors.centerIn: parent; text: parent.modelData; size: "small"; font.weight: parent.sel ? Font.Bold : Font.Normal; color: parent.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
                StateLayer {
                    radius: parent.radius
                    onActivated: { Sounds.play("tick"); if (!Equalizer.enabled) Equalizer.setEnabled(true); Equalizer.applyPreset(parent.modelData); Qt.callLater(win.strike); }
                }
            }
        }
    }
    StyledText {
        visible: win.tab === "eq"
        Layout.fillWidth: true
        text: I18n.tr("Equalizer áp dụng cho toàn hệ thống (sink \"Equalizer (sell)\" của PipeWire).")
        size: "small"
        color: Theme.colors.m3outline
        wrapMode: Text.Wrap
    }
}
