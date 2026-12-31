const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const G = require("../lib/games.js");

const sec = (kind, a, b, body) => "\n" + G.MARK + "\t" + kind + "\t" + (a || "") + "\t" + (b || "") + "\n" + body;
const acf = (id, name, flags = 4, last = 0) =>
    `"AppState"\n{\n\t"appid"\t\t"${id}"\n\t"name"\t\t"${name}"\n\t"StateFlags"\t\t"${flags}"\n\t"LastPlayed"\t\t"${last}"\n}\n`;
const local = apps => `"UserLocalConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n`
    + Object.keys(apps).map(id => `\t\t\t\t\t"${id}"\n\t\t\t\t\t{\n\t\t\t\t\t\t"LastPlayed"\t\t"${apps[id][1]}"\n\t\t\t\t\t\t"Playtime"\t\t"${apps[id][0]}"\n\t\t\t\t\t}\n`).join("")
    + `\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`;

test("parseVdf: nesting, escapes, comments, keys looked up case-insensitively", () => {
    const o = G.parseVdf('// head\n"a"\n{\n\t"Path"\t"C:\\\\Games \\"x\\""\n\t"b" { "c" "1" } // tail\n\t"n" "l1\\nl2"\n}\n');
    assert.equal(G.get(o, "A", "path"), 'C:\\Games "x"');
    assert.equal(G.get(o, "a", "B", "c"), "1");
    assert.equal(G.get(o, "a", "n"), "l1\nl2");
    assert.equal(G.get(o, "a", "missing", "x"), undefined);
    assert.deepEqual(G.parseVdf(""), {});
    assert.deepEqual(G.parseVdf('"a" { "b" "unterminated'), { a: { b: "unterminated" } });
});

test("Steam: installed games only, tools left out, playtime from every user (the larger), covers kept", () => {
    const text = sec("steam-acf", "/lib1", "/c/10.jpg", acf(10, "Game Ten", 4, 100))
        + sec("steam-acf", "/lib2", "", acf(20, "Downloading", 1026))
        + sec("steam-acf", "/lib2", "", acf(1493710, "Proton Experimental"))
        + sec("steam-acf", "/lib2", "", acf(228980, "Steamworks Common Redistributables"))
        + sec("steam-acf", "/lib2", "", acf(1628350, "Steam Linux Runtime 3.0 (sniper)"))
        + sec("steam-acf", "/lib2", "", acf(30, "Game Thirty", 6))
        + sec("steam-acf", "/lib3", "", acf(10, "Game Ten (again)"))
        + sec("steam-local", "", "", local({ 10: [90, 500], 30: [5, 0] }))
        + sec("steam-local", "", "", local({ 10: [120, 400] }));
    const l = G.parse(text);
    assert.deepEqual(l.map(g => g.key), ["steam:10", "steam:30"]);
    assert.deepEqual(l[0], { key: "steam:10", source: "steam", id: "10", title: "Game Ten", cover: "/c/10.jpg", minutes: 120, last: 500 });
    assert.equal(l[1].minutes, 5);
    assert.deepEqual(G.launchArgv(l[0]), ["xdg-open", "steam://launch/10/dialog"]);
});

test("Heroic: Epic, GOG, Amazon, added games; titles from the library files; playtime from timestamp.json", () => {
    const text = sec("heroic-legendary", "", "", JSON.stringify({ Fortnite: { app_name: "Fortnite", title: "Fortnite" } }))
        + sec("heroic-gog-installed", "", "", JSON.stringify({ installed: [{ appName: "1207658924", install_path: "/g" }, { appName: "999" }] }))
        + sec("heroic-gog-library", "", "", JSON.stringify({ games: [{ app_name: "1207658924", title: "Witcher" }] }))
        + sec("heroic-nile-installed", "", "", JSON.stringify([{ id: "amzn1.x", path: "/n" }]))
        + sec("heroic-nile-library", "", "", JSON.stringify([{ product: { id: "amzn1.x", title: "Amazon Game" } }]))
        + sec("heroic-sideload", "", "", JSON.stringify({ games: [{ app_name: "sl1", title: "Mine", is_installed: true }, { app_name: "sl2", title: "Gone", is_installed: false }] }))
        + sec("heroic-time", "", "", JSON.stringify({ Fortnite: { totalPlayed: 75, lastPlayed: "2026-12-01T10:00:00.000Z" } }));
    const l = G.parse(text);
    assert.deepEqual(l.map(g => g.title), ["Fortnite", "Amazon Game", "Mine", "Witcher"]);
    assert.equal(l[0].minutes, 75);
    assert.equal(l[0].last, Date.parse("2026-12-01T10:00:00.000Z") / 1000);
    assert.deepEqual(G.launchArgv(l[0]), ["xdg-open", "heroic://launch?appName=Fortnite&runner=legendary"]);
    assert.deepEqual(G.launchArgv(l[1]), ["xdg-open", "heroic://launch?appName=amzn1.x&runner=nile"]);
    assert.equal(G.launchArgv({ source: "heroic", id: "a", runner: "bad;rm" }), null);
    assert.deepEqual(G.parse(sec("heroic-legendary", "", "", "{ not json")), []);
});

test("Lutris: playtime in hours, cover by slug, launch by id", () => {
    const text = sec("lutris", "", "", JSON.stringify([{ id: 3, slug: "doom", name: "DOOM", runner: "wine", playtime: 1.5, lastplayed: 1700000000 },
                                                        { id: 4, slug: "x", name: "", runner: "linux", playtime: null, lastplayed: null }]))
        + sec("lutris-cover", "doom", "/l/banners/doom.jpg", "");
    const l = G.parse(text);
    assert.deepEqual(l.map(g => [g.title, g.minutes, g.cover]), [["DOOM", 90, "/l/banners/doom.jpg"], ["x", 0, ""]]);
    assert.deepEqual(G.launchArgv(l[0]), ["xdg-open", "lutris:rungameid/3"]);
    assert.equal(G.launchArgv({ source: "lutris", id: "3; x" }), null);
    assert.deepEqual(G.parse(sec("lutris", "", "", "")), []);
});

test("playtime(): minutes under an hour, else hours to a tenth", () => {
    assert.equal(G.playtime(0), null);
    assert.equal(G.playtime("x"), null);
    assert.deepEqual(G.playtime(42), { n: 42, unit: "min" });
    assert.deepEqual(G.playtime(8306), { n: 138.4, unit: "h" });
});

test("LIST_SH on a made-up HOME: every Steam library folder, both cover layouts, the root listed twice read once", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-games-"));
    try {
        const root = path.join(home, ".local/share/Steam"), lib2 = path.join(home, "Games Disk/Steam");
        for (const d of [root + "/steamapps", lib2 + "/steamapps", root + "/appcache/librarycache/10/abc", root + "/appcache/librarycache", root + "/userdata/1/config"])
            fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(root + "/steamapps/libraryfolders.vdf",
            `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${root}"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"${lib2}"\n\t}\n}\n`);
        fs.writeFileSync(root + "/steamapps/appmanifest_10.acf", acf(10, "Ten"));
        fs.writeFileSync(lib2 + "/steamapps/appmanifest_20.acf", acf(20, "Twenty"));
        fs.writeFileSync(root + "/appcache/librarycache/10/abc/library_header.jpg", "x");
        fs.writeFileSync(root + "/appcache/librarycache/20_header.jpg", "x");
        fs.writeFileSync(root + "/userdata/1/config/localconfig.vdf", local({ 20: [61, 9] }));
        fs.symlinkSync(root, path.join(home, ".steam-link"));
        fs.mkdirSync(path.join(home, ".steam"));
        fs.symlinkSync(root, path.join(home, ".steam/steam"));
        const env = { PATH: process.env.PATH, HOME: home };
        const out = execFileSync(G.listArgv()[0], G.listArgv().slice(1), { encoding: "utf8", env });
        const l = G.parse(out);
        assert.deepEqual(l.map(g => [g.title, g.minutes, path.relative(root, g.cover)]),
                         [["Twenty", 61, "appcache/librarycache/20_header.jpg"], ["Ten", 0, "appcache/librarycache/10/abc/library_header.jpg"]]);
        assert.deepEqual(G.parse(execFileSync("sh", G.listArgv().slice(1), { encoding: "utf8", env: { PATH: process.env.PATH, HOME: path.join(home, "none") } })), []);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("LIST_SH reads Lutris' database read-only (sqlite3), with its banner", { skip: !(() => { try { execFileSync("sqlite3", ["--version"]); return true; } catch (e) { return false; } })() }, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-games-"));
    try {
        const d = path.join(home, ".local/share/lutris");
        fs.mkdirSync(d + "/banners", { recursive: true });
        execFileSync("sqlite3", [d + "/pga.db", "create table games(id integer, slug text, name text, runner text, playtime real, lastplayed integer, installed integer);"
            + "insert into games values (7, 'quake', 'Quake', 'linux', 2.0, 1600000000, 1), (8, 'old', 'Old', 'wine', 0, 0, 0);"]);
        fs.writeFileSync(d + "/banners/quake.jpg", "x");
        const before = fs.statSync(d + "/pga.db").mtimeMs;
        const l = G.parse(execFileSync("sh", G.listArgv().slice(1), { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } }));
        assert.deepEqual(l.map(g => [g.key, g.title, g.minutes, g.cover]), [["lutris:7", "Quake", 120, d + "/banners/quake.jpg"]]);
        assert.equal(fs.statSync(d + "/pga.db").mtimeMs, before);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("entry / find: a game's profile key gives back its name and cover; unknown ids and patterns give nothing", () => {
  const list = [
    { source: "steam", id: "3357650", title: "PRAGMATA", cover: "/c/p #1.jpg" },
    { source: "heroic", id: "Fortnite", runner: "legendary", title: "Fortnite", cover: "" },
    { source: "lutris", id: "7", title: "Osu", cover: "" },
  ];
  assert.deepEqual(G.entry(list[0]), { id: "steam_app_3357650", name: "PRAGMATA", comment: "Steam", icon: "sports_esports", image: "file:///c/p%20%231.jpg" });
  assert.deepEqual(G.entry(list[1]), { id: "Fortnite", name: "Fortnite", comment: "legendary", icon: "sports_esports", image: "" });
  assert.equal(G.entry(list[2]).comment, "lutris");
  const all = list.map(G.entry);
  assert.equal(G.find(all, "steam_app_3357650").name, "PRAGMATA");
  assert.equal(G.find(all, "STEAM_APP_3357650").name, "PRAGMATA");
  assert.equal(G.find(all, "steam_app_1"), null);
  assert.equal(G.find(all, "steam_app_*"), null);
  assert.equal(G.find(all, ""), null);
  assert.equal(G.find(null, "x"), null);
});
