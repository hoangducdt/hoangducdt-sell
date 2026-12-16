const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const B = require("../lib/bookmarks.js");

const chromium = JSON.stringify({ roots: {
    bookmark_bar: { type: "folder", children: [
        { type: "url", name: "Arch Wiki", url: "https://wiki.archlinux.org/" },
        { type: "folder", name: "Dev", children: [{ type: "url", name: "niri", url: "https://github.com/YaLTeR/niri" }] },
        { type: "url", name: "bad", url: "javascript:alert(1)" }
    ] },
    other: { type: "folder", children: [{ type: "url", name: "", url: "https://example.com/x" }] }
} });

test("parse: Firefox rows and Chromium JSON, http(s) only, one per URL, browser named", () => {
    const text = [
        "@ff /home/u/.mozilla/firefox/abc.default/places.sqlite",
        "Arch Wiki\thttps://wiki.archlinux.org/",
        "Mail\thttps://mail.example.com/",
        "x\tplace:sort=8",
        "junk line",
        "@json /home/u/.config/BraveSoftware/Brave-Browser/Default/Bookmarks",
        chromium,
        "@json /home/u/.config/chromium/Default/Bookmarks",
        "{broken"
    ].join("\n");
    const b = B.parse(text);
    assert.deepEqual(b.map(x => x.url), ["https://wiki.archlinux.org/", "https://mail.example.com/", "https://github.com/YaLTeR/niri", "https://example.com/x"]);
    assert.equal(b[0].browser, "Firefox");
    assert.equal(b[2].browser, "Brave");
    assert.equal(b[2].folder, "Dev");
    assert.equal(b[3].title, "example.com");      // no name → the host
    assert.deepEqual(B.parse(""), []);
});

test("browserOf: the browser from the profile path", () => {
    assert.equal(B.browserOf("/h/.zen/x/places.sqlite"), "Zen");
    assert.equal(B.browserOf("/h/.librewolf/x/places.sqlite"), "LibreWolf");
    assert.equal(B.browserOf("/h/.config/google-chrome/Default/Bookmarks"), "Chrome");
    assert.equal(B.browserOf("/h/.config/vivaldi/Default/Bookmarks"), "Vivaldi");
    assert.equal(B.browserOf("/h/.config/microsoft-edge/Default/Bookmarks"), "Edge");
    assert.equal(B.browserOf("/h/.config/chromium/Profile 1/Bookmarks"), "Chromium");
});

test("openArgv: http(s) links only, through xdg-open", () => {
    assert.deepEqual(B.openArgv("https://a.b/c"), ["xdg-open", "https://a.b/c"]);
    assert.equal(B.openArgv("file:///etc/passwd"), null);
    assert.equal(B.openArgv("-x"), null);
});

const hasSqlite = spawnSync("sqlite3", ["-version"]).status === 0;
test("LIST_SH: reads a Firefox profile (a copy, the original untouched) and a Chromium file", { skip: !hasSqlite && "no sqlite3" }, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "bookmarks-"));
    const prof = path.join(home, ".mozilla/firefox/abc.default");
    fs.mkdirSync(prof, { recursive: true });
    const db = path.join(prof, "places.sqlite");
    execFileSync("sqlite3", [db, "CREATE TABLE moz_places(id INTEGER PRIMARY KEY, url TEXT); CREATE TABLE moz_bookmarks(id INTEGER PRIMARY KEY, type INT, fk INT, title TEXT, lastModified INT);"
        + "INSERT INTO moz_places VALUES(1,'https://one.example/'),(2,'https://two.example/');"
        + "INSERT INTO moz_bookmarks VALUES(1,1,1,'One',10),(2,1,2,'Two' || char(10) || 'lines',20),(3,2,NULL,'folder',30);"]);
    const before = fs.statSync(db).mtimeMs;
    const cdir = path.join(home, ".config/chromium/Default");
    fs.mkdirSync(cdir, { recursive: true });
    fs.writeFileSync(path.join(cdir, "Bookmarks"), chromium);
    const out = execFileSync("sh", ["-c", B.LIST_SH], { env: Object.assign({}, process.env, { HOME: home, TMPDIR: home }), encoding: "utf8" });
    const b = B.parse(out);
    assert.deepEqual(b.map(x => x.title), ["Two lines", "One", "Arch Wiki", "niri", "example.com"]);
    assert.equal(fs.statSync(db).mtimeMs, before);
    assert.deepEqual(fs.readdirSync(home).filter(f => f.startsWith("sell-bm")), []);
    fs.rmSync(home, { recursive: true, force: true });
});
