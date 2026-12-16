// 6.110: tmux / zellij sessions in the launcher ("/tmux …", services/Mux.qml): list, attach in the
// terminal, new, rename ("old > new"), kill. Argv only (no shell); names that look like an option are
// left out. Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 500;
// "@tmux" / "@zellij" when the tool is on PATH, then its sessions (no server / none → nothing)
const LIST_SH =
    'if command -v tmux >/dev/null 2>&1; then echo @tmux;'
    + ' tmux list-sessions -F "#{session_name}\t#{session_windows}\t#{session_attached}\t#{session_activity}" 2>/dev/null | head -n 500; fi\n'
    + 'if command -v zellij >/dev/null 2>&1; then echo @zellij;'
    + ' zellij list-sessions --no-formatting 2>/dev/null | head -n 500; fi\n'
    + 'exit 0\n';

const TOOLS = ["tmux", "zellij"];

function _listed(n) { return typeof n === "string" && n !== "" && n.charAt(0) !== "-" && !/[\x00-\x1f\x7f]/.test(n); }
// a name we create / rename to: printable, no "/", ≤ 64; tmux also turns ":" and "." into "_"
function validName(tool, n) {
    if (typeof n !== "string" || !n.trim() || n.length > 64 || !_listed(n) || n.indexOf("/") >= 0) return false;
    return tool === "tmux" ? !/[:.]/.test(n) : tool === "zellij";
}

function parse(text) {
    const tools = [], sessions = [];
    let tool = "";
    for (const raw of String(text || "").split("\n")) {
        const line = raw.replace(/\r$/, "");
        const sec = /^@(tmux|zellij)$/.exec(line);
        if (sec) { tool = sec[1]; if (tools.indexOf(tool) < 0) tools.push(tool); continue; }
        if (!line.trim() || !tool || sessions.length >= MAX) continue;
        if (tool === "tmux") {
            const f = line.split("\t");
            if (f.length < 4 || !_listed(f[0])) continue;
            sessions.push({ tool, name: f[0], windows: parseInt(f[1], 10) || 0, attached: (parseInt(f[2], 10) || 0) > 0,
                            exited: false, info: "", activity: parseInt(f[3], 10) || 0 });
        } else {
            // "name [Created 2h ago] (current)" / "(EXITED - attach to resurrect)"; "No active … found."
            if (/^No active zellij sessions/i.test(line)) continue;
            const m = /^(.*?) \[Created (.*?)\](?: \((.*)\))?\s*$/.exec(line);
            const name = m ? m[1] : line.trim();
            if (!_listed(name) || /\s/.test(name) && !m) continue;
            const tag = m && m[3] ? m[3] : "";
            sessions.push({ tool, name, windows: 0, attached: /^current/i.test(tag), exited: /^EXITED/i.test(tag),
                            info: m ? m[2] : "", activity: 0 });
        }
    }
    return { tools, sessions };
}

function _ok(s) { return !!s && TOOLS.indexOf(s.tool) >= 0 && _listed(s.name); }
function attachArgv(s) {
    if (!_ok(s)) return null;
    return s.tool === "tmux" ? ["tmux", "attach-session", "-t", "=" + s.name] : ["zellij", "attach", s.name];
}
function killArgv(s) {
    if (!_ok(s)) return null;
    return s.tool === "tmux" ? ["tmux", "kill-session", "-t", "=" + s.name] : ["zellij", "delete-session", "--force", s.name];
}
// a zellij session that has exited cannot run an action
function renameArgv(s, to) {
    if (!_ok(s) || s.exited || !validName(s.tool, to) || to === s.name) return null;
    return s.tool === "tmux" ? ["tmux", "rename-session", "-t", "=" + s.name, to]
                             : ["zellij", "--session", s.name, "action", "rename-session", to];
}
function newArgv(tool, name) {
    if (!validName(tool, name)) return null;
    return tool === "tmux" ? ["tmux", "new-session", "-s", name] : ["zellij", "attach", "--create", name];
}

// what was typed: "<search>" or "<session> > <new name>"
function parseTerm(term) {
    const t = String(term || "");
    const i = t.indexOf(">");
    if (i < 0) return { query: t.trim(), rename: null };
    return { query: t.slice(0, i).trim(), rename: t.slice(i + 1).trim() };
}
function renameText(s) { return s.name + " > "; }

if (typeof module !== "undefined") module.exports = { MAX, LIST_SH, TOOLS, validName, parse, attachArgv, killArgv, renameArgv, newArgv, parseTerm, renameText };
