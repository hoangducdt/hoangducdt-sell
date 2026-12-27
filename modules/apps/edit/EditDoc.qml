import QtQuick
import Quickshell
import Quickshell.Io
import "../../../lib/textbuf.js" as T
import "../../../lib/editor.js" as E
import "../../../lib/editlang.js" as L
import "../../../lib/proc.js" as Proc

Scope {
    id: doc

    property string key: ""
    property string file: ""
    property int number: 0
    property string enc: "UTF-8"
    property bool bom: false
    property string stamp: "none"
    property bool writable: true
    property var buf: T.create("")
    property int rev: 0
    readonly property var live: rev >= 0 ? { buf: doc.buf } : null
    property bool changed: false
    property bool hex: false
    property bool binary: false
    property string lang: "text"
    property string chosenLang: ""
    property var states: L.States("text")
    property bool ready: false
    property bool kept: false
    property bool outside: false
    property string trouble: ""
    property var views: [{ carets: [], top: 0 }, { carets: [], top: 0 }]
    readonly property string io: Quickshell.shellPath("scripts/edit-io.sh")
    property bool keeping: false
    property bool saving: false
    property bool again: false
    readonly property bool busy: saving || keeping
    signal saved()
    signal refused(string why)
    signal kepting()

    function touched(): void {
        L.forget(states, buf.low);
        buf.low = Infinity;
        rev++;
        changed = T.dirty(buf);
        keepTimer.restart();
    }
    function flip(): void { hex = !hex; }
    function fresh(): void { rev++; kepting(); }
    function named(): void {
        const id = chosenLang || L.byName(file, buf.lines[0]);
        if (id !== lang || !states) lang = id;
        states = L.States(lang);
    }
    function setLang(id: string): void { chosenLang = id; named(); fresh(); }
    function setCode(e: string, b: bool): void { enc = e; bom = b; T.markLost(buf); touched(); }
    function setEol(e: string): void { T.setEol(buf, e); named(); touched(); }
    function readAs(e: string): void { outside = false; reader.command = [io, "open", file, e]; reader.running = true; }
    function blank(): void { ready = true; rev++; }
    function open(): void { reader.command = [io, "open", file]; reader.running = true; }
    function restore(tab: var, draft: bool): void {
        doc.key = tab.id;
        for (const k of ["file", "number", "enc", "bom", "stamp", "views"]) doc[k] = tab[k];
        chosenLang = L.LANGS[tab.lang] ? tab.lang : "";
        reader.marks = tab.marks;
        kept = draft;
        if (!draft) { open(); return; }
        keptReader.command = Proc.run([io, "kept", key]);
        keptReader.running = true;
    }
    function reload(): void { outside = false; open(); }
    function keepMine(): void { outside = false; stamp = "any"; T.markLost(buf); touched(); }
    function save(path: string, force: bool): bool {
        if (saving || !ready || hex) return false;
        saving = true;
        writer.target = path || file;
        writer.mark = T.state(buf);
        writer.body = T.text(buf);
        writer.command = [io, "save", writer.target, enc, bom ? "1" : "0", force || writer.target !== file ? "any" : stamp];
        writer.stdinEnabled = true;
        writer.running = true;
        return true;
    }
    function look(): void {
        if (!file || !ready || hex || saving || outside || stamp === "any") return;
        stamper.command = Proc.run([io, "stamp", file]);
        stamper.running = true;
    }
    function flush(): void { if (keepTimer.running) { keepTimer.stop(); keepNow(); } }
    function keepNow(): void {
        if (keeping) { again = true; return; }
        if (!changed && !kept) return;
        keeping = true;
        keeper.dropping = !changed;
        keeper.body = changed ? T.text(buf) : "";
        keeper.command = [io, changed ? "keep" : "drop", key];
        keeper.stdinEnabled = true;
        keeper.running = true;
    }
    function forget(): void {
        keepTimer.stop();
        Quickshell.execDetached([io, "drop", key]);
    }

    Process {
        id: reader
        property var marks: []
        property var got: null
        stdout: StdioCollector { onStreamFinished: reader.got = E.parseOpen(text) }
        onExited: code => {
            const g = got;
            got = null;
            if (code === 4 && !doc.ready) { doc.hex = true; doc.binary = true; doc.writable = false; doc.ready = true; doc.rev++; return; }
            if (code !== 0 || !g) { doc.trouble = E.trouble(code || 1); doc.refused(doc.trouble); return; }
            const old = doc.ready ? doc.buf.marks : marks;
            doc.buf = T.create(g.text);
            doc.buf.marks = old.filter(m => m < doc.buf.lines.length);
            doc.enc = g.enc; doc.bom = g.bom; doc.stamp = g.stamp; doc.writable = g.writable;
            doc.trouble = "";
            doc.named();
            doc.ready = true;
            doc.touched();
        }
    }
    Process {
        id: keptReader
        stdout: StdioCollector {
            onStreamFinished: {
                doc.buf = T.create(text);
                doc.buf.marks = reader.marks.filter(m => m < doc.buf.lines.length);
                T.markLost(doc.buf);
                doc.named();
                doc.ready = true;
                doc.changed = true;
                doc.rev++;
                doc.look();
            }
        }
    }
    Process {
        id: writer
        property string target: ""
        property string body: ""
        property string fresh: ""
        property int mark: 0
        onStarted: { write(body); body = ""; stdinEnabled = false; }
        stdout: StdioCollector { onStreamFinished: writer.fresh = text.trim() }
        onExited: code => {
            doc.saving = false;
            if (code !== 0) {
                if (code === 3) doc.outside = true;
                doc.refused(E.trouble(code));
                return;
            }
            const other = doc.file !== target;
            doc.file = target;
            if (other) doc.named();
            doc.stamp = fresh;
            doc.writable = true;
            doc.outside = false;
            doc.buf.saved = mark;
            doc.buf.typedAt = 0;
            doc.touched();
            doc.saved();
        }
    }
    Process {
        id: stamper
        stdout: StdioCollector {
            onStreamFinished: {
                const now = text.trim();
                if (!now || now === doc.stamp || doc.saving) return;
                if (doc.changed || now === "none") { doc.outside = true; if (now === "none") { T.markLost(doc.buf); doc.touched(); } }
                else doc.reload();
            }
        }
    }
    Process {
        id: keeper
        property string body: ""
        property bool dropping: false
        onStarted: { write(body); body = ""; stdinEnabled = false; }
        onExited: code => {
            doc.keeping = false;
            if (code === 0) doc.kept = !dropping;
            else doc.refused("failed");
            if (doc.again) { doc.again = false; doc.keepNow(); }
            doc.kepting();
        }
    }
    Timer { id: keepTimer; interval: doc.buf.lines.length > 200000 ? 15000 : 1200; onTriggered: doc.keepNow() }
    FileView {
        path: doc.file
        preload: false
        printErrors: false
        watchChanges: doc.file !== ""
        onFileChanged: settle.restart()
    }
    Timer { id: settle; interval: 300; onTriggered: doc.look() }
}
