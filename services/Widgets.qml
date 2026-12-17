pragma Singleton
import QtQuick
import Quickshell
import qs.config
import qs.theme
import "../lib/widgets.js" as W
import "../lib/widgetedit.js" as E
import "../lib/undo.js" as U

// Desktop widgets: stored in desktop.widgets as
// [{ id, type, screen, x, y, w, h, opacity, options }]. While dragging in the editor the
// geometry lives in `drafts` (no config writes per pixel) and is committed on release.
Singleton {
    id: root

    readonly property var stored: Config.get("desktop.widgets", null)
    // each widget's screen as the port its monitor is on now (saved by monitor key, 4.7.10)
    // (ids made unique: older builds could save a twin id on another screen; the next save keeps the fix)
    readonly property var list: Array.isArray(stored) ? W.uniqueIds(W.withScreens(stored, s => Config.portOf(s))) : []
    property var drafts: ({})                  // id → { x, y, w, h }
    property string editScreen: ""             // screen in edit mode ("" = not editing)
    property string selected: ""
    readonly property bool editing: editScreen !== ""
    readonly property var types: W.TYPES
    readonly property var categories: W.CATEGORIES

    function rectOf(w: var): var { return drafts[w.id] ?? { x: w.x, y: w.y, w: w.w, h: w.h }; }
    function save(next: var): void { Config.set("desktop.widgets", W.withScreens(next, s => Config.screenKey(s))); }
    function add(type: string, screen: var): void {
        const nw = W.newWidget(type, screen.name, list, screen.width, screen.height);
        if (!nw) return;
        if (type === "visualiser") {   // starts in the bottom-left corner
            const k = W.snapCorner({ x: 0, y: screen.height, w: nw.w, h: nw.h }, screen.width, screen.height, Theme.insetsFor(screen.name).top);
            nw.x = k.x; nw.y = k.y;
        }
        save(list.concat([nw]));
        selected = nw.id;
    }
    function remove(id: string): void {
        const i = list.findIndex(w => w.id === id);
        if (i < 0) return;
        const w = list[i];
        save(list.filter(x => x.id !== id));
        if (selected === id) selected = "";
        // 6.76: undo puts it back (same id, place and options), on the monitor it was on
        const key = Config.screenKey(w.screen);
        Undo.push(I18n.tr("Đã xoá widget %1").arg(I18n.tr(types[w.type]?.label ?? w.type)),
                  () => root.save(U.putBack(root.list, Object.assign({}, w, { screen: Config.portOf(key) }), i, x => x.id)));
    }
    function update(id: string, patch: var): void { save(list.map(w => w.id === id ? Object.assign({}, w, patch) : w)); }
    function setOption(id: string, key: string, value: var): void {
        save(list.map(w => {
            if (w.id !== id) return w;
            const o = Object.assign({}, w.options ?? {}); o[key] = value;
            return Object.assign({}, w, { options: o });
        }));
    }
    function draft(id: string, r: var): void { const d = Object.assign({}, drafts); d[id] = r; drafts = d; }
    function commit(id: string, screen: var): void {
        const r = drafts[id];
        if (!r) return;
        let c = E.finish(r, screen.width, screen.height, { grid: 8, min: W.MIN });   // (what the editor shows on release)
        // a visualiser sits in the nearest screen corner (under a top bar)
        if (list.find(w => w.id === id)?.type === "visualiser") {
            const k = W.snapCorner(c, screen.width, screen.height, Theme.insetsFor(screen.name).top);
            c = { x: k.x, y: k.y, w: k.w, h: k.h };
        }
        update(id, c);
        const d = Object.assign({}, drafts); delete d[id]; drafts = d;
    }
    function startEdit(screenName: string): void { editScreen = screenName; selected = ""; }
    function stopEdit(): void { editScreen = ""; selected = ""; drafts = ({}); }

    // Every screen gets the default widgets (from the old fixed desktop settings) the first time
    // it is seen; screens already initialised are remembered so deleting all widgets sticks.
    readonly property var initialised: Config.portsOf(Config.get("desktop.widgetScreens", []))
    Timer {
        // (once the monitors are known: widgets saved by monitor key would look missing before)
        running: Config.loadedOk && Config.screenIdsFresh && Quickshell.screens.some(s => root.initialised.indexOf(s.name) < 0)
        interval: 800
        onTriggered: {
            const fresh = Quickshell.screens.filter(s => root.initialised.indexOf(s.name) < 0 && !root.list.some(w => w.screen === s.name));
            const desk = Config.get("desktop", ({}));
            let add = [];
            for (const s of fresh) add = add.concat(W.migrateLegacy(desk, s.name, s.width, s.height, 56).map(w => Object.assign(w, { id: w.id + "-" + s.name })));
            if (add.length) root.save(root.list.concat(add));
            Config.set("desktop.widgetScreens", Config.keysOf(root.initialised.concat(Quickshell.screens.map(s => s.name).filter(n => root.initialised.indexOf(n) < 0))));
        }
    }
}
