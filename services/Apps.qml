pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/fuzzy.js" as Fz
import "../lib/launcher.js" as L

// Desktop applications with launch-frequency ranking and a recent list
// (~/.local/state/hoangducdt/apps.json: { counts, recent }; the old counts-only file is migrated).
Singleton {
    id: root

    readonly property var list: DesktopEntries.applications.values.filter(a => !a.noDisplay)
    property var usage: ({ counts: {}, recent: [] })
    readonly property var counts: usage.counts
    readonly property var pinned: Config.get("launcher.pinned", [])

    function byId(id: string): var { return list.find(a => a.id === id) ?? null; }
    // The entry for an app id (heuristic: also a window's app_id / a command name). Reads `list`, so a binding
    // using it runs again after a rescan — a rescan destroys the old entry objects (a binding holding one
    // would stay null until something else changed).
    function lookup(id: string): var { return list && id ? (L.steamEntry(id, list) ?? DesktopEntries.heuristicLookup(id)) : null; }
    function query(q: string): var {
        return Fz.rank(q, list, a => [a.name, a.genericName, a.id, (a.keywords ?? []).join(" ")], a => counts[a.id] ?? 0);
    }
    function recent(): var { return usage.recent.map(id => byId(id)).filter(a => a); }
    function pinnedApps(): var { return pinned.map(id => byId(id)).filter(a => a); }
    function inCategory(cat: string): var {
        return list.filter(a => L.categoryOf(a.categories) === cat).sort((x, y) => x.name.localeCompare(y.name));
    }
    function togglePin(id: string): void { Config.set("launcher.pinned", L.togglePin(pinned, id)); }

    function record(id: string): void {
        usage = L.recordLaunch(usage, id, Date.now());
        store.setText(JSON.stringify(usage));
    }
    // Runs a desktop entry (or one of its actions) like DesktopEntry.execute(), plus the login shell's
    // environment (LoginEnv, roadmap 2.4); Terminal=true entries inside the chosen terminal (execute() doesn't).
    function exec(entry: var, action: var): void {
        const what = action ?? entry;
        if (!what?.command?.length) { what?.execute(); return; }
        LoginEnv.launch({
            command: entry.runInTerminal ? L.terminalArgv(Config.terminal(), what.command) : what.command,
            workingDirectory: entry.workingDirectory || Quickshell.env("HOME")
        });
    }
    // 6.10: an app that already has a window → jump to it (again: the next of its windows);
    // launcher.focusRunning off, or launchNew (Ctrl+Enter in the launcher) → always a new one
    function launch(entry: var): void {
        const id = Config.get("launcher.focusRunning", true) ? L.launchTarget(entry, Niri.windows, Niri.focusedWindow?.id ?? -1) : null;
        record(entry.id);
        if (id !== null) Niri.focusWindow(id);
        else exec(entry, null);
    }
    function launchNew(entry: var): void {
        record(entry.id);
        exec(entry, null);
    }
    function runAction(entry: var, action: var): void {
        record(entry.id);
        exec(entry, action);
    }

    FileView {
        id: store

        path: Paths.stateDir + "/apps.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            try { root.usage = L.normaliseUsage(JSON.parse(text())); } catch (e) {}
        }
    }
}
