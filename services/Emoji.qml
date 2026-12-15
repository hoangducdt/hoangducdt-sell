pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/emoji.js" as E

// Emoji list (assets/data/emoji.json, ~180 KB: every fully-qualified emoji of Unicode emoji-test.txt —
// flags, skin tones, ZWJ sequences; scripts/gen-emoji.js). Read only when the picker is first opened.
Singleton {
    id: root

    property var list: []   // [[char, name, group index], ...]  (lib/emoji.js GROUPS)
    property var recent: []  // the ones copied, last first (kept in emoji-recent.json)
    property bool requested: false

    function ensure(): void {
        requested = true;
    }
    function copy(ch: string): void {
        Quickshell.execDetached(["wl-copy", "--", ch]);
        recent = E.addRecent(recent, ch);
        recentStore.setText(JSON.stringify(recent));
    }

    FileView {
        id: file
        // (only once the picker asks: the launcher is built at start and its emoji tab bar made this
        // singleton read ~190 KB at every start — audit 8 R5#F6)
        path: root.requested ? Quickshell.shellDir + "/assets/data/emoji.json" : ""
        onLoaded: { try { root.list = JSON.parse(text()); } catch (e) {} }
    }
    FileView {
        id: recentStore
        path: Paths.stateDir + "/emoji-recent.json"
        blockLoading: true       // (a few hundred bytes: the first tab shown depends on it)
        printErrors: false
        atomicWrites: true
        onLoaded: root.recent = E.parseRecent(text())
    }
}
