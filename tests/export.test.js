const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const E = require("../lib/export.js");
const P = require("../lib/palette.js");

const pal = P.DEFAULT_DARK;

test("kitty theme has core keys and 16 colours", () => {
  const k = E.kitty(pal, "dark");
  assert.match(k, new RegExp("^background\\s+" + pal.m3surface + "$", "m"));
  assert.match(k, new RegExp("^foreground\\s+" + pal.m3onSurface + "$", "m"));
  assert.match(k, new RegExp("^cursor\\s+" + pal.m3primary + "$", "m"));
  for (let i = 0; i < 16; i++) assert.match(k, new RegExp("^color" + i + "\\s+#[0-9a-f]{6}$", "m"), "color" + i);
});

test("kitty light theme differs and keeps hex", () => {
  const k = E.kitty(P.DEFAULT_LIGHT, "light");
  assert.match(k, new RegExp("^background\\s+" + P.DEFAULT_LIGHT.m3surface + "$", "m"));
  assert.doesNotMatch(k, /NaN|undefined/);
});

test("niri snippet sets focus ring / border colours", () => {
  const n = E.niri(pal);
  assert.match(n, new RegExp('active-color "' + pal.m3primary + '"'));
  assert.match(n, /focus-ring \{/);
  assert.match(n, /border \{/);
});

test("niri snippet is valid KDL for niri", { skip: spawnSync("which", ["niri"]).status !== 0 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-niri-"));
  const f = path.join(dir, "config.kdl");
  fs.writeFileSync(f, E.niri(pal));
  const r = spawnSync("niri", ["validate", "-c", f], { encoding: "utf8" });
  fs.rmSync(dir, { recursive: true });
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test("gtk css defines libadwaita named colours", () => {
  const c = E.gtk(pal);
  assert.match(c, new RegExp("@define-color accent_bg_color " + pal.m3primary + ";"));
  assert.match(c, new RegExp("@define-color window_bg_color " + pal.m3surface + ";"));
  assert.match(c, /@define-color headerbar_bg_color #[0-9a-f]{6};/);
  assert.doesNotMatch(c, /undefined|NaN/);
});

test("qt6ct colour scheme has 21 colours per group", () => {
  const q = E.qtct(pal);
  assert.match(q, /^\[ColorScheme\]/);
  for (const g of ["active_colors", "disabled_colors", "inactive_colors"]) {
    const line = q.split("\n").find(l => l.startsWith(g + "="));
    assert.equal(line.split("=")[1].split(", ").length, 21, g);
  }
});

// ── wiring the exported colours into the apps' own configs (Settings → "Áp màu cho ứng dụng khác") ──
test("kittyInclude: adds 'include sell-theme.conf' once, keeps the rest", () => {
    const c = "font_size 11\nbackground_opacity 0.25\n";
    const out = E.kittyInclude(c);
    assert.ok(out.startsWith(c));
    assert.match(out, /^include sell-theme\.conf$/m);
    assert.equal(E.kittyInclude(out), out);
    assert.equal(E.kittyInclude("include   ./sell-theme.conf\n"), "include   ./sell-theme.conf\n");
    assert.match(E.kittyInclude("font_size 11"), /font_size 11\n.*\ninclude sell-theme\.conf\n$/s);
});

test("gtkImport: imports sell.css after the other @imports (so it wins), once", () => {
    const c = '@import url("old.css");\n\n@define-color window_bg_color alpha(#000000, 0.30);\n';
    const out = E.gtkImport(c);
    assert.match(out, /^@import url\("old\.css"\);\n@import url\("sell\.css"\);\n/);
    assert.match(out, /@define-color window_bg_color/);
    assert.equal(E.gtkImport(out), out);
    assert.equal(E.gtkImport("@import 'sell.css';\n"), "@import 'sell.css';\n");
    assert.match(E.gtkImport("/* c */\nbox { }\n"), /^@import url\("sell\.css"\);\n\/\* c \*\//);
});

test("starship: a 'sell' palette with every name the prompt uses, selected; other palettes kept; idempotent", () => {
    const p = { m3primary: "#00dbec", m3onPrimary: "#00363b", m3secondary: "#b1cbce", m3tertiary: "#b5c6e9", m3surface: "#091517",
                m3onSurface: "#d7e5e7", m3surfaceContainerLow: "#111d1f", m3surfaceContainer: "#152223", m3surfaceContainerHigh: "#202c2e",
                m3surfaceContainerHighest: "#2a3739", m3onSurfaceVariant: "#bbc9cb", m3outline: "#869395", m3outlineVariant: "#3c494b", m3error: "#ffb4ab" };
    const toml = "format = \"$os\"\n\npalette = 'catppuccin_mocha'\n\n[os]\nstyle = \"bg:red fg:crust\"\n\n[palettes.catppuccin_mocha]\nred = \"#f38ba8\"\n";
    const out = E.starshipApply(toml, p);
    assert.match(out, /^palette = 'sell'$/m);
    assert.doesNotMatch(out, /^palette = 'catppuccin_mocha'$/m);
    assert.match(out, /\[palettes\.catppuccin_mocha\]\nred = "#f38ba8"/);
    const sell = out.split("[palettes.sell]")[1];
    for (const k of ["red", "peach", "yellow", "green", "sapphire", "lavender", "crust", "mantle", "base", "text", "blue", "mauve", "teal", "surface0", "overlay0"])
        assert.match(sell, new RegExp("^" + k + ' = "#[0-9a-f]{6}"$', "m"), k);
    assert.equal(E.starshipApply(out, p), out);
    // a new palette replaces the old [palettes.sell] table, nothing after it is lost
    const again = E.starshipApply(out + "\n[character]\nsuccess_symbol = \">\"\n", Object.assign({}, p, { m3primary: "#ff0000" }));
    assert.equal(again.split("[palettes.sell]").length, 2);
    assert.match(again, /^red = "#ff0000"$/m);
    assert.match(again, /\[character\]\nsuccess_symbol/);
    // a multi-line format string whose lines start with "[" is not a table: the real palette line is replaced
    const ml = 'format = """\n[](red)\\\n$os\\\n[](fg:red)\n"""\n\npalette = \'catppuccin_mocha\'\n\n[os]\n';
    const mo = E.starshipApply(ml, p);
    assert.equal((mo.match(/^palette = /gm) || []).length, 1, mo);
    assert.ok(mo.startsWith('format = """\n[](red)\\\n$os\\\n[](fg:red)\n"""\n\npalette = \'sell\'\n'), mo);
    assert.equal(E.starshipApply("x = '''\n[a]\n'''\n", p).split("\n")[3], "palette = 'sell'");
    // no palette line at all → one is added before the first table
    assert.match(E.starshipApply("format = \"x\"\n[os]\n", p), /^format = "x"\npalette = 'sell'\n/);
});

test("fishStarship: one line at the end makes fish use the shell's coloured starship copy when it exists; idempotent", () => {
    const c = "if type -q starship\n    starship init fish | source\n    set -gx STARSHIP_CONFIG ~/.config/starship.toml\nend\n";
    const out = E.fishStarship(c, "~/.cache/hoangducdt/starship.toml");
    assert.ok(out.startsWith(c));
    assert.match(out, /\ntest -f ~\/\.cache\/hoangducdt\/starship\.toml; and set -gx STARSHIP_CONFIG ~\/\.cache\/hoangducdt\/starship\.toml\n$/);
    assert.equal(E.fishStarship(out, "~/.cache/hoangducdt/starship.toml"), out);
    assert.match(E.fishStarship("x", "~/p.toml"), /^x\n\n# .*\ntest -f ~\/p\.toml/);
});

test("starshipApply: CRLF files and a commented [palettes.sell] header don't get a second table", () => {
    const p = P.DEFAULT_DARK;
    const crlf = E.starshipApply("a = 1\r\n\r\n[palettes.sell]\r\nred = \"#000000\"\r\n", p);
    assert.equal(crlf.split("[palettes.sell]").length, 2);
    const com = E.starshipApply("a = 1\n[palettes.sell] # mine\nred = \"#000000\"\n", p);
    assert.equal(com.split("[palettes.sell]").length, 2);
});

// 4.7.9.3: turning an export off left the old colours in force (the include still read our file).
// Off → our file becomes a neutral one (only a comment): the includes stay valid (niri fails on a
// missing include) and the app falls back to its own colours. A file never written stays unwritten.
test("export off: a neutral file per kind, written only over a file that exists and differs", () => {
    const K = require("../lib/kdl.js");
    for (const kind of ["kitty", "gtk", "qt", "niri"]) {
        const n = E.neutral(kind);
        assert.ok(n.endsWith("\n") && n.trim().length > 0, kind);
        assert.equal(E.offWrite(n, kind), null, kind + ": already neutral");
        assert.equal(E.offWrite("", kind), null, kind + ": no file, nothing written");
        assert.equal(E.offWrite("old colours\n", kind), n, kind);
    }
    assert.ok(E.neutral("kitty").split("\n").every(l => l === "" || l.startsWith("#")));
    assert.ok(/^\/\*[^]*\*\/\n$/.test(E.neutral("gtk")));
    assert.ok(E.neutral("qt").split("\n").every(l => l === "" || l.startsWith(";")) && !E.neutral("qt").includes("["));
    assert.equal(K.parse(E.neutral("niri")).length, 0, "niri: no nodes");
    assert.throws(() => E.neutral("nope"));
});
