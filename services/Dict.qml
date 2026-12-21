pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/dict.js" as D
import "../lib/traytip.js" as TT

Singleton {
    id: root

    property string word: ""
    property string shown: ""
    property var groups: []
    property string state: ""
    property var cache: ({})
    property var order: []

    function query(t: string): void {
        const w = D.validWord(t) ?? "";
        if (w === word) return;
        word = w;
        if (!w) { debounce.stop(); shown = ""; groups = []; state = ""; return; }
        if (cache[w]) { debounce.stop(); show(w, cache[w]); return; }
        state = "busy";
        debounce.restart();
    }
    function show(w: string, g: var): void { shown = w; groups = g; state = g.length ? "ok" : "none"; }
    function remember(w: string, g: var): void {
        const c = Object.assign({}, cache), o = order.filter(x => x !== w).concat([w]);
        c[w] = g;
        while (o.length > 20) delete c[o.shift()];
        cache = c;
        order = o;
    }
    function openPage(w: string): void { const u = D.pageUrl(w); if (u) Qt.openUrlExternally(u); }

    property bool pending: false
    function start(): void {
        if (proc.running) { pending = true; proc.running = false; return; }
        if (!word) return;
        proc.ranFor = word;
        proc.command = D.argv(word);
        proc.running = true;
    }
    Timer { id: debounce; interval: 400; onTriggered: root.start() }
    Process {
        id: proc
        property string ranFor: ""
        onRunningChanged: if (!running && root.pending) { root.pending = false; root.start(); }
        stdout: StdioCollector { id: sout }
        onExited: code => {
            if (ranFor !== root.word) return;
            if (code !== 0 && code !== 22) { root.shown = ranFor; root.groups = []; root.state = "error"; return; }
            const g = code === 0 ? D.parse(sout.text, I18n.lang, TT.plain) : [];
            root.remember(ranFor, g);
            root.show(ranFor, g);
        }
    }
}
