pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/places.js" as Pl
import "../lib/opener.js" as Open

Singleton {
    id: root

    property bool requested: false
    property var dirs: []
    property var marks: []
    readonly property var list: requested ? Pl.list({ home: Paths.home, dirs: dirs, bookmarks: marks,
        frequent: Pl.frequent(RecentFiles.list, 8), volumes: Drives.volumes }) : []

    function ensure(): void {
        if (requested) return;
        requested = true;
        RecentFiles.ensure();
        if (!Drives.listed) Drives.refresh();
    }
    function open(p: var): void {
        if (p.kind === "drive") Drives.open(p.vol);
        else {
            const argv = Open.dirArgv(p.path);
            if (argv) Quickshell.execDetached(argv);
        }
    }

    FileView {
        path: root.requested ? Paths.configHome + "/user-dirs.dirs" : ""
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.dirs = Pl.userDirs(text(), Paths.home)
        onLoadFailed: root.dirs = []
    }
    FileView {
        path: root.requested ? Paths.configHome + "/gtk-3.0/bookmarks" : ""
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.marks = Pl.bookmarks(text())
        onLoadFailed: root.marks = []
    }
}
