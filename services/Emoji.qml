pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/emoji.js" as E

Singleton {
    id: root

    readonly property var list: emojis.concat(symbols)
    property var emojis: []
    property var symbols: []
    property var recent: []
    property bool requested: false

    function ensure(): void {
        requested = true;
    }
    function copy(ch: string): void {
        Clipboard.copyText(ch);
        recent = E.addRecent(recent, ch);
        recentStore.setText(JSON.stringify(recent));
    }

    FileView {
        id: file
        path: root.requested ? Quickshell.shellDir + "/assets/data/emoji.json" : ""
        onLoaded: { try { root.emojis = JSON.parse(text()); } catch (e) {} }
    }
    FileView {
        path: root.requested ? Quickshell.shellDir + "/assets/data/unicode.json" : ""
        onLoaded: { try { root.symbols = JSON.parse(text()); } catch (e) {} }
    }
    FileView {
        id: recentStore
        path: Paths.stateDir + "/emoji-recent.json"
        blockLoading: true
        printErrors: false
        atomicWrites: true
        onLoaded: root.recent = E.parseRecent(text())
    }
}
