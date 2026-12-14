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
    const sample = roles.DEFAULT_DARK;
    for (const f of files) {
        const p = T.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        assert.ok(T.resolveOutput(p.output, "/home/u", "/home/u/.config/hoangducdt/templates"), f + ": output");
        assert.deepEqual(T.render(p.body, sample, "dark").unknown, [], f + ": unknown names");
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
