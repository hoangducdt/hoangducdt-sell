pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/recentfiles.js" as R

// Recently used files (freedesktop recently-used.xbel, kept by GTK/Qt apps and file pickers).
// Nothing is read until the launcher's "*" mode asks (ensure); each ask re-reads the file.
Singleton {
    id: root

    property var list: []   // [{ path, name, dir, mime, time }], newest first
    property bool requested: false
    readonly property int max: 80

    function ensure(): void {
        if (requested) file.reload();
        else requested = true;
    }
    function open(path: string): void {
        Quickshell.execDetached(R.openArgv(path));
    }
    function openFolder(path: string): void {
        Quickshell.execDetached(R.openArgv(path.slice(0, path.lastIndexOf("/")) || "/"));
    }

    FileView {
        id: file
        path: root.requested ? Paths.dataHome + "/recently-used.xbel" : ""
        printErrors: false
        onLoaded: root.list = R.parse(text(), root.max)
        onLoadFailed: root.list = []
    }
}
