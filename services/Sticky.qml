pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/sticky.js" as S
import "../lib/proc.js" as Proc

// Sticky windows (6.38, lib/sticky.js): when an output's active workspace changes, its sticky windows are
// moved there by id without focus. Sticky = a sticky.apps rule matches (app_id or "title:<text>") or the
// window was pinned by hand (toggle(): launcher "#" Ctrl+S, `qs ipc call sticky toggle`) — the hand-pinned
// ids last for this session only (niri gives a reopened window a new id).
Singleton {
    id: root

    readonly property bool on: Config.get("sticky.enabled", true) === true
    readonly property var ruleList: S.clean(Config.get("sticky.apps", []))
    readonly property var rules: S.rules(root.ruleList)
    property var ids: ({})            // hand-pinned { window id: true }
    property var lastActive: null     // S.activeByOutput of the last workspace list (null: none seen yet)
    property bool ready: false

    function has(win: var): bool { return S.isSticky(win, root.rules, root.ids); }
    function toggle(id: int): void {
        const w = (Niri.windows ?? []).find(x => x.id === id);
        if (!w) return;
        root.ids = S.toggle(root.ids, id);
        Quickshell.execDetached(Proc.notifyArgv(
            root.ids[id] ? I18n.tr("Cửa sổ dính: %1").arg(w.title || w.app_id) : I18n.tr("Bỏ dính: %1").arg(w.title || w.app_id),
            root.ids[id] ? I18n.tr("Đi theo khi đổi workspace trên màn này.") : "",
            { urgency: "low", icon: "window-pin" }));
    }
    function toggleFocused(): void {
        const w = Niri.focusedWindow;
        if (w) root.toggle(w.id);
    }
    function follow(): void {
        if (!root.ready) return;
        const now = S.activeByOutput(Niri.workspaces);
        const changed = S.changedOutputs(root.lastActive, now);
        root.lastActive = now;
        if (!root.on) return;
        for (const m of S.moves(Niri.windows, Niri.workspaces, changed, root.rules, root.ids)) {
            const a = S.argv(m);
            if (a) Quickshell.execDetached(a);
        }
    }

    Connections {
        target: Niri
        function onWorkspacesChanged(): void { root.follow(); }
        function onWindowsChanged(): void { root.ids = S.prune(root.ids, Niri.windows); }
    }
    Component.onCompleted: { root.ready = true; root.follow(); }
}
