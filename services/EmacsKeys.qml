pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/emacs.js" as Em

// 6.106: Emacs / readline editing keys in the shell's text fields (lib/emacs.js): Ctrl+A / E / U / K / W / Y.
// A field calls handle(field, event) from its Keys.onPressed; general.emacsKeys turns them off (Ctrl+A then
// selects all again; with them, Ctrl+A at the line start selects all). skip: keys the field's owner uses for itself (the launcher: Ctrl+K moves up).
// secret: a password field — what it kills never reaches the kill ring and Ctrl+Y does nothing there.
Singleton {
    id: root

    readonly property bool enabled: Config.get("general.emacsKeys", true) === true
    property string ring: ""             // the last kill, for Ctrl+Y (kept in memory only)

    function handle(item: var, e: var, skip: var, secret: bool): void {
        if (!enabled || !item || e.accepted) return;
        const k = Em.keyOf(e.key, e.modifiers, skip);
        if (!k) return;
        e.accepted = true;                   // also when there is nothing to do: no select-all on Ctrl+A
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
