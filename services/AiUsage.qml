pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/aiusage.js" as U
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var have: ({})
    property var usage: ({})
    property int users: 0
    readonly property int agyMinutes: Math.max(1, Number(Config.get("aiUsage.agyMinutes", 5)) || 5)
    readonly property string claudeFile: Paths.cacheDir + "/ai-usage/claude.json"
    readonly property string probe: Quickshell.shellDir + "/scripts/ai-usage-probe.sh"
    property bool codexServer: false
    function pollServers(): void {
        if (have.agy && !agyProc.running) agyProc.running = true;
        if (have.claude && !claudeProc.running) claudeProc.running = true;
        if (have.codex && !codexServerProc.running) codexServerProc.running = true;
    }

    function acquire(): void { users++; if (users === 1) refresh(); }
    function release(): void { users = Math.max(0, users - 1); }
    function put(tool: string, u: var): void {
        if (!u) return;
        const d = Object.assign({}, usage); d[tool] = u; usage = d;
    }
    property bool once: false
    function refresh(): void {
        once = true;
        if (!haveProc.running) haveProc.running = true;
        if (have.codex && !codexServer && !codexProc.running) codexProc.running = true;
        pollServers();
        if (have.claude) claudeView.reload();
    }
    property bool claudeHooked: false
    property bool hookBusy: false
    property string hookError: ""
    readonly property string hookScript: Quickshell.shellDir + "/scripts/claude-statusline.sh"
    function checkHook(): void { if (!hookProc.running) { hookProc.command = [hookScript, "status"]; hookProc.running = true; } }
    function setHook(on: bool): void {
        if (hookProc.running) return;
        hookBusy = true; hookError = "";
        hookProc.command = [hookScript, on ? "enable" : "disable"]; hookProc.running = true;
    }
    Process {
        id: hookProc
        stdout: StdioCollector { id: hookOut }
        stderr: StdioCollector { id: hookErr }
        onExited: code => {
            const mode = command[1];
            if (mode === "status") { root.claudeHooked = hookOut.text.trim() === "on"; return; }
            root.hookBusy = false;
            root.hookError = code === 0 ? "" : (hookErr.text.trim() || ("exit " + code));
            root.checkHook();
        }
    }

    function state(): string {
        const out = {};
        for (const t of ["claude", "codex", "antigravity"]) out[t] = U.summary(usage[t] ?? null, Date.now());
        return JSON.stringify({ have, out });
    }

    Process {
        id: haveProc
        command: Proc.haveArgv(["claude", "codex", "agy"])
        stdout: StdioCollector {
            onStreamFinished: {
                root.have = Proc.present(text);
                if (root.users === 0 && !root.once) return;
                root.once = false;
                if (root.have.codex && !root.codexServer) codexProc.running = true;
                root.pollServers();
                if (root.have.claude) claudeView.reload();
            }
        }
    }
    Process {
        id: codexProc
        command: ["sh", "-c", 'd="${CODEX_HOME:-$HOME/.codex}/sessions"; for day in $(ls -dt "$d"/*/*/* 2>/dev/null | head -n 3); do '
            + 'for f in $(ls -t "$day"/*.jsonl 2>/dev/null | head -n 5); do l=$(grep -F "\\"rate_limits\\":{" "$f" | tail -n 1); '
            + '[ -n "$l" ] && { printf "%s" "$l"; exit 0; }; done; done; :']
        stdout: StdioCollector { onStreamFinished: root.put("codex", U.parseCodex(text, Date.now())) }
    }
    Process {
        id: agyProc
        command: Proc.guarded(Proc.run(["timeout", "30", "agy", "usage", "--json"]))
        stdout: StdioCollector {
            onStreamFinished: {
                try { root.put("antigravity", U.parseAgy(JSON.parse(text), Date.now())); } catch (e) {}
            }
        }
    }
    Process {
        id: claudeProc
        command: Proc.guarded([root.probe, "claude"])
        stdout: StdioCollector {
            onStreamFinished: { try { root.put("claude", U.parseClaudeUsage(JSON.parse(text), Date.now())); } catch (e) {} }
        }
    }
    Process {
        id: codexServerProc
        command: Proc.guarded([root.probe, "codex"])
        stdout: StdioCollector {
            onStreamFinished: {
                let u = null;
                try { u = U.parseCodexServer(JSON.parse(text), Date.now()); } catch (e) {}
                root.codexServer = !!u;
                if (u) root.put("codex", u);
                else if (!codexProc.running) codexProc.running = true;
            }
        }
    }
    FileView {
        id: claudeView
        path: root.have.claude ? root.claudeFile : ""
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: { try { root.put("claude", U.parseClaude(JSON.parse(text()), Date.now())); } catch (e) {} }
    }
    Timer {
        interval: 60000; repeat: true; running: root.users > 0 && !Idle.screensOff && !ShellState.locked
        onTriggered: if (root.have.codex && !root.codexServer && !codexProc.running) codexProc.running = true
    }
    Timer {
        interval: root.agyMinutes * 60000; repeat: true; running: root.users > 0 && !Idle.screensOff && !ShellState.locked
        onTriggered: root.pollServers()
    }
    property real now: Date.now()
    Timer { interval: 30000; repeat: true; running: root.users > 0; onTriggered: root.now = Date.now() }
}
