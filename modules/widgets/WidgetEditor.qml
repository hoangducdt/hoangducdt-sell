import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import "../../lib/widgets.js" as W

// Widget edit mode on one screen: the shared editor (EditSurface) over the desktop widgets
// (Widgets: px per screen). This file is the adapter: the proxies' rects, what a drag, an add or
// an option does. Esc or "Xong" leaves.
PanelWindow {
    id: win

    readonly property bool open: Widgets.editing
    readonly property var scr: Quickshell.screens.find(s => s.name === Widgets.editScreen) ?? null
    readonly property var mine: Widgets.list.filter(w => w.screen === Widgets.editScreen)
    readonly property var sel: Widgets.list.find(w => w.id === Widgets.selected) ?? null
    readonly property var selType: Widgets.types[sel?.type] ?? null

    visible: open && scr !== null
    screen: scr
    color: "transparent"
    WlrLayershell.namespace: "sell-widget-editor"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    function setRows(r: var): void {
        Widgets.setOption(sel.id, "rows", r);
        // grow the box when a row is added so rows don't get squashed
        const need = 40 + r.length * 120;
        if (sel.h < need) Widgets.update(sel.id, { h: Math.min(need, (scr?.height ?? 1080) - sel.y) });
    }

    EditSurface {
        id: surf
        anchors.fill: parent
        insets: Theme.insetsFor(Widgets.editScreen)   // that screen's bar / frame
        // (rectOf: the live draft while dragging)
        items: win.mine.map(w => ({
            id: w.id, type: w.type, rect: Widgets.rectOf(w),
            label: I18n.tr(Widgets.types[w.type]?.label ?? w.type), icon: Widgets.types[w.type]?.icon ?? "widgets",
            aspect: false, wide: w.type === "visualiser", removable: true
        }))
        selected: Widgets.selected
        categories: Widgets.categories
        addable: Object.keys(Widgets.types).map(k => ({ type: k, label: I18n.tr(Widgets.types[k].label), icon: Widgets.types[k].icon, category: Widgets.types[k].category }))
        onSelectRequested: id => Widgets.selected = id
        onDrafted: (id, r) => Widgets.draft(id, r)
        onReleased: id => Widgets.commit(id, win.scr)
        onRemoveRequested: id => Widgets.remove(id)
        onAddRequested: type => Widgets.add(type, win.scr)
        onDefaultSizeRequested: id => {
            const r = Widgets.rectOf(win.sel);
            Widgets.update(id, W.clampRect({ x: r.x, y: r.y, w: win.selType.w, h: win.selType.h }, win.scr.width, win.scr.height));
        }
        onFullWidthRequested: id => Widgets.update(id, { x: 0, w: win.scr.width })
        onDone: Widgets.stopEdit()

        // options of the selected widget, from the type's schema in lib/widgets.js
        WidgetOptions {
            Layout.fillWidth: true
            sel: win.sel
            onOptionSet: (k, v) => Widgets.setOption(win.sel.id, k, v)
            onOpacitySet: v => Widgets.update(win.sel.id, { opacity: v })
            onRowsSet: r => win.setRows(r)
        }
    }
    onOpenChanged: if (open) surf.forceActiveFocus()
}
