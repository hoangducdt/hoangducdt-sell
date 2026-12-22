const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
process.env.DOT_LANG = "vi";
const root = path.join(__dirname, "..");

const included = dir => {
    const N = require("../lib/niriconf.js");
    return spawnSync("sh", ["-c", N.INCLUDES_SH, "sh", dir, N.INCLUDE_RE], { encoding: "utf8" }).stdout.trim().split("\n").map(l => l.match(/"([^"]+)"/)[1]);
};

function sandbox() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-inc-"));
    const bin = path.join(d, "bin"), home = path.join(d, "home"), dots = path.join(d, "dotfiles");
    fs.mkdirSync(bin); fs.mkdirSync(path.join(home, ".config/niri"), { recursive: true }); fs.mkdirSync(dots);
    fs.writeFileSync(path.join(dots, "config.kdl"), "// user config\n");
    fs.symlinkSync(path.join(dots, "config.kdl"), path.join(home, ".config/niri/config.kdl"));
    fs.writeFileSync(path.join(bin, "niri"), `#!/bin/sh\n[ "$1" = validate ] || exit 0\ngrep -q BAD "$3" && { echo "error: bad" >&2; exit 1; }\nexit 0\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), XDG_STATE_HOME: path.join(home, ".local/state") };
    const run = () => spawnSync("bash", [path.join(root, "scripts/niri-include.sh")], { encoding: "utf8", env });
    return { d, home, dots, run, env };
}

test("niri-include.sh: writes through niri-cfg-write.sh — symlink kept, backup in the state dir, none next to the config", () => {
    const s = sandbox();
    try {
        const r = s.run();
        assert.equal(r.status, 0, r.stderr + r.stdout);
        const cfg = path.join(s.home, ".config/niri/config.kdl");
        assert.ok(fs.lstatSync(cfg).isSymbolicLink());
        assert.match(fs.readFileSync(path.join(s.dots, "config.kdl"), "utf8"), /include "sell-binds\.kdl"/);
        assert.deepEqual(fs.readdirSync(path.join(s.home, ".config/niri")).filter(f => /backup/.test(f)), []);
        assert.ok(fs.readdirSync(path.join(s.home, ".local/state/hoangducdt/niri-backups")).some(f => f.startsWith("config.kdl-")));
        const before = fs.readFileSync(path.join(s.dots, "config.kdl"), "utf8");
        assert.equal(s.run().status, 0);
        assert.equal(fs.readFileSync(path.join(s.dots, "config.kdl"), "utf8"), before);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("niri-include.sh: when niri rejects the result, the config is never touched", () => {
    const s = sandbox();
    try {
        fs.writeFileSync(path.join(s.dots, "config.kdl"), "// BAD user config\n");
        const r = s.run();
        assert.notEqual(r.status, 0);
        assert.equal(fs.readFileSync(path.join(s.dots, "config.kdl"), "utf8"), "// BAD user config\n");
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("niri-cfg-write.sh / app-cfg-write.sh: only the newest 30 backups of a file are kept", () => {
    const s = sandbox();
    try {
        const bdir = path.join(s.home, ".local/state/hoangducdt/niri-backups");
        fs.mkdirSync(bdir, { recursive: true });
        for (let i = 0; i < 40; i++) {
            const f = path.join(bdir, "config.kdl-2020010" + String(i).padStart(2, "0"));
            fs.writeFileSync(f, "old"); const t = new Date(2020, 0, 1, 0, i); fs.utimesSync(f, t, t);
        }
        fs.writeFileSync(path.join(bdir, "other.kdl-1"), "x");
        const cfg = path.join(s.home, ".config/niri/config.kdl");
        const r = spawnSync("bash", [path.join(root, "scripts/niri-cfg-write.sh"), cfg], { input: "// new\n", encoding: "utf8", env: s.env });
        assert.equal(r.status, 0, r.stderr);
        const left = fs.readdirSync(bdir);
        assert.equal(left.filter(f => f.startsWith("config.kdl-")).length, 30);
        assert.ok(left.includes("other.kdl-1"));
        assert.ok(!left.includes("config.kdl-202001000"), "the oldest went");
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("app-cfg-write.sh gtk3/gtk4: writes gtk.css through a symlink (kept), backup made", () => {
    const s = sandbox();
    try {
        const real = path.join(s.home, "dot-gtk.css"); fs.writeFileSync(real, "/* old */\n");
        fs.mkdirSync(path.join(s.home, ".config/gtk-3.0"), { recursive: true });
        const link = path.join(s.home, ".config/gtk-3.0/gtk.css"); fs.symlinkSync(real, link);
        const r = spawnSync("bash", [path.join(root, "scripts/app-cfg-write.sh"), "gtk3"], { input: '@import url("sell.css");\n', encoding: "utf8", env: s.env });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.lstatSync(link).isSymbolicLink());
        assert.equal(fs.readFileSync(real, "utf8"), '@import url("sell.css");\n');
        assert.ok(fs.readdirSync(path.join(s.home, ".local/state/hoangducdt/cfg-backups")).some(f => f.startsWith("gtk3-")));
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("niri-include.sh: an include with properties counts as there, a commented-out one does not", () => {
    const s = sandbox(), all = ["colors", "outputs", "input", "layout", "binds"];
    try {
        const cfg = path.join(s.dots, "config.kdl");
        fs.writeFileSync(cfg, all.map(f => `include optional=true "sell-${f}.kdl"\n`).join("") + '// include "sell-autostart.kdl"\n');
        assert.equal(s.run().status, 0);
        const text = fs.readFileSync(cfg, "utf8");
        for (const f of all) assert.equal(text.split(`sell-${f}.kdl`).length - 1, 1, f);
        assert.match(text, /^include "sell-autostart\.kdl"$/m);
        assert.deepEqual(included(path.dirname(path.join(s.home, ".config/niri/config.kdl"))), all.concat(["autostart"]).map(f => `sell-${f}.kdl`));
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});
