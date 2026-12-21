pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/emacs.js" as Em

Singleton {
    id: root

    readonly property bool enabled: Config.get("general.emacsKeys", true) === true
    property string ring: ""

    function handle(item: var, e: var, skip: var, secret: bool): void {
        if (!enabled || !item || e.accepted) return;
        const k = Em.keyOf(e.key, e.modifiers, skip);
        if (!k) return;
        e.accepted = true;
        if (item.readOnly && k !== "a" && k !== "e") return;
        if (item.selectedText) item.deselect();
        const r = Em.edit(item.text, item.cursorPosition, k, secret ? "" : ring);
        if (!r) return;
        if (r.selectAll) { item.selectAll(); return; }
        if (r.remove) item.remove(r.remove[0], r.remove[1]);
        if (r.insert) item.insert(r.insert[0], r.insert[1]);
        item.cursorPosition = r.cursor;
        if (r.killed !== undefined && !secret) ring = r.killed;
    }
}
