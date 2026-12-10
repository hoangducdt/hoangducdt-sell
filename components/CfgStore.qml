import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../lib/cfgqueue.js" as Q

// Config files read and edited in place from Settings (NiriCfg, AppCfg). Edits are queued: each
// function is applied to the text as last written, so quick successive changes are never lost.
// The writer script gets the new text on stdin and the md5 of the text the edit was based on
// (--expect); exit 3 = the file changed elsewhere → read again, the same edit once more.
Scope {
    id: store

    required property var files                // key → absolute path
    required property var writeCommand         // (key, md5 of the text read | "none") → argv
    property var displayName: k => files[k]     // in "Saved …"
    property string invalidPrefix: I18n.tr("Lỗi cú pháp, không lưu: ")   // exit 2

    property var texts: ({})          // key → current text
    property var exists: ({})         // key → the file was read (false: missing / unreadable)
    property string message: ""
    property bool messageOk: false    // last message is a success (message text is translated)
    property string messageKey: ""
    property bool busy: false
    property string waitReload: ""     // a write found the file changed: retried once it is read again
    property var queue: []
    // every queued edit ends with this: written, rejected, a no-op or a failing edit function
    signal jobDone(string key)

    function text(k: string): string { return texts[k] ?? ""; }
    function load(k: string): void { readers.objectAt(Object.keys(files).indexOf(k))?.reload(); }
    function edit(k: string, fn: var): void {
        queue = queue.concat([{ key: k, fn }]);
        if (!busy) next();
    }
    // later edits were based on text that was not written: each one still ends (jobDone)
    function dropQueue(): void { const q = queue; queue = []; for (const j of q) jobDone(j.key); }
    function next(): void {
        while (queue.length) {
            const job = queue[0];
            queue = queue.slice(1);
            const cur = text(job.key);
            const r = Q.apply(job, cur);
            if (r.error !== undefined) { messageKey = job.key; message = I18n.tr("Lỗi khi sửa: ") + r.error; messageOk = false; jobDone(job.key); continue; }
            if (r.skip) { jobDone(job.key); continue; }
            busy = true;
            writer.key = job.key;
            writer.content = r.text;
            writer.exitedOk = false;
            writer.job = job;
            writer.command = store.writeCommand(job.key, exists[job.key] ? Qt.md5(cur) : "none");
            writer.running = true;
            return;
        }
    }
    function _set(prop: string, k: string, v: var): void { const o = Object.assign({}, store[prop]); o[k] = v; store[prop] = o; }

    // the re-read never reported (unreadable file…): go on rather than stay busy
    Timer { id: reloadGuard; interval: 3000; onTriggered: if (store.waitReload) { store.waitReload = ""; store.busy = false; store.next(); } }
    // Instantiator (not Repeater): a Singleton is not an Item, a Repeater there creates nothing
    Instantiator {
        id: readers
        model: Object.keys(store.files)
        delegate: FileView {
            required property string modelData
            path: store.files[modelData]
            watchChanges: true
            printErrors: false
            onFileChanged: reload()
            onLoaded: { store._set("texts", modelData, text()); store._set("exists", modelData, true); store._reread(modelData); }
            // gone (deleted, link broken): an edit then creates it (--expect none), not "changed elsewhere"
            // (texts[k] undefined again = "could not read", as before it was ever read)
            onLoadFailed: { const t = Object.assign({}, store.texts); delete t[modelData]; store.texts = t; store._set("exists", modelData, false); store._reread(modelData); }
        }
    }
    function _reread(k: string): void { if (waitReload === k) { waitReload = ""; busy = false; next(); } }
    Process {
        id: writer
        property string key: ""
        property string content: ""
        property bool exitedOk: false
        property var job: null
        stdinEnabled: true
        onStarted: { write(content); stdinEnabled = false; }   // EOF → the script reads it all
        stderr: StdioCollector { id: werr }
        onExited: code => {
            exitedOk = true;
            stdinEnabled = true;
            const what = Q.onExit(code, !!job.retried);
            if (what === "retry") {
                store.queue = [Object.assign({}, job, { retried: true })].concat(store.queue);
                store.waitReload = key;
                store.load(key);
                reloadGuard.restart();
                return;                     // (busy until it is read: next() runs from the reader)
            }
            if (what === "saved") { store._set("texts", key, content); store._set("exists", key, true); }
            else store.dropQueue();
            store.messageKey = key;
            store.messageOk = what === "saved";
            store.message = what === "saved" ? I18n.tr("Đã lưu ") + store.displayName(key) + I18n.tr(" (có sao lưu)")
                          : code === 3 ? I18n.tr("File vừa đổi ở nơi khác, không lưu: mở lại trang để thấy bản mới")
                          : code === 2 ? store.invalidPrefix + werr.text.trim().split("\n").slice(-2).join(" ")
                          : I18n.tr("Không ghi được: ") + werr.text.trim();
            store.busy = false;
            store.load(key);
            store.jobDone(key);
            store.next();
        }
        // a process that never starts emits no `exited`
        onRunningChanged: if (!running && store.busy && !exitedOk) {
            store.busy = false; store.dropQueue(); stdinEnabled = true;
            store.messageKey = key;
            store.messageOk = false;
            store.message = I18n.tr("Không chạy được trình ghi cấu hình");
            store.load(key);
            store.jobDone(key);
        }
    }
}
