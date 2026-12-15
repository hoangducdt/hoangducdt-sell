pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/todos.js" as Todo
import "../lib/proc.js" as Proc

// The scratch notes (~/.local/state/hoangducdt/notes.md), one source for every editor (Quick
// Actions, the desktop widget): edits are saved together (600 ms, atomic), a change made in one
// editor — or in the file — reaches the others instead of being overwritten by them.
// 6.35: a task line with a due time ("- [ ] call @2026-12-20 15:00", lib/todos.js) is reminded once when
// due (a notification); one Timer sleeps until the next one (at most an hour).
Singleton {
    id: root

    property string text: ""
    property bool loaded: false

    function set(t: string): void {
        if (t === text) return;
        text = t;
        save.restart();
    }

    FileView {
        id: file
        path: Paths.stateDir + "/notes.md"
        printErrors: false
        atomicWrites: true
        watchChanges: true
        onFileChanged: reload()
        // (a pending save of ours wins over the file read back)
        onLoaded: { if (!save.running) root.text = text(); root.loaded = true; }
        onLoadFailed: root.loaded = true
    }
    // (never before the file was read: typing in the first instant must not replace the notes)
    Timer { id: save; interval: 600; onTriggered: root.loaded ? file.setText(root.text) : restart() }
    Component.onDestruction: if (save.running) file.setText(root.text)

    // ── 6.35: reminders ──
    property var fired: ({})          // remindKey → true (kept in todo-reminded.json: a restart does not remind again)
    property bool firedLoaded: false
    onTextChanged: if (loaded && firedLoaded) Qt.callLater(remind)
    onLoadedChanged: if (loaded && firedLoaded) remind()
    onFiredLoadedChanged: if (loaded && firedLoaded) remind()
    function remind(): void {
        const now = Date.now();
        const r = Todo.reminders(Todo.parse(text), now, fired);
        if (r.due.length) {
            const f = Object.assign({}, fired);
            for (const m of r.due) {
                f[Todo.remindKey(m)] = true;
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đến hạn: ") + m.title, I18n.tr("Việc cần làm trong ghi chú"), { icon: "task-due", urgency: m.prio >= 3 ? "critical" : "normal" }));
            }
            // (only keys still in the notes: the file does not grow for ever)
            const keep = {};
            for (const t of Todo.parse(text)) { const k = Todo.remindKey(Todo.meta(t.text)); if (f[k]) keep[k] = true; }
            fired = keep;
            firedStore.setText(JSON.stringify(keep));
        }
        wake.interval = Math.max(1000, Math.min(3600000, r.next ? r.next - now : 3600000));
        wake.restart();
    }
    Timer { id: wake; onTriggered: root.remind() }
    FileView {
        id: firedStore
        path: Paths.stateDir + "/todo-reminded.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { try { const o = JSON.parse(text()); root.fired = o && typeof o === "object" ? o : {}; } catch (e) {} root.firedLoaded = true; }
        onLoadFailed: root.firedLoaded = true
    }
}
