pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/aiusage.js" as U
import "../lib/proc.js" as Proc

// 6.139.1: AI usage limits (docs/6.139.1-ai-usage-data.md) — read only while something shows them
// (acquire / release: the bar's chips): `agy usage --json`, `claude -p /usage` and `codex app-server`
// every few minutes (they ask their servers; 6.161: no session of theirs needed — scripts/ai-usage-probe.sh);
// Codex's newest session log every minute while its app-server gives nothing (older Codex); Claude Code's
// statusline file (6.139.2) when it changes.
Singleton {
    id: root

    // installed: claude, codex, agy → true
    property var have: ({})
    // tool → lib/aiusage.js usage (claude, codex, antigravity)
    property var usage: ({})
    property int users: 0
    readonly property int agyMinutes: Math.max(1, Number(Config.get("aiUsage.agyMinutes", 5)) || 5)
    readonly property string claudeFile: Paths.cacheDir + "/ai-usage/claude.json"
    readonly property string probe: Quickshell.shellDir + "/scripts/ai-usage-probe.sh"
    // codex app-server answered: its numbers are newer than any session log (which is then not read)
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
    // a refresh asked by hand (IPC) reads every source once, even with no chip shown
    property bool once: false
    function refresh(): void {
        once = true;
        if (!haveProc.running) haveProc.running = true;
        if (have.codex && !codexServer && !codexProc.running) codexProc.running = true;
        pollServers();
        if (have.claude) claudeView.reload();
    }
    // 6.139.2: Claude Code's statusLine runs scripts/claude-statusline.sh (it keeps the limits, then runs
    // the user's own statusline) — read / set through that script (backup via app-cfg-write.sh)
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

    // what each chip shows (lib/aiusage.js summary), for the IPC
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
    // the last rate_limits line of the newest Codex sessions (the last three day folders)
    Process {
        id: codexProc
        command: ["sh", "-c", 'd="${CODEX_HOME:-$HOME/.codex}/sessions"; for day in $(ls -dt "$d"/*/*/* 2>/dev/null | head -n 3); do '
            + 'for f in $(ls -t "$day"/*.jsonl 2>/dev/null | head -n 5); do l=$(grep -F "\\"rate_limits\\":{" "$f" | tail -n 1); '
            + '[ -n "$l" ] && { printf "%s" "$l"; exit 0; }; done; done; :']
        stdout: StdioCollector { onStreamFinished: root.put("codex", U.parseCodex(text, Date.now())) }
    }
    Process {
        id: agyProc
        // (capped, ends with the shell: it waits on the network)
        command: Proc.guarded(Proc.run(["timeout", "30", "agy", "usage", "--json"]))
        stdout: StdioCollector {
            onStreamFinished: {
                try { root.put("antigravity", U.parseAgy(JSON.parse(text), Date.now())); } catch (e) {}
            }
        }
    }
    // 6.161: Claude Code's /usage and Codex's account/rateLimits/read, asked with no session of theirs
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
                else if (!codexProc.running) codexProc.running = true;   // (older Codex: its session log)
            }
        }
    }
    FileView {
        id: claudeView
        path: root.have.claude ? root.claudeFile : ""
        watchChanges: true
        printErrors: false       // none until the statusline has run once (6.139.2)
        onFileChanged: reload()
        onLoaded: { try { root.put("claude", U.parseClaude(JSON.parse(text()), Date.now())); } catch (e) {} }
    }
    // (not while the screens are off or locked: nobody sees the chips — agy usage costs ~1.3 CPU-s and a
    // network call each time, audit 10 R5#3)
    Timer {
        interval: 60000; repeat: true; running: root.users > 0 && !Idle.screensOff && !ShellState.locked
        onTriggered: if (root.have.codex && !root.codexServer && !codexProc.running) codexProc.running = true
    }
    Timer {
        interval: root.agyMinutes * 60000; repeat: true; running: root.users > 0 && !Idle.screensOff && !ShellState.locked
        onTriggered: root.pollServers()
    }
    // a reset passing shows at once (the chips read summary(…, now))
    property real now: Date.now()
    Timer { interval: 30000; repeat: true; running: root.users > 0; onTriggered: root.now = Date.now() }
}
