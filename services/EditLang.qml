pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/editlang.js" as L

Singleton {
    id: root

    readonly property string file: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/hoangducdt/edit-languages.json"
    readonly property var js: L
    readonly property bool found: own.loaded
    readonly property string sample: L.SAMPLE

    FileView { id: own; path: root.file; blockLoading: true; printErrors: false }
    Component.onCompleted: L.learn(own.text())
}
