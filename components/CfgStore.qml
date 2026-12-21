import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../lib/cfgqueue.js" as Q

Scope {
    id: store

    required property var files
    required property var writeCommand
    property var displayName: k => files[k]
    property string invalidPrefix: I18n.tr("Lỗi cú pháp, không lưu: ")

    property var texts: ({})
    property var exists: ({})
    property string message: ""
    property bool messageOk: false
    property string messageKey: ""
    property bool busy: false
    property string waitReload: ""
    property var queue: []
    signal jobDone(string key)

    function text(k: string): string { return texts[k] ?? ""; }
    function load(k: string): void { readers.objectAt(Object.keys(files).indexOf(k))?.reload(); }
    function edit(k: string, fn: var): void {
        queue = queue.concat([{ key: k, fn }]);
        if (!busy) next();
    }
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

    Timer { id: reloadGuard; interval: 3000; onTriggered: if (store.waitReload) { store.waitReload = ""; store.busy = false; store.next(); } }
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
        onStarted: { write(content); stdinEnabled = false; }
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
                return;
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
