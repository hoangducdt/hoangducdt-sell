const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const B = require("../lib/browsercolors.js");

const P = { m3primary: "#aabbcc", m3onPrimary: "#001122", m3surface: "#101010", m3onSurface: "#eeeeee",
            m3surfaceContainer: "#202020", m3surfaceContainerLow: "#181818", m3surfaceContainerHigh: "#282828",
            m3surfaceContainerHighest: "#303030", m3onSurfaceVariant: "#cccccc", m3outlineVariant: "#444444",
            m3secondaryContainer: "#334455", m3onSecondaryContainer: "#ddeeff", m3error: "#ff5555" };

test("vscode: the key added to a settings.json with comments, the comments elsewhere kept", () => {
    const src = '{\n    // my font\n    "editor.fontSize": 14, /* keep */\n    "a.b": [1, 2],\n}\n';
    const out = B.vscodeApply(src, B.vscodeColors(P), null);
    assert.match(out, /\/\/ my font/);
    assert.match(out, /\/\* keep \*\//);
    const obj = JSON.parse(B.stripJsonc(out));
    assert.equal(obj["editor.fontSize"], 14);
    assert.equal(obj["workbench.colorCustomizations"]["editor.background"], "#101010");
    assert.equal(obj["workbench.colorCustomizations"]["focusBorder"], "#aabbcc");
    assert.equal(B.vscodeApply(out, B.vscodeColors(P), null), out, "applied twice: no change");
});

test("vscode: the user's own colour keys stay; off takes away only what the shell wrote last and still holds", () => {
    const C = B.vscodeColors(P);
    const src = '{ "workbench.colorCustomizations": { "terminal.ansiRed": "#ff0000", // mine\n "editor.background": "#000000" }, "x": 1 }';
    const onText = B.vscodeApply(src, C, null);
    const on = JSON.parse(B.stripJsonc(onText));
    assert.equal(on["workbench.colorCustomizations"]["terminal.ansiRed"], "#ff0000");
    assert.equal(on["workbench.colorCustomizations"]["editor.background"], "#101010");
    assert.equal(on.x, 1);
    // the user changed one of the shell's keys meanwhile: that one stays
    const edited = onText.replace('"focusBorder": "#aabbcc"', '"focusBorder": "#123456"');
    const off = JSON.parse(B.stripJsonc(B.vscodeApply(edited, null, C)));
    assert.deepEqual(off["workbench.colorCustomizations"], { "terminal.ansiRed": "#ff0000", focusBorder: "#123456" });
    assert.equal(B.vscodeApply(src, null, null), src, "off with nothing written before: untouched");
    const bare = JSON.parse(B.stripJsonc(B.vscodeApply(B.vscodeApply("{}", C, null), null, C)));
    assert.deepEqual(bare, {}, "a key the shell added alone is removed whole");
});

test("vscode: an empty / missing file gets one; a file it cannot read is left alone (null)", () => {
    const C = B.vscodeColors(P);
    assert.ok(JSON.parse(B.vscodeApply("", C, null))["workbench.colorCustomizations"]);
    assert.equal(B.vscodeApply("", null, C), "");
    assert.equal(B.vscodeApply("{ broken", C, null), null);
    assert.equal(B.vscodeApply("[1, 2]", C, null), null);
    assert.equal(B.vscodeApply('{ "workbench.colorCustomizations": 5 }', C, null), null);
});

test("stripJsonc: strings with // and /* inside are not comments; trailing commas go", () => {
    assert.deepEqual(JSON.parse(B.stripJsonc('{ "u": "http://x/*y*/", "a": [1,], }')), { u: "http://x/*y*/", a: [1] });
});

test("profiles.ini: profile folders inside the base only (relative, or absolute under it)", () => {
    const ini = "[General]\nStartWithLastProfile=1\n\n[Profile0]\nName=default\nIsRelative=1\nPath=abc.default-release\n\n"
        + "[Profile1]\nName=x\nIsRelative=0\nPath=/srv/ff/other\n\n[Profile3]\nIsRelative=0\nPath=/home/u/.mozilla/firefox/xyz.work\n\n[Profile2]\nIsRelative=1\nPath=../../etc\n\n[Install4F96]\nDefault=abc.default-release\n";
    assert.deepEqual(B.profiles(ini, "/home/u/.mozilla/firefox"), ["/home/u/.mozilla/firefox/abc.default-release", "/home/u/.mozilla/firefox/xyz.work"]);
    assert.deepEqual(B.profiles("", "/b"), []);
});

test("profilesFrom: the listing of every root's profiles.ini (\"@root <dir>\" then the file)", () => {
    const text = "@root /h/.mozilla/firefox\n[Profile0]\nIsRelative=1\nPath=a.default\n@root /h/.zen\n[Profile0]\nIsRelative=1\nPath=z.Default (release)\n";
    assert.deepEqual(B.profilesFrom(text), ["/h/.mozilla/firefox/a.default", "/h/.zen/z.Default (release)"]);
    assert.deepEqual(B.profilesFrom(""), []);
});

test("userChrome.css: one @import first (after @charset), removed when off; user.js pref added once", () => {
    const css = '@charset "UTF-8";\n#nav-bar { color: red; }\n';
    const on = B.chromeImport(css, true);
    assert.equal(on, '@charset "UTF-8";\n@import "sell-colors.css"; /* hoangducdt */\n#nav-bar { color: red; }\n');
    assert.equal(B.chromeImport(on, true), on);
    assert.equal(B.chromeImport(on, false), css);
    assert.equal(B.chromeImport("", true), '@import "sell-colors.css"; /* hoangducdt */\n');
    const js = B.userJs('user_pref("a", 1);\n');
    assert.match(js, /toolkit\.legacyUserProfileCustomizations\.stylesheets", true\)/);
    assert.equal(B.userJs(js), js);
});

test("firefoxCss: browser chrome variables from the palette", () => {
    const css = B.firefoxCss(P);
    assert.match(css, /--toolbar-bgcolor: #202020/);
    assert.match(css, /--lwt-accent-color: #101010/);
    assert.doesNotMatch(css, /undefined/);
});

test("app-cfg-write.sh firefox kinds: only a userChrome.css / user.js inside a profile root", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-ff-"));
    try {
        const cfg = path.join(d, "cfg");
        const prof = path.join(cfg, "mozilla/firefox/abc.default");
        fs.mkdirSync(path.join(prof, "chrome"), { recursive: true });
        const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: cfg, XDG_STATE_HOME: path.join(d, "state") };
        const w = (kind, file, input) => spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), kind, "--expect", "none", "--path", file], { encoding: "utf8", env, input });
        let r = w("firefox-chrome", path.join(prof, "chrome/userChrome.css"), "@import x;\n");
        assert.equal(r.status, 0, r.stderr);
        r = w("firefox-userjs", path.join(prof, "user.js"), "user_pref();\n");
        assert.equal(r.status, 0, r.stderr);
        assert.notEqual(w("firefox-chrome", path.join(d, "elsewhere/chrome/userChrome.css"), "x").status, 0);
        assert.notEqual(w("firefox-chrome", path.join(prof, "chrome/../../../../../evil/chrome/userChrome.css"), "x").status, 0);
        assert.notEqual(w("firefox-userjs", path.join(prof, "prefs.js"), "x").status, 0);
        assert.ok(!fs.existsSync(path.join(d, "evil")));
        // a userChrome.css symlinked into the user's dotfiles: written through, the link kept
        fs.mkdirSync(path.join(d, "dotfiles"));
        fs.writeFileSync(path.join(d, "dotfiles/uc.css"), "old\n");
        fs.unlinkSync(path.join(prof, "chrome/userChrome.css"));
        fs.symlinkSync(path.join(d, "dotfiles/uc.css"), path.join(prof, "chrome/userChrome.css"));
        const crypto = require("node:crypto");
        r = spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), "firefox-chrome", "--expect", crypto.createHash("md5").update("old\n").digest("hex"), "--path", path.join(prof, "chrome/userChrome.css")], { encoding: "utf8", env, input: "new\n" });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.lstatSync(path.join(prof, "chrome/userChrome.css")).isSymbolicLink());
        assert.equal(fs.readFileSync(path.join(d, "dotfiles/uc.css"), "utf8"), "new\n");
    } finally { fs.rmSync(d, { recursive: true }); }
});

// audit 10 R1#12: one "last written" for the three VS Code variants — the first to finish turning the
// colours off cleared it, and the others (reading later, or again after a conflict) kept the shell's
// colours for ever. Kept per variant.
test("off: every VS Code variant loses the shell's colours whatever order the writes finish", () => {
    const C = B.vscodeColors(P), kinds = ["vscode", "vscodium", "code-oss"];
    const orders = [[0, 1, 2], [2, 0, 1], [1, 2, 0]];
    for (const order of orders) {
        // on: each variant written, prev noted per variant (old flat form: the same for all)
        let prev = C;
        const text = {};
        for (const k of kinds) { text[k] = B.vscodeApply("{}", C, null); prev = B.vscodePrevSet(prev, k, C); }
        // off: every variant reads first (edits run), then the writes finish in this order
        const edited = {};
        for (const k of kinds) edited[k] = B.vscodeApply(text[k], null, B.vscodePrevFor(prev, k));
        for (const i of order) { text[kinds[i]] = edited[kinds[i]]; prev = B.vscodePrevSet(prev, kinds[i], null); }
        // one variant reads again after the others finished (a write conflict: read, edit, write)
        for (const k of kinds) text[k] = B.vscodeApply(text[k], null, B.vscodePrevFor(prev, k)) ?? text[k];
        for (const k of kinds) assert.equal(JSON.parse(B.stripJsonc(text[k]))["workbench.colorCustomizations"], undefined, order + " " + k);
        assert.equal(B.vscodePrevAny(prev), false, "nothing left to take away");
    }
    // a late reader after another variant finished: its own prev is still there
    let prev = B.vscodePrevSet(B.vscodePrevSet(null, "vscode", C), "vscodium", C);
    prev = B.vscodePrevSet(prev, "vscode", null);
    const late = B.vscodeApply(B.vscodeApply("{}", C, null), null, B.vscodePrevFor(prev, "vscodium"));
    assert.equal(JSON.parse(B.stripJsonc(late))["workbench.colorCustomizations"], undefined);
    assert.deepEqual(B.vscodePrevFor(C, "code-oss"), C, "the old one-for-all form read for every variant");
});
