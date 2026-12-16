pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/niri.js" as N
import "../lib/proc.js" as Proc
import "../lib/kbrules.js" as K

// Live niri state from `niri msg --json event-stream`. Logic lives in lib/niri.js.
Singleton {
    id: root

    readonly property bool available: !!Quickshell.env("NIRI_SOCKET")
    property var state: N.create()
    // a screenshot was taken (path "" = only copied to the clipboard)
    signal screenshotCaptured(string path)

    readonly property var workspaces: state.workspaces
    // the output of the focused workspace ("" before niri answered)
    readonly property string focusedOutput: workspaces.find(w => w.is_focused)?.output ?? ""
    readonly property var windows: state.windows
    // 6.3.1: a window out of sight asks for attention (a download done, a build, a bell) → a
    // notification whose "Open" focuses it (notifications.urgentWindows)
    property var seenWindows: null    // null until niri's first window list (urgent ones then are old news)
    onWindowsChanged: {
        const fresh = seenWindows === null ? [] : N.newlyUrgent(seenWindows, windows);
        seenWindows = windows;
        if (!fresh.length || !Config.get("notifications.urgentWindows", true)) return;
        for (const w of fresh) urgentNote.createObject(root, { win: w });
    }
    Component {
        id: urgentNote
        Process {
            id: un
            property var win: ({})
            running: true
            command: Proc.run(Proc.notifyArgv(un.win.title || un.win.app_id || I18n.tr("Cửa sổ"), I18n.tr("Đang cần bạn chú ý"),
                { icon: un.win.app_id || "dialog-information", actions: ["open=" + I18n.tr("Mở")] }))
            stdout: StdioCollector {
                onStreamFinished: { if (text.trim() === "open") root.focusWindow(un.win.id); un.destroy(); }
            }
        }
    }
    readonly property var focusedWindow: N.focusedWindow(state)
    readonly property string keyboardLayout: N.keyboardLayout(state)
    // 6.63: a keyboard layout per app (kbLayout.appRules, lib/kbrules.js) — switched when another
    // window takes the focus (the focused window's state changing — title, size — does not count)
    property real kbLastFocus: -1
    onFocusedWindowChanged: {
        const w = focusedWindow;
        if (!w || w.id === kbLastFocus) return;
        kbLastFocus = w.id;
        const i = K.decide(Config.get("kbLayout.appRules", []), w, state.layouts ?? [], state.layoutIdx ?? 0);
        if (i >= 0) action("switch-layout", i);
    }
    readonly property bool overviewOpen: state.overviewOpen
    // True while the focused window covers its whole output (games, videos…).
    readonly property bool fullscreen: {
        const w = focusedWindow;
        if (!w) return false;
        const ws = workspaces.find(x => x.id === w.workspace_id);
        const scr = ws ? Quickshell.screens.find(s => s.name === ws.output) : null;
        return N.isFullscreen(w, scr);
    }

    // Per screen (bar, corners, wallpaper of THAT screen): its own active window covers it, wherever
    // the focus is (lib/niri.js fullscreenOn).
    function fullscreenOn(output: string): bool {
        return N.fullscreenOn(state, output, Quickshell.screens.find(s => s.name === output) ?? null);
    }

    // The columns an output's active workspace shows and how many hide past each edge (5.90,
    // lib/niri.js viewOf); width: the output's working area (screen minus the shell's own bands).
    // false: the running niri sends no view position for tiled windows (26.04) — the arrows can't
    // show; null: no tiled window to tell by (audit 7 R5#F1)
    readonly property var viewSupported: N.viewSupported(state)
    function viewOn(output: string, width: real): var {
        const ws = N.workspacesFor(state, output).find(w => w.is_active);
        return ws ? N.viewOf(state, ws.id, width) : null;
    }

    function workspacesFor(output: string): var {
        return N.workspacesFor(state, output);
    }
    function activeWindows(output: string): var {
        return N.activeWindows(state, output);
    }
    // 6.6 taskbar: "workspace" | "output" | "all" (lib/niri.js taskbarWindows)
    function taskbarWindows(output: string, scope: string): var {
        return N.taskbarWindows(state, output, scope);
    }
    // scrolling-layout columns of a workspace (5.60, lib/niri.js columnsOf)
    function columnsOf(workspaceId: int): var {
        return N.columnsOf(state, workspaceId);
    }
    function windowsOn(workspaceId: int): var {
        return N.windowsOn(state, workspaceId);
    }

    function action(...args): void {
        Quickshell.execDetached(["niri", "msg", "action", ...args.map(String)]);
    }
    // niri's CLI takes a per-output index, so focus the workspace's monitor first.
    function focusWorkspace(ws: var): void {
        Quickshell.execDetached(["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action focus-workspace "$2"', "sh", String(ws.output), String(ws.idx)]);
    }
    // dir: "up" | "down", on a specific output.
    function focusWorkspaceRelative(output: string, dir: string): void {
        Quickshell.execDetached(["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action "focus-workspace-$2"', "sh", output, dir === "up" ? "up" : "down"]);
    }
    function focusWindow(id: int): void {
        action("focus-window", "--id", id);
    }
    function toggleOverview(): void {
        action("toggle-overview");
    }
    function powerOffMonitors(): void {
        action("power-off-monitors");
    }
    function quit(): void {
        action("quit", "--skip-confirmation");
    }

    Process {
        id: stream

        running: root.available
        command: Proc.guarded(["niri", "msg", "--json", "event-stream"])
        stdout: SplitParser {
            onRead: line => {
                restart.failures = 0;
                const ev = N.parseLine(line);
                if (!ev) return;
                root.state = N.apply(root.state, ev);
                const shot = N.screenshotPath(ev);
                if (shot !== null) root.screenshotCaptured(shot);
            }
        }
        onExited: (code, status) => {
            if (root.available)
                restart.start();
        }
    }

    Timer {
        id: restart

        property int failures: 0
        interval: N.restartDelay(failures)
        onTriggered: { failures++; stream.running = true; }
    }
}
