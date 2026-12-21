pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/syslocale.js" as Lc

Singleton {
    id: root

    property var locales: []
    property var choice: ({})
    property var env: ({})
    property bool loaded: false
    property bool changed: false
    readonly property string file: Paths.configHome + "/environment.d/60-sell-locale.conf"

    function inUse(key: string): string {
        return env[key] || Quickshell.env(key) || env.LANG || Quickshell.env("LANG") || "C";
    }
    function ensure(): void { if (!reader.running) reader.running = true; }
    function set(key: string, value: string): void {
        const c = Object.assign({}, choice);
        if (value) c[key] = value; else delete c[key];
        choice = c;
        writer.pending = Lc.serialize(c, locales);
        writer.running = true;
        changed = true;
    }

    Process {
        id: reader
        command: ["sh", "-c", Lc.READ_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                const r = Lc.parse(text);
                root.locales = r.locales;
                root.choice = r.file;
                root.env = r.env;
                root.loaded = true;
            }
        }
    }
    Process {
        id: writer
        property string pending: ""
        command: ["sh", "-c", Lc.WRITE_SH, "sh", root.file]
        stdinEnabled: true
        onStarted: { write(pending); stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
