import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/widgets.js" as W

// Widget edit mode: an overlay on one screen with a snap grid,
// draggable/resizable proxies over every widget, a picker to add widgets by category and an
// options panel for the selected widget. Esc or "Xong" leaves.
PanelWindow {
    id: win

    readonly property bool open: Widgets.editing
    readonly property var scr: Quickshell.screens.find(s => s.name === Widgets.editScreen) ?? null
    readonly property var ins: Theme.insetsFor(Widgets.editScreen)   // that screen's bar / frame
    readonly property var mine: Widgets.list.filter(w => w.screen === Widgets.editScreen)
    readonly property var sel: Widgets.list.find(w => w.id === Widgets.selected) ?? null
    property bool picker: false
    readonly property int grid: 8

    visible: open && scr !== null
    screen: scr
    color: "transparent"
    WlrLayershell.namespace: "sell-widget-editor"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.picker ? win.picker = false : Widgets.stopEdit() }
    Shortcut { sequence: "Delete"; enabled: win.open && !!win.sel; onActivated: Widgets.remove(Widgets.selected) }

    // Dim + snap grid
    Rectangle { anchors.fill: parent; color: Qt.alpha("#000000", 0.25) }
    Canvas {
        anchors.fill: parent
        opacity: 0.25
        onPaint: {
            const ctx = getContext("2d");
            ctx.fillStyle = "#ffffff";
            for (let x = 0; x < width; x += win.grid * 4)
                for (let y = 0; y < height; y += win.grid * 4) ctx.fillRect(x, y, 1.5, 1.5);
        }
    }
    MouseArea { anchors.fill: parent; onClicked: { Widgets.selected = ""; win.picker = false; } }

    // Proxies
    Repeater {
        model: win.mine
        Item {
            id: px
            required property var modelData
            readonly property var r: Widgets.rectOf(modelData)
            readonly property bool selected: Widgets.selected === modelData.id
            x: r.x; y: r.y; width: r.w; height: r.h

            Rectangle {
                anchors.fill: parent
                radius: Theme.rounding.normal
                color: Qt.alpha(Theme.colors.m3primary, px.selected ? 0.16 : 0.06)
                border.width: px.selected ? 2 : 1
                border.color: px.selected ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.5)
            }
            StyledRect {
                anchors.left: parent.left
                anchors.bottom: parent.top
                anchors.bottomMargin: 4
                implicitWidth: lab.implicitWidth + 16
                implicitHeight: 22
                radius: 11
                color: px.selected ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3surface, 0.85)
                StyledText { id: lab; anchors.centerIn: parent; text: I18n.tr(Widgets.types[px.modelData.type]?.label ?? px.modelData.type) + "  " + Math.round(px.width) + "×" + Math.round(px.height); size: "small"; color: px.selected ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
            }
            // Move
            MouseArea {
                anchors.fill: parent
                cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                property point start
                property var r0
                onPressed: m => { Widgets.selected = px.modelData.id; win.picker = false; start = mapToItem(win.contentItem, m.x, m.y); r0 = px.r; }
                onPositionChanged: m => {
                    if (!pressed) return;
                    const p = mapToItem(win.contentItem, m.x, m.y);
                    Widgets.draft(px.modelData.id, { x: r0.x + p.x - start.x, y: r0.y + p.y - start.y, w: r0.w, h: r0.h });
                }
                onReleased: Widgets.commit(px.modelData.id, win.scr)
            }
            // Resize (bottom-right corner)
            Rectangle {
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                anchors.margins: -6
                width: 16; height: 16; radius: 8
                color: Theme.colors.m3primary
                border.width: 2
                border.color: "white"
                MouseArea {
                    anchors.fill: parent
                    anchors.margins: -6
                    cursorShape: Qt.SizeFDiagCursor
                    property point start
                    property var r0
                    onPressed: m => { Widgets.selected = px.modelData.id; start = mapToItem(win.contentItem, m.x, m.y); r0 = px.r; }
                    onPositionChanged: m => {
                        if (!pressed) return;
                        const p = mapToItem(win.contentItem, m.x, m.y);
                        Widgets.draft(px.modelData.id, { x: r0.x, y: r0.y, w: Math.max(48, r0.w + p.x - start.x), h: Math.max(48, r0.h + p.y - start.y) });
                    }
                    onReleased: Widgets.commit(px.modelData.id, win.scr)
                }
            }
            // Delete
            IconButton {
                visible: px.selected
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 6
                icon: "delete"
                padding: 4
                onClicked: Widgets.remove(px.modelData.id)
            }
        }
    }

    // Toolbar (top centre, attached to the top edge)
    StyledRect {
        id: toolbar
        anchors.horizontalCenter: parent.horizontalCenter
        y: win.ins.top + 12
        implicitWidth: tb.implicitWidth + Theme.padding.large * 2
        implicitHeight: 48
        radius: Theme.rounding.full
        color: Theme.colors.m3surfaceContainer
        RowLayout {
            id: tb
            anchors.centerIn: parent
            spacing: Theme.spacing.small
            MaterialIcon { icon: "widgets"; color: Theme.colors.m3primary }
            StyledText { text: I18n.tr("Chỉnh widget · kéo để di chuyển, kéo góc để đổi cỡ"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            Chip { text: I18n.tr("Thêm widget"); icon: "add"; selected: win.picker; onClicked: win.picker = !win.picker }
            Chip { text: I18n.tr("Xong"); icon: "check"; onClicked: Widgets.stopEdit() }
        }
    }

    // Picker by category
    StyledRect {
        visible: win.picker
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: toolbar.bottom
        anchors.topMargin: 8
        width: 640
        height: pickCol.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainer
        MouseArea { anchors.fill: parent }
        ColumnLayout {
            id: pickCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.normal
            Repeater {
                model: Widgets.categories
                ColumnLayout {
                    id: cat
                    required property var modelData
                    Layout.fillWidth: true
                    spacing: 6
                    RowLayout {
                        MaterialIcon { icon: cat.modelData.icon; font.pixelSize: 16; color: Theme.colors.m3primary }
                        StyledText { text: I18n.tr(cat.modelData.label); font.weight: Font.Bold; size: "small" }
                    }
                    Flow {
                        Layout.fillWidth: true
                        spacing: 6
                        Repeater {
                            model: Object.keys(Widgets.types).filter(k => Widgets.types[k].category === cat.modelData.id)
                            Chip {
                                required property string modelData
                                text: I18n.tr(Widgets.types[modelData].label)
                                icon: Widgets.types[modelData].icon
                                onClicked: { Widgets.add(modelData, win.scr); win.picker = false; }
                            }
                        }
                    }
                }
            }
        }
    }

    // Options of the selected widget: a panel attached to the screen edge away from the widget
    // (never on top of it), generated from the type's schema in lib/widgets.js.
    // From the committed rect (not the live drag) so the panel doesn't jump while dragging.
    readonly property string side: sel ? W.panelSide({ x: sel.x, w: sel.w }, scr?.width ?? 1920) : "right"
    readonly property var selType: Widgets.types[sel?.type] ?? null
    function setRows(r: var): void {
        Widgets.setOption(sel.id, "rows", r);
        // grow the box when a row is added so rows don't get squashed
        const need = 40 + r.length * 120;
        if (sel.h < need) Widgets.update(sel.id, { h: Math.min(need, (scr?.height ?? 1080) - sel.y) });
    }

    StyledRect {
        id: opts
        readonly property bool shown: !!win.sel && !win.picker
        visible: x > -width && x < win.width
        width: 360
        y: win.ins.top + 8
        height: win.height - y - win.ins.bottom - 8
        x: !shown ? (win.side === "left" ? -width - 20 : win.width + 20) : (win.side === "left" ? win.ins.left : win.width - width - win.ins.right)   // clear of a side bar
        Behavior on x { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(260 * Theme.animScale); easing.type: Easing.OutCubic } }
        topRightRadius: win.side === "left" ? Theme.rounding.large : 0
        bottomRightRadius: win.side === "left" ? Theme.rounding.large : 0
        topLeftRadius: win.side === "right" ? Theme.rounding.large : 0
        bottomLeftRadius: win.side === "right" ? Theme.rounding.large : 0
        color: Theme.colors.m3surfaceContainer
        MouseArea { anchors.fill: parent }
        // thin edge on the screen-facing side so the panel reads apart from the widgets
        Rectangle {
            width: 1
            anchors.top: parent.top; anchors.bottom: parent.bottom
            anchors.topMargin: Theme.rounding.large; anchors.bottomMargin: Theme.rounding.large
            x: win.side === "left" ? parent.width - 1 : 0
            color: Qt.alpha(Theme.colors.m3onSurface, 0.12)
        }

        // Header
        RowLayout {
            id: head
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.normal
            StyledRect {
                implicitWidth: 40; implicitHeight: 40; radius: 20
                color: Qt.alpha(Theme.colors.m3primary, 0.2)
                MaterialIcon { anchors.centerIn: parent; icon: win.selType?.icon ?? "widgets"; fill: 1; color: Theme.colors.m3primary }
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { text: I18n.tr(win.selType?.label ?? ""); font.weight: Font.Bold; size: "larger" }
                StyledText { text: win.sel ? Math.round(Widgets.rectOf(win.sel).w) + " × " + Math.round(Widgets.rectOf(win.sel).h) : ""; size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
            IconButton { icon: "close"; padding: 4; onClicked: Widgets.selected = "" }
        }

        Flickable {
            id: fl
            anchors.top: head.bottom
            anchors.topMargin: Theme.spacing.normal
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: foot.top
            anchors.leftMargin: Theme.padding.large
            anchors.rightMargin: Theme.padding.large
            contentHeight: optCol.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            WidgetOptions {
                id: optCol
                width: fl.width
                sel: win.sel
                onOptionSet: (k, v) => Widgets.setOption(win.sel.id, k, v)
                onOpacitySet: v => Widgets.update(win.sel.id, { opacity: v })
                onRowsSet: r => win.setRows(r)
            }
        }

        // Footer: size helpers + delete
        Flow {
            id: foot
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: Theme.padding.large
            spacing: 6
            Chip {
                text: I18n.tr("Cỡ mặc định"); icon: "aspect_ratio"
                onClicked: { const t = win.selType; const r = Widgets.rectOf(win.sel); Widgets.update(win.sel.id, W.clampRect({ x: r.x, y: r.y, w: t.w, h: t.h }, win.scr.width, win.scr.height)); }
            }
            Chip {
                visible: win.sel?.type === "visualiser"
                text: I18n.tr("Giãn hết ngang"); icon: "width_full"
                onClicked: Widgets.update(win.sel.id, { x: 0, w: win.scr.width })
            }
            Chip { text: I18n.tr("Xoá widget"); icon: "delete"; onClicked: Widgets.remove(win.sel.id) }
        }
    }
}
