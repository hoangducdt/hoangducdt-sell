import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../widgets"
import "../../sddm/hoangducdt/layout.js" as LL
import "../../lib/widgets.js" as W

// Full-screen editor for the login + lock widgets (one layout: sddm/hoangducdt/layout.js), laid
// over the lock preview at real size: drag a widget to move it, click it for its options (panel on
// the far side of the screen), add widgets from the top bar. The lock screen follows at once; the
// login screen on Apply (Settings → Đăng nhập).
Item {
    id: ed

    required property var surface              // the LockSurface underneath (rectOf, geomRev)
    signal done()

    readonly property var saved: LL.normalize(LoginTheme.opts.layout ?? LL.fromLegacy(LoginTheme.opts))
    property var draft: null                  // while dragging
    readonly property var lay: draft ?? saved
    property string sel: ""
    readonly property var selW: LL.find(lay, sel)
    function nameOf(type: string): string { return I18n.tr(LL.labelOf(type)) + (LL.lockOnly(type) ? " · " + I18n.tr("chỉ màn khoá") : ""); }
    // options: the desktop schema for desktop widgets, the login screen's own for the rest
    function fieldsOf(type: string): var {
        if (!LL.isDesk(type)) return LL.SCHEMA[type]?.fields ?? [];
        return (W.TYPES[type]?.schema ?? []).filter(f => f.kind !== "rows" && !f.source);
    }
    function iconOf(type: string): string { return LL.SCHEMA[type]?.icon ?? W.TYPES[type]?.icon ?? "widgets"; }
    function save(l: var): void { LoginTheme.set("layout", LL.normalize(l)); }
    function patch(id: string, p: var): void { save({ widgets: lay.widgets.map(w => w.id === id ? Object.assign({}, w, p) : w) }); }

    // click on empty space: deselect
    MouseArea { anchors.fill: parent; onClicked: ed.sel = "" }

    // a handle over each widget
    Repeater {
        model: JSON.parse(LL.idsKey(ed.saved))
        Rectangle {
            id: h
            required property string modelData
            readonly property var w: LL.find(ed.lay, modelData) ?? { id: modelData, type: "text", x: 0.5, y: 0.5 }
            readonly property rect r: ed.surface.geomRev >= 0 ? ed.surface.rectOf(w.id) : Qt.rect(0, 0, 0, 0)
            x: r.x - 6; y: r.y - 6
            width: r.width + 12; height: r.height + 12
            radius: 10
            color: ed.sel === w.id ? Qt.alpha(Theme.colors.m3primary, 0.08) : "transparent"
            border.width: ed.sel === w.id ? 2 : 1
            border.color: ed.sel === w.id ? Theme.colors.m3primary : Qt.alpha("white", hov.hovered ? 0.7 : 0.3)
            HoverHandler { id: hov; cursorShape: Qt.OpenHandCursor }
            TapHandler { onTapped: { ed.forceActiveFocus(); ed.sel = h.w.id; } }
            DragHandler {
                target: null
                cursorShape: Qt.ClosedHandCursor
                property real x0: 0
                property real y0: 0
                onActiveChanged: {
                    if (active) { ed.forceActiveFocus(); ed.sel = h.w.id; x0 = h.w.x; y0 = h.w.y; }
                    else if (ed.draft) { ed.save(ed.draft); ed.draft = null; }
                }
                onTranslationChanged: if (active) {
                    const nx = Math.max(0, Math.min(1, x0 + translation.x / ed.width));
                    const ny = Math.max(0, Math.min(1, y0 + translation.y / ed.height));
                    ed.draft = { widgets: ed.saved.widgets.map(o => o.id === h.w.id ? Object.assign({}, o, { x: nx, y: ny }) : o) };
                }
            }
            // bottom-right corner: drag to resize (a desktop widget's box, the others' scale)
            Rectangle {
                visible: ed.sel === h.w.id
                width: 18; height: 18; radius: 9
                anchors.right: parent.right; anchors.bottom: parent.bottom
                anchors.rightMargin: -9; anchors.bottomMargin: -9
                color: Theme.colors.m3primary
                border.width: 2; border.color: Theme.colors.m3onPrimary
                HoverHandler { cursorShape: Qt.SizeFDiagCursor }
                DragHandler {
                    target: null
                    cursorShape: Qt.SizeFDiagCursor
                    property var start: null
                    onActiveChanged: {
                        if (active) start = { w: h.w.w ?? 0, h: h.w.h ?? 0, s: h.w.scale ?? 1, box: { x: h.r.x, y: h.r.y, width: h.r.width, height: h.r.height } };
                        else if (ed.draft) { ed.save(ed.draft); ed.draft = null; }
                    }
                    onTranslationChanged: if (active && start) {
                        // (the top-left stays put, as on the desktop)
                        const p = LL.isDesk(h.w.type)
                            ? { w: start.w + translation.x / ed.width, h: start.h + translation.y / ed.height }
                            : { scale: start.s * Math.max(0.2, (start.box.width + translation.x) / Math.max(1, start.box.width)) };
                        ed.draft = LL.resizeFrom(ed.saved, h.w.id, p, start.box, ed.width, ed.height);
                    }
                }
            }
            Rectangle {
                anchors.bottom: parent.top; anchors.bottomMargin: 4; anchors.left: parent.left
                width: lbl.implicitWidth + 14; height: 22; radius: 6
                color: ed.sel === h.w.id ? Theme.colors.m3primary : Qt.alpha("#000000", 0.55)
                StyledText { id: lbl; anchors.centerIn: parent; text: ed.nameOf(h.w.type); size: "small"; color: ed.sel === h.w.id ? Theme.colors.m3onPrimary : "white" }
            }
        }
    }

    // top bar: add widgets, reset, done
    StyledRect {
        id: bar
        anchors.top: parent.top; anchors.topMargin: 20
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width - 40, barRow.implicitWidth + 24)
        height: barRow.implicitHeight + 16
        radius: Theme.rounding.full
        color: Theme.colors.m3surfaceContainer
        border.width: 1
        border.color: Theme.colors.m3outlineVariant
        RowLayout {
            id: barRow
            anchors.centerIn: parent
            spacing: Theme.spacing.small
            MaterialIcon { icon: "edit"; color: Theme.colors.m3primary }
            StyledText { text: I18n.tr("Chỉnh widget đăng nhập / khoá"); font.weight: Font.DemiBold; Layout.rightMargin: 8 }
            Repeater {
                model: LL.addable(ed.lay)
                Chip {
                    required property string modelData
                    text: ed.nameOf(modelData); icon: "add"
                    onClicked: {
                        const before = ed.lay.widgets.map(w => w.id);
                        const n = LL.add(ed.lay, modelData);
                        ed.save(n);
                        ed.sel = n.widgets.find(w => before.indexOf(w.id) < 0)?.id ?? ed.sel;
                    }
                }
            }
            Chip { text: I18n.tr("Đặt lại"); icon: "restart_alt"; onClicked: { LoginTheme.set("layout", null); ed.sel = ""; } }
            Chip { text: I18n.tr("Xong"); icon: "check"; selected: true; onClicked: ed.done() }
        }
    }

    // options of the picked widget, on the side away from it
    StyledRect {
        id: panel
        readonly property bool shown: !!ed.selW
        readonly property rect wr: ed.selW && ed.surface.geomRev >= 0 ? ed.surface.rectOf(ed.selW.id) : Qt.rect(0, 0, 0, 0)
        readonly property bool atLeft: wr.x + wr.width / 2 > ed.width / 2
        width: 360
        y: bar.y + bar.height + 16
        height: Math.min(ed.height - y - 20, col.implicitHeight + 32)
        x: !shown ? (atLeft ? -width - 20 : ed.width + 20) : (atLeft ? 20 : ed.width - width - 20)
        Behavior on x { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(240 * Theme.animScale); easing.type: Easing.OutCubic } }
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainer
        border.width: 1
        border.color: Theme.colors.m3outlineVariant
        MouseArea { anchors.fill: parent }
        Flickable {
            id: fl
            anchors.fill: parent
            anchors.margins: 16
            contentHeight: col.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            ColumnLayout {
                id: col
                width: fl.width
                spacing: 4
                RowLayout {
                    Layout.fillWidth: true
                    MaterialIcon { icon: ed.iconOf(ed.selW?.type ?? ""); color: Theme.colors.m3primary }
                    StyledText { Layout.fillWidth: true; text: ed.nameOf(ed.selW?.type ?? ""); font.weight: Font.Bold; size: "larger"; elide: Text.ElideRight }
                    IconButton { visible: LL.removable(ed.selW?.type ?? "card"); icon: "delete"; padding: 4; onClicked: { ed.save(LL.remove(ed.lay, ed.sel)); ed.sel = ""; } }
                    IconButton { icon: "close"; padding: 4; onClicked: ed.sel = "" }
                }
                StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; text: I18n.tr("Kéo góc dưới phải để đổi cỡ"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                // a desktop widget: the very options panel of the desktop widget editor
                WidgetOptions {
                    visible: !!ed.selW && LL.isDesk(ed.selW.type)
                    Layout.fillWidth: true
                    sel: ed.selW && LL.isDesk(ed.selW.type) ? { id: ed.selW.id, type: ed.selW.type, options: ed.selW.opts, opacity: ed.selW.opts?.opacity ?? 1 } : null
                    onOptionSet: (k, v) => ed.save(LL.setOpt(ed.lay, ed.sel, k, v))
                    onRowsSet: r => ed.save(LL.setOpt(ed.lay, ed.sel, "rows", r))
                    onOpacitySet: v => ed.save(LL.setOpt(ed.lay, ed.sel, "opacity", v))
                }
                // size helpers, as in the desktop editor
                Flow {
                    visible: !!ed.selW
                    Layout.fillWidth: true
                    Layout.topMargin: 8
                    spacing: 6
                    Chip {
                        text: I18n.tr("Cỡ mặc định"); icon: "aspect_ratio"
                        onClicked: { const b = ed.surface.rectOf(ed.sel); ed.save(LL.resizeFrom(ed.lay, ed.sel, LL.isDesk(ed.selW.type) ? LL.defaultBox(ed.selW.type) : { scale: 1 }, { x: b.x, y: b.y, width: b.width, height: b.height }, ed.width, ed.height)); }
                    }
                    Chip {
                        visible: ed.selW?.type === "visualiser"
                        text: I18n.tr("Giãn hết ngang"); icon: "width_full"
                        onClicked: ed.save(LL.resize(ed.lay, ed.sel, { w: 1 }))
                    }
                }
                // the login card / buttons / date: their own options
                Repeater {
                    model: ed.selW && !LL.isDesk(ed.selW.type) ? ed.fieldsOf(ed.selW.type) : []
                    ColumnLayout {
                        id: fr
                        required property var modelData
                        readonly property var cur: LL.isDesk(ed.selW?.type ?? "") ? W.opt({ type: ed.selW.type, options: ed.selW.opts }, modelData.key) : ed.selW?.opts?.[modelData.key]
                        function setV(v: var): void { ed.save(LL.setOpt(ed.lay, ed.sel, fr.modelData.key, v)); }
                        Layout.fillWidth: true
                        spacing: 4
                        RowLayout {
                            Layout.fillWidth: true
                            Layout.topMargin: 8
                            StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; text: I18n.tr(fr.modelData.label); size: "small"; font.weight: Font.DemiBold }
                            StyledSwitch { visible: fr.modelData.kind === "toggle"; checked: fr.cur === true; onToggled: fr.setV(checked) }
                        }
                        Flow {
                            visible: fr.modelData.kind === "choice"
                            Layout.fillWidth: true
                            spacing: 6
                            Repeater {
                                model: fr.modelData.kind === "choice" ? fr.modelData.choices : []
                                Chip {
                                    required property var modelData
                                    text: I18n.tr(modelData.label)
                                    selected: fr.cur === modelData.value
                                    onClicked: fr.setV(modelData.value)
                                }
                            }
                        }
                        ValueSlider {
                            visible: fr.modelData.kind === "slider"
                            Layout.fillWidth: true
                            from: fr.modelData.from ?? 0; to: fr.modelData.to ?? 100; stepSize: fr.modelData.step ?? 1
                            value: typeof fr.cur === "number" ? fr.cur : 0
                            onMoved: v => fr.setV(Math.round(v))
                        }
                        TextBox { visible: fr.modelData.kind === "text"; boxWidth: 320; text: typeof fr.cur === "string" ? fr.cur : ""; onCommitted: t => fr.setV(t) }
                    }
                }
            }
        }
    }
}
