pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/todos.js" as Todo
import "../lib/proc.js" as Proc
import "../lib/notes.js" as Nt

// The scratch notes (~/.local/state/hoangducdt/notes.md), one source for every editor (Quick
// Actions, the desktop widget): edits are saved together (600 ms, atomic), a change made in one
// editor — or in the file — reaches the others instead of being overwritten by them.
// 6.35: a task line with a due time ("- [ ] call @2026-12-20 15:00", lib/todos.js) is reminded once when
// due (a notification); one Timer sleeps until the next one (at most an hour).
// 6.118.1: more tabs (lib/notes.js) — `text` stays the first tab (notes.md: to-dos, reminders, the
// launcher, the desktop widget); `shown` / `setShown` are the selected tab's, for the editors.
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
    Component.onDestruction: { if (save.running) file.setText(root.text); flushCur(); }

    // ── 6.118.2: the notes window (modules/quickactions/NotesWindow.qml); again while open → focus it ──
    property bool popped: false
    function popout(): void {
        if (!popped) { popped = true; return; }
        const w = (Niri.windows || []).find(x => /quickshell/i.test(x.app_id || "") && x.title === I18n.tr("Ghi chú"));
        if (w) Niri.focusWindow(w.id);
    }

    // ── 6.118.1: tabs ──
    property var tabState: ({ tabs: [], current: "main" })
    property bool tabsLoaded: false
    readonly property var tabs: [{ id: "main", title: I18n.tr("Ghi chú") }].concat(tabState.tabs)
    readonly property string current: tabState.current
    property string curText: ""           // the selected tab's text when it is not the first
    property bool curLoaded: false
    readonly property string shown: current === "main" ? text : curText
    // bumped when the editor must take `shown` even while it has the focus (a tab switched / read)
    property int swapRev: 0
    property var restoring: null          // { id, text }: an undone removal, written once its file is read
    function setShown(t: string): void {
        if (current === "main") { set(t); return; }
        if (t === curText) return;
        curText = t;
        curSave.restart();
    }
    function flushCur(): void {
        if (!curSave.running) return;
        curSave.stop();
        if (curLoaded && curFile.path !== "") curFile.setText(curText);
    }
    function setState(st: var): void {
        const switched = st.current !== tabState.current;
        if (switched) { flushCur(); curText = ""; curLoaded = false; }
        tabState = st;
        if (tabsLoaded) tabsFile.setText(JSON.stringify(st));
        if (switched) swapRev++;
    }
    function select(id: string): void { if (id !== current) setState(Nt.clean(JSON.stringify(Object.assign({}, tabState, { current: id })))); }
    function addTab(title: string): void { setState(Nt.add(tabState, title, Date.now(), I18n.tr("Ghi chú")).state); }
    function renameTab(id: string, title: string): void { setState(Nt.rename(tabState, id, title)); }
    // the selected tab (not the first): its file goes; Undo brings the tab back, with its text, where it was
    function removeCurrent(): void {
        const id = current;
        const at = tabState.tabs.findIndex(x => x.id === id);
        if (id === "main" || at < 0) return;
        flushCur();
        const tab = tabState.tabs[at], kept = curText, file = Nt.fileOf(Paths.stateDir, id);
        setState(Nt.remove(tabState, id));
        Quickshell.execDetached(["rm", "-f", "--", file]);
        Undo.push(I18n.tr("Đã xoá tab “%1”").arg(tab.title), () => {
            const tabs = root.tabState.tabs.filter(x => x.id !== id);
            tabs.splice(Math.min(at, tabs.length), 0, tab);
            root.restoring = { id, text: kept };
            root.setState({ tabs, current: id });
        });
    }
    FileView {
        id: tabsFile
        path: Paths.stateDir + "/notes-tabs.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { root.tabState = Nt.clean(text()); root.tabsLoaded = true; root.swapRev++; }
        onLoadFailed: root.tabsLoaded = true
    }
    FileView {
        id: curFile
        path: root.current === "main" ? "" : Nt.fileOf(Paths.stateDir, root.current)
        printErrors: false
        atomicWrites: true
        watchChanges: true
        onFileChanged: reload()
        function took(t: string): void {
            const r = root.restoring;
            if (r && Nt.fileOf(Paths.stateDir, r.id) === path) { root.restoring = null; root.curText = r.text; curSave.restart(); }
            else if (!curSave.running) root.curText = t;
            root.curLoaded = true;
            root.swapRev++;
        }
        onLoaded: took(text())
        onLoadFailed: took("")
    }
    Timer { id: curSave; interval: 600; onTriggered: root.curLoaded ? curFile.setText(root.curText) : restart() }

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
