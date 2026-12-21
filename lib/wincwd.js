const SHELLS = ["fish", "bash", "zsh", "sh", "dash", "nu", "elvish", "xonsh", "ksh", "tcsh", "ion"];
function pick(psText, rootPid) {
    const root = Number(rootPid);
    if (!Number.isInteger(root) || root <= 0) return null;
    const procs = [], kids = {};
    for (const line of String(psText || "").split("\n")) {
        const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S.*?)\s*$/.exec(line);
        if (!m) continue;
        const p = { pid: +m[1], ppid: +m[2], age: +m[3], comm: m[4] };
        procs.push(p);
        (kids[p.ppid] = kids[p.ppid] || []).push(p);
    }
    if (!procs.some(p => p.pid === root)) return null;
    let best = null;
    const stack = (kids[root] || []).slice();
    while (stack.length) {
        const p = stack.pop();
        if (SHELLS.indexOf(p.comm) >= 0 && (!best || p.age < best.age)) best = p;
        for (const k of kids[p.pid] || []) stack.push(k);
    }
    return best ? best.pid : root;
}
function here(dir, term) {
    return ["sh", "-c", 'cd -- "$1" 2>/dev/null || cd; exec "$2"', "sh", String(dir || ""), String(term || "kitty")];
}

if (typeof module !== "undefined") module.exports = { SHELLS, pick, here };
