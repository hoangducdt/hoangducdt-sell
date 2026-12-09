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

// The login + lock widgets' editor (one layout: sddm/hoangducdt/layout.js, fractions of the
// screen) over the lock preview at real size: the shared editor (EditSurface) with this file as
// its adapter — the proxies are the boxes the preview draws (surface.rectOf), a drag becomes
// x / y / w / h or scale (LL.fromRect). The lock screen follows at once; the login screen on
// Apply (Settings → Đăng nhập).
Item {
    id: ed

    required property var surface              // the LockSurface underneath (rectOf, geomRev)
    signal done()

    readonly property var saved: LL.normalize(LoginTheme.opts.layout ?? LL.fromLegacy(LoginTheme.opts))
    property var draft: null                  // while dragging (the preview draws it)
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
        hint: ""                               // (the title says it; the corner handle shows itself)
        items: ed.surface.geomRev >= 0 ? ed.lay.widgets.map(w => ({
            id: w.id, type: w.type, rect: ed.boxOf(w.id), label: ed.nameOf(w.type), icon: ed.iconOf(w.type),
            aspect: !LL.isDesk(w.type), wide: w.type === "visualiser", removable: LL.removable(w.type)
        })) : []
        selected: ed.sel
        categories: [LL.CATEGORY].concat(W.CATEGORIES)
        addable: LL.addable(ed.lay).map(t => ({ type: t, label: ed.nameOf(t), icon: ed.iconOf(t), category: ed.categoryOf(t) }))
        actions: [{ key: "reset", text: I18n.tr("Đặt lại"), icon: "restart_alt" }]

        onSelectRequested: id => ed.sel = id
        // (from the saved layout: the start box is the one drawn before the drag)
        onDrafted: (id, r, start) => ed.draft = LL.fromRect(ed.saved, id, r, start, ed.width, ed.height)
        onReleased: (id, r, start) => {
            if (!ed.draft) return;   // a click, not a drag: leave it where it is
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

        // a desktop widget: the very options of the desktop widget editor
        WidgetOptions {
            visible: !!ed.selW && LL.isDesk(ed.selW.type)
            Layout.fillWidth: true
            sel: ed.selW && LL.isDesk(ed.selW.type) ? { id: ed.selW.id, type: ed.selW.type, options: ed.selW.opts, opacity: ed.selW.opts?.opacity ?? 1 } : null
            onOptionSet: (k, v) => ed.save(LL.setOpt(ed.lay, ed.sel, k, v))
            onRowsSet: r => ed.save(LL.setOpt(ed.lay, ed.sel, "rows", r))
            onOpacitySet: v => ed.save(LL.setOpt(ed.lay, ed.sel, "opacity", v))
        }
        // the login card / buttons / date: their own options (LL.SCHEMA)
        Repeater {
            model: ed.selW && !LL.isDesk(ed.selW.type) ? (LL.SCHEMA[ed.selW.type]?.fields ?? []) : []
            ColumnLayout {
                id: fr
                required property var modelData
                readonly property var cur: ed.selW?.opts?.[modelData.key]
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
