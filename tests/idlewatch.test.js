const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");

// Quickshell 0.3.2's IdleMonitor keeps the timeout it was created with: Config loads after it, so
// a bare one ignored idle.* (screen off, dim, lock) until the shell restarted (4.7.1). Every use
// goes through components/IdleWatch.qml, which makes a new monitor whenever the timeout changes.
test("no bare IdleMonitor outside components/IdleWatch.qml", () => {
    const root = path.join(__dirname, "..");
    const bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|\.git/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml") && !p.endsWith(path.join("components", "IdleWatch.qml"))
                 && /^\s*IdleMonitor\s*\{/m.test(fs.readFileSync(p, "utf8"))) bad.push(path.relative(root, p)); } };
    for (const d of ["modules", "services", "components", "shell.qml"].map(x => path.join(root, x)))
        fs.statSync(d).isDirectory() ? walk(d) : (/^\s*IdleMonitor\s*\{/m.test(fs.readFileSync(d, "utf8")) && bad.push("shell.qml"));
    assert.deepEqual(bad, []);
    const w = fs.readFileSync(path.join(root, "components/IdleWatch.qml"), "utf8");
    assert.match(w, /model:[^\n]*timeout/);          // recreated when the timeout changes
});
