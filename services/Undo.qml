pragma Singleton
import QtQuick
import Quickshell
import "../lib/undo.js" as U

Singleton {
    id: root

    property var stack: []
    readonly property var last: stack.length ? stack[stack.length - 1] : null
    property bool showing: false

    function push(label: string, restore: var): void {
        stack = U.push(stack, { label, restore });
        showing = true;
        hide.restart();
    }
    function undo(): bool {
        const r = U.pop(stack);
        stack = r.stack;
        showing = false;
        if (!r.entry) return false;
        try { r.entry.restore(); } catch (e) { console.warn("undo:", e); return false; }
        Sounds.play("tick");
        return true;
    }
    function dismiss(): void { showing = false; }
    Timer { id: hide; interval: U.SHOW_MS; onTriggered: root.showing = false }
    readonly property string keptDir: Paths.stateDir + "/undo"
    readonly property bool ready: true
    Component.onCompleted: Quickshell.execDetached(["rm", "-rf", "--", keptDir])
}
