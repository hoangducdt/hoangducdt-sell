pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Emoji list (assets/data/emoji.json, 48 KB, generated from Python's unicodedata).
Singleton {
    id: root

    property var list: []   // [[char, name], ...]
    property bool requested: false

    function ensure(): void {
        requested = true;
    }
    function copy(ch: string): void {
        Quickshell.execDetached(["wl-copy", "--", ch]);
    }

    FileView {
        id: file
        path: Quickshell.shellDir + "/assets/data/emoji.json"
        onLoaded: { try { root.list = JSON.parse(text()); } catch (e) {} }
    }
}
