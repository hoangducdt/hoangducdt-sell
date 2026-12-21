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

Item {
    id: ed

    required property var surface
    signal done()

    readonly property var saved: LL.normalize(LoginTheme.opts.layout ?? LL.fromLegacy(LoginTheme.opts))
    property var draft: null
    readonly property var lay: draft ?? saved
    property string sel: ""
    readonly property var selW: LL.find(lay, sel)
    function nameOf(type: string): string { return I18n.tr(LL.labelOf(type)) + (LL.lockOnly(type) ? " · " + I18n.tr("chỉ màn khoá") : ""); }
    function iconOf(type: string): string { return LL.SCHEMA[type]?.icon ?? W.TYPES[type]?.icon ?? "widgets"; }
    function categoryOf(type: string): string { return LL.isDesk(type) ? (W.TYPES[type]?.category ?? "info") : LL.CATEGORY.id; }
    function boxOf(id: string): var { const b = ed.surface.rectOf(id); return { x: b.x, y: b.y, w: b.width, h: b.height }; }
    function save(l: var): void { LoginTheme.set("layout", LL.normalize(l)); }

    EditSurface {
        id: surf
        anchors.fill: parent
        title: I18n.tr("Chỉnh widget đăng nhập / khoá")
        hint: ""
        items: ed.surface.geomRev >= 0 ? ed.lay.widgets.map(w => ({
            id: w.id, type: w.type, rect: ed.boxOf(w.id), label: ed.nameOf(w.type), icon: ed.iconOf(w.type),
            aspect: !LL.isDesk(w.type), wide: w.type === "visualiser", removable: LL.removable(w.type)
        })) : []
        selected: ed.sel
        categories: [LL.CATEGORY].concat(W.CATEGORIES)
        addable: LL.addable(ed.lay).map(t => ({ type: t, label: ed.nameOf(t), icon: ed.iconOf(t), category: ed.categoryOf(t) }))
        actions: [{ key: "reset", text: I18n.tr("Đặt lại"), icon: "restart_alt" }]

        onSelectRequested: id => ed.sel = id
        onDrafted: (id, r, start) => ed.draft = LL.fromRect(ed.saved, id, r, start, ed.width, ed.height)
        onReleased: (id, r, start) => {
            if (!ed.draft) return;
            ed.save(LL.fromRect(ed.saved, id, r, start, ed.width, ed.height));
            ed.draft = null;
        }
        onRemoveRequested: id => { ed.save(LL.remove(ed.lay, id)); if (ed.sel === id) ed.sel = ""; }
        onAddRequested: type => {
            const before = ed.lay.widgets.map(w => w.id);
            const n = LL.add(ed.lay, type);
            ed.save(n);
            ed.sel = n.widgets.find(w => before.indexOf(w.id) < 0)?.id ?? ed.sel;
        }
        onDefaultSizeRequested: id => {
            const b = ed.boxOf(id);
            ed.save(LL.resizeFrom(ed.lay, id, LL.isDesk(ed.selW.type) ? LL.defaultBox(ed.selW.type) : { scale: 1 }, { x: b.x, y: b.y, width: b.w, height: b.h }, ed.width, ed.height));
        }
        onFullWidthRequested: id => ed.save(LL.resize(ed.lay, id, { w: 1 }))
        onAction: key => { if (key === "reset") { LoginTheme.set("layout", null); ed.sel = ""; } }
        onDone: ed.done()

        WidgetOptions {
            visible: !!ed.selW && LL.isDesk(ed.selW.type)
            Layout.fillWidth: true
            sel: ed.selW && LL.isDesk(ed.selW.type) ? { id: ed.selW.id, type: ed.selW.type, options: ed.selW.opts, opacity: ed.selW.opts?.opacity ?? 1 } : null
            onOptionSet: (k, v) => ed.save(LL.setOpt(ed.lay, ed.sel, k, v))
            onRowsSet: r => ed.save(LL.setOpt(ed.lay, ed.sel, "rows", r))
            onOpacitySet: v => ed.save(LL.setOpt(ed.lay, ed.sel, "opacity", v))
        }
        Repeater {
            model: ed.selW && !LL.isDesk(ed.selW.type) ? (LL.SCHEMA[ed.selW.type]?.fields ?? []) : []
            OptionField {
                required property var modelData
                field: modelData
                cur: ed.selW?.opts?.[modelData.key]
                type: ed.selW?.type ?? ""
                onPicked: v => ed.save(LL.setOpt(ed.lay, ed.sel, modelData.key, v))
            }
        }
    }
}
