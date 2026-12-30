pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/filepick.js" as P
import "../lib/filebrowser.js" as FB
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool busy: proc.running
    property var callback: null
    property bool many: false

    function pick(opts: var, cb: var): void {
        if (proc.running) return;
        const o = opts || {};
        callback = cb;
        many = !!o.multiple && !o.save && !o.folder;
        proc.command = P.pickerArgv(Quickshell.shellDir, o, Quickshell.env("HOME"), FB.encode);
        proc.running = true;
    }

    Process {
        id: proc
        stdout: StdioCollector {
            onStreamFinished: {
                const cb = root.callback;
                root.callback = null;
                const bad = P.pickerError(text);
                if (bad) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Chưa dựng tiến trình nền của app Tệp (scripts/files-build.sh)"), bad));
                if (cb) cb(root.many ? P.pickerPaths(text) : P.pickerPath(text));
            }
        }
    }
}
