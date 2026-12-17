pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/places.js" as Pl
import "../lib/opener.js" as Open

// 6.49: folders for the launcher — home, the XDG user dirs, GTK bookmarks, the folders of recent
// files, the drives (lib/places.js). Nothing is read until the launcher asks (ensure: 2+ letters
// typed in apps mode); then the two small files are watched.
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
