import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/widgetedit.js" as E
import "../../lib/widgets.js" as W

// The widget editor's UI, shared by the desktop (WidgetEditor: px per screen) and the lock / login
// screen (LockLayoutEditor: fractions, sddm/hoangducdt/layout.js): dim + snap grid, a proxy over
// each widget (drag to move, bottom-right corner to resize), toolbar, add picker by category,
// options panel on the screen edge away from the widget (the host's children go in it), size
// helpers, Esc / Delete. It only draws and reports: the host keeps the data (an adapter).
Item {
    id: es

    // [{ id, type, rect: { x, y, w, h } (px, live), label, icon, aspect, wide, removable }]
    property var items: []
    property string selected: ""
    property bool picker: false
    property int grid: 8
    property var min: 48
    property var insets: ({ top: 0, bottom: 0, left: 0, right: 0 })
    property string title: ""
    property string hint: I18n.tr("Chỉnh widget · kéo để di chuyển, kéo góc để đổi cỡ")
    property var categories: []             // [{ id, label, icon }]
    property var addable: []                // [{ type, label, icon, category }]
    property var actions: []                // extra toolbar chips: [{ key, text, icon }]
    default property alias options: optBody.data

    signal selectRequested(string id)       // "" = none
    signal drafted(string id, var rect, var start)    // while dragging (rect: raw, start: at press)
    signal released(string id, var rect, var start)   // on release (rect: snapped + clamped)
    signal removeRequested(string id)
    signal addRequested(string type)
    signal defaultSizeRequested(string id)
    signal fullWidthRequested(string id)
    signal action(string key)
    signal done()

    readonly property var sel: items.find(i => i.id === selected) ?? null
    // (a string: the proxies are rebuilt only when widgets come or go, never mid-drag)
    readonly property string idsKey: JSON.stringify(items.map(i => i.id))
    property bool dragging: false
    // the panel's side, from the rect before the drag (it doesn't jump while dragging)
    readonly property string liveSide: sel ? W.panelSide({ x: sel.rect.x, w: sel.rect.w }, width) : "right"
    property string side: "right"
    onLiveSideChanged: if (!dragging) side = liveSide
    onDraggingChanged: if (!dragging) side = liveSide

    focus: true
    onVisibleChanged: if (visible) forceActiveFocus()
    Component.onCompleted: if (visible) forceActiveFocus()
    Keys.onEscapePressed: { if (es.picker) es.picker = false; else es.done(); }
    Keys.onDeletePressed: if (es.sel?.removable) es.removeRequested(es.selected)

    // Dim + snap grid
    Rectangle { anchors.fill: parent; color: Qt.alpha("#000000", 0.25) }
    Canvas {
        anchors.fill: parent
        opacity: 0.25
        onPaint: {
            const ctx = getContext("2d");
            ctx.fillStyle = "#ffffff";
            for (let x = 0; x < width; x += es.grid * 4)
                for (let y = 0; y < height; y += es.grid * 4) ctx.fillRect(x, y, 1.5, 1.5);
        }
    }
    MouseArea { anchors.fill: parent; onClicked: { es.forceActiveFocus(); es.selectRequested(""); es.picker = false; } }

    // Proxies
    Repeater {
        model: JSON.parse(es.idsKey)
        Item {
            id: px
            required property string modelData
            readonly property var it: es.items.find(i => i.id === modelData) ?? null
            readonly property var r: it?.rect ?? { x: 0, y: 0, w: 0, h: 0 }
            readonly property bool selected: es.selected === modelData
            x: r.x; y: r.y; width: r.w; height: r.h
            visible: !!it

            function press(m: var, item: var): point {
                es.forceActiveFocus();
                es.selectRequested(px.modelData);
                es.picker = false;
                es.dragging = true;
                return item.mapToItem(es, m.x, m.y);
            }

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
                StyledText { id: lab; anchors.centerIn: parent; text: (px.it?.label ?? "") + "  " + Math.round(px.width) + "×" + Math.round(px.height); size: "small"; color: px.selected ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
            }
            // Move
            MouseArea {
                id: moveArea
                anchors.fill: parent
                cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                property point start
                property var r0
                property var last: null
                onPressed: m => { r0 = px.r; last = null; start = px.press(m, moveArea); }
                onPositionChanged: m => {
                    if (!pressed) return;
                    const p = mapToItem(es, m.x, m.y);
                    last = E.move(r0, p.x - start.x, p.y - start.y);
                    es.drafted(px.modelData, last, r0);
                }
                onReleased: { es.dragging = false; es.released(px.modelData, E.finish(last ?? r0, es.width, es.height, { grid: es.grid, min: es.min, aspect: !!px.it?.aspect }), r0); }
                onCanceled: es.dragging = false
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
                    id: sizeArea
                    anchors.fill: parent
                    anchors.margins: -6
                    cursorShape: Qt.SizeFDiagCursor
                    property point start
                    property var r0
                    property var last: null
                    onPressed: m => { r0 = px.r; last = null; start = px.press(m, sizeArea); }
                    onPositionChanged: m => {
                        if (!pressed) return;
                        const p = mapToItem(es, m.x, m.y);
                        last = E.resize(r0, p.x - start.x, p.y - start.y, es.min, !!px.it?.aspect);
                        es.drafted(px.modelData, last, r0);
                    }
                    onReleased: { es.dragging = false; es.released(px.modelData, E.finish(last ?? r0, es.width, es.height, { grid: es.grid, min: es.min, aspect: !!px.it?.aspect }), r0); }
                    onCanceled: es.dragging = false
                }
            }
            // Delete
            IconButton {
                visible: px.selected && !!px.it?.removable
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 6
                icon: "delete"
                padding: 4
                onClicked: es.removeRequested(px.modelData)
            }
        }
    }

    // Toolbar (top centre, attached to the top edge)
    StyledRect {
        id: toolbar
        anchors.horizontalCenter: parent.horizontalCenter
        y: es.insets.top + 12
        implicitWidth: tb.implicitWidth + Theme.padding.large * 2
        implicitHeight: 48
        radius: Theme.rounding.full
        color: Theme.colors.m3surfaceContainer
        RowLayout {
            id: tb
            anchors.centerIn: parent
            spacing: Theme.spacing.small
            MaterialIcon { icon: "widgets"; color: Theme.colors.m3primary }
            StyledText { visible: es.title !== ""; text: es.title; size: "small"; font.weight: Font.DemiBold }
            StyledText { visible: es.hint !== ""; text: es.hint; size: "small"; color: Theme.colors.m3onSurfaceVariant }
            Chip { visible: es.addable.length > 0; text: I18n.tr("Thêm widget"); icon: "add"; selected: es.picker; onClicked: es.picker = !es.picker }
            Repeater {
                model: es.actions
                Chip {
                    required property var modelData
                    text: modelData.text; icon: modelData.icon
                    onClicked: es.action(modelData.key)
                }
            }
            Chip { text: I18n.tr("Xong"); icon: "check"; onClicked: es.done() }
        }
    }

    // Picker by category
    StyledRect {
        visible: es.picker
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
                model: es.categories.filter(c => es.addable.some(a => a.category === c.id))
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
                            model: es.addable.filter(a => a.category === cat.modelData.id)
                            Chip {
                                required property var modelData
                                text: modelData.label
                                icon: modelData.icon
                                onClicked: { es.addRequested(modelData.type); es.picker = false; }
                            }
                        }
                    }
                }
            }
        }
    }

    // Options of the selected widget: a panel attached to the screen edge away from the widget
    // (never on top of it); the host's children make its body.
    StyledRect {
        id: opts
        readonly property bool shown: !!es.sel && !es.picker
        visible: x > -width && x < es.width
        width: 360
        y: es.insets.top + 8
        height: es.height - y - es.insets.bottom - 8
        x: !shown ? (es.side === "left" ? -width - 20 : es.width + 20) : (es.side === "left" ? es.insets.left : es.width - width - es.insets.right)   // clear of a side bar
        Behavior on x { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(260 * Theme.animScale); easing.type: Easing.OutCubic } }
        topRightRadius: es.side === "left" ? Theme.rounding.large : 0
        bottomRightRadius: es.side === "left" ? Theme.rounding.large : 0
        topLeftRadius: es.side === "right" ? Theme.rounding.large : 0
        bottomLeftRadius: es.side === "right" ? Theme.rounding.large : 0
        color: Theme.colors.m3surfaceContainer
        MouseArea { anchors.fill: parent }
        // thin edge on the screen-facing side so the panel reads apart from the widgets
        Rectangle {
            width: 1
            anchors.top: parent.top; anchors.bottom: parent.bottom
            anchors.topMargin: Theme.rounding.large; anchors.bottomMargin: Theme.rounding.large
            x: es.side === "left" ? parent.width - 1 : 0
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
                MaterialIcon { anchors.centerIn: parent; icon: es.sel?.icon ?? "widgets"; fill: 1; color: Theme.colors.m3primary }
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; text: es.sel?.label ?? ""; font.weight: Font.Bold; size: "larger"; elide: Text.ElideRight }
                StyledText { text: es.sel ? Math.round(es.sel.rect.w) + " × " + Math.round(es.sel.rect.h) : ""; size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
            IconButton { icon: "close"; padding: 4; onClicked: es.selectRequested("") }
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
            contentHeight: optBody.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            ColumnLayout { id: optBody; width: fl.width; spacing: 4 }
        }

        // Footer: size helpers + delete
        Flow {
            id: foot
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: Theme.padding.large
            spacing: 6
            Chip { text: I18n.tr("Cỡ mặc định"); icon: "aspect_ratio"; onClicked: es.defaultSizeRequested(es.selected) }
            Chip { visible: !!es.sel?.wide; text: I18n.tr("Giãn hết ngang"); icon: "width_full"; onClicked: es.fullWidthRequested(es.selected) }
            Chip { visible: !!es.sel?.removable; text: I18n.tr("Xoá widget"); icon: "delete"; onClicked: es.removeRequested(es.selected) }
        }
    }
}
