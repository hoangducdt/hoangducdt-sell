const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const T = require("../lib/templates.js");

const pal = { m3primary: "#7FA9CC", m3surface: "#101418", bad: "red" };

test("parse: the header line in any comment style is found (first 5 lines) and removed", () => {
    assert.deepEqual(T.parse("# sell-output: ~/.config/btop/themes/sell.theme\ntheme[main_bg]=\"{{m3surface}}\"\n"),
        { output: "~/.config/btop/themes/sell.theme", body: "theme[main_bg]=\"{{m3surface}}\"\n" });
    assert.equal(T.parse("/* sell-output: ~/.config/vesktop/themes/sell.css */\n:root{}").output, "~/.config/vesktop/themes/sell.css");
    assert.equal(T.parse("<!-- sell-output: ~/a.xml -->\n<x/>").output, "~/a.xml");
    assert.equal(T.parse("a\nb\nc\nd\ne\n# sell-output: ~/late").output, "");
    assert.deepEqual(T.parse(""), { output: "", body: "" });
});

test("resolveOutput: only inside home; no '..', not the templates folder nor the shell's own config / state", () => {
    const H = "/home/u", TD = "/home/u/.config/hoangducdt/templates";
    assert.equal(T.resolveOutput("~/.config/btop/themes/sell.theme", H, TD), "/home/u/.config/btop/themes/sell.theme");
    assert.equal(T.resolveOutput("$HOME/x.css", H, TD), "/home/u/x.css");
    assert.equal(T.resolveOutput("/home/u/y", H, TD), "/home/u/y");
    for (const bad of ["/etc/passwd", "~/../v/x", "~/a/./b", "~", "~/dir/", "relative/x", "/home/user2/x", "~/.config/hoangducdt/templates/t", "~/.config/hoangducdt/config.json", "~/.local/state/hoangducdt/x", ""])
        assert.equal(T.resolveOutput(bad, H, TD), null, bad);
});

test("render: #hex, .strip, .rgb, mode; unknown or non-colour names left as written and listed", () => {
    const r = T.render("bg={{m3surface}} fg={{ m3primary.strip }} rgb({{m3primary.rgb}}) {{mode}} {{nope}} {{bad}} {{nope}}", pal, "dark");
    assert.equal(r.text, "bg=#101418 fg=7fa9cc rgb(127, 169, 204) dark {{nope}} {{bad}} {{nope}}");
    assert.deepEqual(r.unknown, ["nope", "bad"]);
    assert.equal(T.render("{{mode}}", pal, "light").text, "light");
});

test("the bundled example templates parse and render with the real palette roles", () => {
    const dir = path.join(__dirname, "..", "templates", "apps");
    const roles = require("../lib/palette.js");
    const files = fs.readdirSync(dir);
    assert.ok(files.length >= 3);
    const sample = roles.DEFAULT_DARK, term = require("../lib/export.js").terminalPalette(sample, "dark");
    for (const f of files) {
        const p = T.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        assert.ok(T.resolveOutput(p.output, "/home/u", "/home/u/.config/hoangducdt/templates"), f + ": output");
        assert.deepEqual(T.render(p.body, sample, "dark", term).unknown, [], f + ": unknown names");
    }
});

// scripts/template-write.sh, run for real in a throwaway HOME
const { spawnSync } = require("node:child_process");
const os = require("node:os");
const SCRIPT = path.join(__dirname, "..", "scripts", "template-write.sh");
function write(home, out, content) {
    return spawnSync("bash", [SCRIPT, out], { input: content, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } });
}

test("template-write: writes inside home, backs up a file it did not write, rewrites its own without a backup", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
    const out = path.join(home, ".config", "my app", "sell.theme");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, "the user's own file\n");
    assert.equal(write(home, out, "a\n").status, 0);
    assert.equal(fs.readFileSync(out, "utf8"), "a\n");
    const bdir = path.join(home, ".local", "state", "hoangducdt", "template-backups");
    assert.deepEqual(fs.readdirSync(bdir).map(f => fs.readFileSync(path.join(bdir, f), "utf8")), ["the user's own file\n"]);
    assert.equal(write(home, out, "b\n").status, 0);           // ours: no second backup
    assert.equal(fs.readFileSync(out, "utf8"), "b\n");
    assert.equal(fs.readdirSync(bdir).length, 1);
    assert.equal(write(home, out, "b\n").status, 0);           // same content: untouched
});

test("template-write: refuses paths outside home (also through a symlink) and the shell's own files", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-out-"));
    fs.symlinkSync(outside, path.join(home, "link"));
    for (const p of [path.join(outside, "x"), path.join(home, "link", "x"), path.join(home, ".config", "hoangducdt", "config.json"), path.join(home, "a", "..", "..", "x")]) {
        const r = write(home, p, "x\n");
        assert.equal(r.status, 2, p);
    }
    assert.deepEqual(fs.readdirSync(outside), []);
});

// audit 7 R1#L1 / R4#F2: the file a template replaced came out 0644 whatever it was; backups piled up
// without end; a ~/.config/hoangducdt that is a symlink let a template write the shell's own files;
// and nothing ever took an output away again (templates off, a template deleted, the shell removed)
test("template-write: keeps the file's mode, at most 30 backups per name (audit 7 R1#L1)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
    const out = path.join(home, "secret.conf");
    fs.writeFileSync(out, "mine\n", { mode: 0o600 });
    assert.equal(write(home, out, "a\n").status, 0);
    const bdir = path.join(home, ".local", "state", "hoangducdt", "template-backups");
    for (let i = 0; i < 35; i++) fs.writeFileSync(path.join(bdir, `secret.conf.2026010${Math.floor(i / 10)}-0000${String(i % 10).padStart(2, "0")}`), "old\n");
    // the mode is checked and the user's edit written through one descriptor (no path checked, then written)
    const fd = fs.openSync(out, "r+");
    try {
        assert.equal(fs.fstatSync(fd).mode & 0o777, 0o600);
        fs.ftruncateSync(fd, 0);
        fs.writeSync(fd, "edited by the user\n", 0);
    } finally { fs.closeSync(fd); }
    assert.equal(write(home, out, "b\n").status, 0);
    const kept = fs.readdirSync(bdir).filter(f => f.startsWith("secret.conf."));
    assert.equal(kept.length, 30);
    assert.ok(kept.some(f => fs.readFileSync(path.join(bdir, f), "utf8") === "edited by the user\n"), "the newest backup kept");
});

test("template-write: a ~/.config/hoangducdt that is a symlink is still the shell's own folder (audit 7 R1#L1)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
    fs.mkdirSync(path.join(home, "dotfiles", "hoangducdt"), { recursive: true });
    fs.mkdirSync(path.join(home, ".config"));
    fs.symlinkSync(path.join(home, "dotfiles", "hoangducdt"), path.join(home, ".config", "hoangducdt"));
    const r = write(home, path.join(home, ".config", "hoangducdt", "config.json"), "x\n");
    assert.equal(r.status, 2);
    assert.deepEqual(fs.readdirSync(path.join(home, "dotfiles", "hoangducdt")), []);
});

test("template-write --prune: outputs not kept are removed when unchanged since written; edited ones stay (audit 7 R4#F2)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
    const a = path.join(home, "a.conf"), b = path.join(home, "b.conf"), c = path.join(home, "c.conf");
    for (const f of [a, b, c]) assert.equal(write(home, f, "x\n").status, 0);
    fs.writeFileSync(c, "edited\n");
    const prune = (...keep) => spawnSync("bash", [SCRIPT, "--prune", ...keep], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } });
    assert.equal(prune(a).status, 0);
    assert.ok(fs.existsSync(a), "kept");
    assert.ok(!fs.existsSync(b), "ours, unchanged: removed");
    assert.equal(fs.readFileSync(c, "utf8"), "edited\n", "edited by the user: left");
    const rec = fs.readFileSync(path.join(home, ".local/state/hoangducdt/templates.md5"), "utf8");
    assert.match(rec, /a\.conf/);
    assert.doesNotMatch(rec, /[bc]\.conf/);
    assert.equal(prune().status, 0);           // templates off / the shell removed: every one
    assert.ok(!fs.existsSync(a));
});

test("templates off, a template deleted, the shell uninstalled: outputs taken away (audit 7 R4#F2)", () => {
    const te = fs.readFileSync(path.join(__dirname, "..", "services/ThemeExport.qml"), "utf8");
    assert.match(te, /if \(Config\.get\("appearance\.export\.templates", true\)\) Templates\.run\(\);\s*else Templates\.prune\(\);/);
    const ts = fs.readFileSync(path.join(__dirname, "..", "services/Templates.qml"), "utf8");
    assert.match(ts, /template-write\.sh", "--prune"/);
    // (through bash: a script without its x bit never starts and the queue stalls — audit 7)
    assert.match(ts, /writer\.command = \["bash", Quickshell\.shellDir \+ "\/scripts\/template-write\.sh", out\]/);
    const inst = fs.readFileSync(path.join(__dirname, "..", "scripts/install.sh"), "utf8");
    assert.match(inst, /template-write\.sh" --prune/);
});

// audit 8 R1#M1: templates.md5 was read, changed and written back with no lock — two writes at once
// (a run while the prune of another ran, templates turned off mid-run) lost records, and a file whose
// record was lost was never pruned. One writer at a time; the record replaced in one move.
test("template-write: writes at the same time keep every record; a prune with them leaves nothing behind", async () => {
    const { spawn } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "hd-tw-"));
    try {
        const env = { ...process.env, HOME: home, XDG_STATE_HOME: path.join(home, "state"), XDG_CONFIG_HOME: path.join(home, "cfg") };
        const one = (args, input) => new Promise(res => {
            const p = spawn("bash", [SCRIPT, ...args], { env });
            p.stdin.end(input || "");
            p.on("close", res);
        });
        const outs = Array.from({ length: 24 }, (_, i) => path.join(home, "out", "f" + i));
        await Promise.all(outs.map((o, i) => one([o], "c" + i)));
        const rec = fs.readFileSync(path.join(home, "state/hoangducdt/templates.md5"), "utf8").trim().split("\n");
        assert.equal(rec.length, outs.length, "records: " + rec.length);
        await one(["--prune"]);
        assert.deepEqual(fs.readdirSync(path.join(home, "out")), []);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
// …and the shell turning templates off while a run was writing: the run went on writing after the
// prune, and nothing pruned again
test("Templates.qml: turned off mid-run, the run stops and everything written is pruned after it", () => {
    const s = fs.readFileSync(path.join(__dirname, "../services/Templates.qml"), "utf8");
    assert.match(s, /function prune\(\): void \{\s*if \(off\) return;\s*off = true; again = false; queue = \[\]; pruned = false;\s*pruneAll\(\);/);
    assert.match(s, /function pruneAll\(\): void \{\s*if \(!off \|\| pruned \|\| lister\.running \|\| reader\.running \|\| writer\.running \|\| pruner\.running\) return;/);
    assert.match(s, /function next\(\): void \{\s*if \(off\) \{ pruneAll\(\); return; \}/);
    assert.match(s, /onExited: \{ if \(root\.off\) root\.pruneAll\(\); else if \(root\.again\)/);
});

// audit 9 R1-L6: --prune looked for the record before taking the lock, so a prune next to the first write
// found none and pruned nothing. (Also said: killed, it left its work folder in /tmp — not so: bash runs
// the EXIT trap on SIGTERM / SIGINT / SIGHUP; kept as a check.)
test("template-write: killed, it leaves nothing behind; --prune waits for the lock before reading (audit 9)", async () => {
    const { spawn } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "hd-tw-"));
    try {
        const tmpd = path.join(home, "tmp"); fs.mkdirSync(tmpd);
        const env = { ...process.env, HOME: home, TMPDIR: tmpd, XDG_STATE_HOME: path.join(home, "state"), XDG_CONFIG_HOME: path.join(home, "cfg") };
        const p = spawn("bash", [SCRIPT, path.join(home, "out", "a")], { env });
        p.stdin.write("half");
        await new Promise(r => setTimeout(r, 400));
        p.kill("SIGTERM");
        p.stdin.end();
        await new Promise(r => p.on("close", r));
        assert.deepEqual(fs.readdirSync(tmpd), [], "work folder removed");
        assert.ok(!fs.existsSync(path.join(home, "out", "a")), "nothing written");
        const s = fs.readFileSync(SCRIPT, "utf8");
        const pr = s.slice(s.indexOf('= --prune ]'));
        assert.ok(pr.indexOf("lock") < pr.indexOf('[ -f "$rec" ]'), "lock before the record is read");
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("terminal colours (6.15): term0…term15 for templates, the same ones kitty gets", () => {
    const E = require("../lib/export.js");
    const roles = require("../lib/palette.js");
    const t = E.terminalPalette(roles.DEFAULT_DARK, "dark");
    assert.equal(Object.keys(t).length, 16);
    const kittyLines = E.kitty(roles.DEFAULT_DARK, "dark").split("\n");
    for (let i = 0; i < 16; i++) assert.ok(kittyLines.indexOf("color" + i + " " + t["term" + i]) >= 0, "term" + i);
    assert.equal(T.render("{{term1.strip}}", roles.DEFAULT_DARK, "dark", t).text, t.term1.slice(1));
});

test("6.15: the bundled examples cover the terminals, nvim and pywal", () => {
    const files = fs.readdirSync(path.join(__dirname, "..", "templates", "apps"));
    for (const f of ["alacritty.toml", "foot.ini", "ghostty", "wezterm.toml", "nvim.lua", "pywal.json"]) assert.ok(files.indexOf(f) >= 0, f);
});
