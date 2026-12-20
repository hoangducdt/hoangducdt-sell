const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/syslook.js");

test("parseLook groups, dedupes and sorts; ignores junk", () => {
    const r = L.parseLook("gtk\tAdwaita\nicon\tPapirus\ncursor\tcapitaine-cursors\ngtk\tadw-gtk3-dark\ngtk\tAdwaita\njunk\nicon\t\n");
    assert.deepEqual(r.gtk, ["adw-gtk3-dark", "Adwaita"]);   // case-insensitive, "-" before letters
    assert.deepEqual(r.icon, ["Papirus"]);
    assert.deepEqual(r.cursor, ["capitaine-cursors"]);
});

test("font string split/join (gsettings 'Family Size')", () => {
    assert.deepEqual(L.splitFont("'Adwaita Sans 11'"), { family: "Adwaita Sans", size: 11 });
    assert.deepEqual(L.splitFont("JetBrainsMono Nerd Font 11"), { family: "JetBrainsMono Nerd Font", size: 11 });
    assert.deepEqual(L.splitFont("Inter"), { family: "Inter", size: 11 });
    assert.equal(L.joinFont("Inter", 10.5), "Inter 10.5");
});

test("unquote gsettings values", () => {
    assert.equal(L.unquote("'adw-gtk3-dark'\n"), "adw-gtk3-dark");
    assert.equal(L.unquote("uint32 24"), "24");
});

test("icon themes: a secondary set makes a wrapper theme inheriting primary, then secondary", () => {
  assert.equal(L.iconTheme("Papirus", ""), "Papirus");
  assert.equal(L.iconTheme("Papirus", "Papirus"), "Papirus");
  assert.equal(L.iconTheme("Papirus", "breeze"), L.ICON_WRAPPER);
  const t = L.iconIndex("Papirus", "breeze");
  assert.match(t, /^\[Icon Theme\]\nName=/);
  assert.match(t, /\nInherits=Papirus,breeze,hicolor\n/);
});

test("icon samples parse into theme → { name: path }", () => {
  const s = L.parseSamples("breeze\tfolder\t/usr/share/icons/breeze/places/64/folder.svg\nbreeze\tuser-home\t/x.svg\nbad line\n");
  assert.deepEqual(s, { breeze: { folder: "/usr/share/icons/breeze/places/64/folder.svg", "user-home": "/x.svg" } });
});

test("icon wrapper theme: has a Directories entry (GTK ignores a theme without one) and never an empty parent", () => {
  const t = L.iconIndex("Papirus", "breeze");
  assert.match(t, /\nDirectories=\S+\n/);
  assert.match(t, /\n\[\S+\]\nSize=\d+\n/);
  assert.match(L.iconIndex("", "breeze"), /\nInherits=breeze,hicolor\n/);
  assert.equal(L.iconTheme("", "breeze"), "breeze");
});

test("the wrapper theme is not offered as a theme of its own", () => {
  assert.deepEqual(L.parseLook("icon\tbreeze\nicon\tsell-icons\n").icon, ["breeze"]);
});

test("sys-look.sh: a theme with only key bindings (gtk-keys.css: Emacs, Default) is not a look", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
    try {
        const t = n => path.join(home, ".themes", n, "gtk-3.0");
        fs.mkdirSync(t("Emacs"), { recursive: true }); fs.writeFileSync(path.join(t("Emacs"), "gtk-keys.css"), "");
        fs.mkdirSync(t("Nice"), { recursive: true }); fs.writeFileSync(path.join(t("Nice"), "gtk.css"), "");
        const out = spawnSync("bash", [path.join(__dirname, "../scripts/sys-look.sh")], { encoding: "utf8", env: { ...process.env, HOME: home } }).stdout;
        assert.match(out, /^gtk\tNice$/m);
        assert.doesNotMatch(out, /^gtk\tEmacs$/m);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("usableFonts: drops bitmap (.pcf), PostScript symbol/dingbat and icon fonts", () => {
    assert.deepEqual(L.usableFonts(["Inter", "cursor.pcf", "D050000L", "Material Symbols Rounded", "Noto Color Emoji", "Symbols Nerd Font", "JetBrains Mono", "Inter"]),
        ["Inter", "JetBrains Mono"]);
});

// Default icons (the Tela circle set the shell is made with; packages/required.txt): applied once, on a
// system still on a stock theme, only when the user never picked icons in the shell
test("defaultIcons: applies once, never over a choice", () => {
  const all = ["Adwaita", "hicolor", "Tela-circle-dark", "Tela-circle-dracula"];
  assert.deepEqual(L.DEFAULT_ICONS, { primary: "Tela-circle-dark", secondary: "Tela-circle-dracula" });
  assert.deepEqual(L.defaultIcons(undefined, "Adwaita", all), { primary: "Tela-circle-dark", secondary: "Tela-circle-dracula" });
  assert.deepEqual(L.defaultIcons(undefined, "", all), { primary: "Tela-circle-dark", secondary: "Tela-circle-dracula" });
  assert.equal(L.defaultIcons("", "Adwaita", all), null);                 // picked in the shell (even "follow system")
  assert.equal(L.defaultIcons(undefined, "Papirus-Dark", all), null);      // the system already has a choice
  assert.equal(L.defaultIcons(undefined, "Adwaita", ["Adwaita"]), null);   // not installed
  assert.deepEqual(L.defaultIcons(undefined, "hicolor", ["Tela-circle-dark"]), { primary: "Tela-circle-dark", secondary: "" });
});

test("default icon packages are required", () => {
  const req = require("fs").readFileSync(require("path").join(__dirname, "../packages/required.txt"), "utf8");
  assert.match(req, /^tela-circle-icon-theme-standard\b/m);
  assert.match(req, /^tela-circle-icon-theme-dracula\b/m);
});

// audit 6 R1#L1 (the warnings left after the fix): a bitmap font with a plain name ("Arabic Newspaper",
// xorg-fonts-misc) passed the name filter; drawing its sample made Qt warn "Failed to compute
// left/right minimum bearings". Families fontconfig lists as not scalable are dropped too.
test("usableFonts: drops families fontconfig says are not scalable", () => {
    assert.deepEqual(L.usableFonts(["Inter", "Arabic Newspaper", "Fixed"], ["Arabic Newspaper", "Fixed"]), ["Inter"]);
    assert.deepEqual(L.usableFonts(["Inter", "Arabic Newspaper"]), ["Inter", "Arabic Newspaper"]);   // list not known yet
    assert.deepEqual(L.familyLines("Arabic Newspaper\nFixed,Misc Fixed\n\n"), ["Arabic Newspaper", "Fixed", "Misc Fixed"]);
});

// 2026-12-18 (clean install): the default icons were set while a gsettings read was under way — it was
// started by the very config write (iconsDiffer) and answered before `gsettings set`: the old theme came
// back over the new one, so the shell kept drawing the old icons until Settings read gsettings again
test("mergeRead: a read never takes back a value set after it started", () => {
  const read = { "icon-theme": "Adwaita", "cursor-theme": "capitaine-cursors" };
  const cur = { "icon-theme": "sell-icons" };
  assert.deepEqual(L.mergeRead(read, cur, { "icon-theme": 200 }, 100), { "icon-theme": "sell-icons", "cursor-theme": "capitaine-cursors" });
  // the same ms: setIcons writes the config (which starts the read) just before it sets the theme
  assert.equal(L.mergeRead(read, cur, { "icon-theme": 100 }, 100)["icon-theme"], "sell-icons");
  // set before the read started: the read is newer and wins
  assert.deepEqual(L.mergeRead(read, cur, { "icon-theme": 50 }, 100), read);
  assert.deepEqual(L.mergeRead(read, {}, {}, 100), read);
  // a key set meanwhile that the read did not return stays
  assert.deepEqual(L.mergeRead({}, { "font-name": "X 11" }, { "font-name": 300 }, 100), { "font-name": "X 11" });
});

// audit 11 R3#10: an app's Icon= that is an absolute path to a file that is not there (hplip's
// hp-uiscan.desktop) drew nothing and logged a WARN each time it was drawn (66) — the fallback icon now,
// and the answer kept
test("absIcon: absolute Icon path missing → fallback; known there → the file; not known yet → ask", () => {
    assert.equal(L.absIcon("printer", {}), "");
    assert.equal(L.absIcon("/usr/share/icons/x.svg", {}), "ask");
    assert.equal(L.absIcon("/usr/share/icons/x.svg", { "/usr/share/icons/x.svg": false }), "fallback");
    assert.equal(L.absIcon("/usr/share/icons/x.svg", { "/usr/share/icons/x.svg": true }), "file");
    assert.equal(L.absIcon("file:///opt/a.png", {}), "ask");
    assert.equal(L.absIcon("image://icon/printer", {}), "");
    assert.deepEqual(L.parseExists("1 /a b.png\n0 /c.svg\njunk\n"), { "/a b.png": true, "/c.svg": false });
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Icons.qml"), "utf8");
    assert.match(qml, /L\.absIcon\(/, "Icons.path asks before drawing an absolute path");
});
