pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool busy: proc.running
    property var callback: null

    function pick(opts: var, cb: var): void {
        if (proc.running) return;
        const o = opts || {};
        const args = ["zenity", "--file-selection"];
        if (o.folder) args.push("--directory");
        if (o.save) args.push("--save");
        if (o.title) args.push("--title=" + o.title);
        if (o.start) args.push("--filename=" + String(o.start).replace(/^~(?=\/|$)/, Quickshell.env("HOME")) + (o.folder ? "/" : ""));
        for (const f of o.filters || []) args.push("--file-filter=" + f);
        callback = cb;
        proc.command = Proc.run(args);
        proc.running = true;
    }

    Process {
        id: proc
        stdout: StdioCollector {
            onStreamFinished: {
                const cb = root.callback;
                root.callback = null;
                if (cb) cb(Proc.chosenPath(text));
            }
        }
    }
}
