const { test } = require("node:test");
const assert = require("node:assert");
const S = require("../lib/software.js");

const OUT = ["@pacman", "firefox 133.0-1", "paru 2.0.4-1", "bad name with space 1", "@foreign", "paru",
    "@flatpak", "org.gimp.GIMP\tGIMP\t2.10.38\tsystem", "com.spotify.Client\tSpotify\t1.2\tuser", "not-an-id\tX\t1\tuser",
    "@fupdates", "com.spotify.Client", "org.gnome.Platform", "com.spotify.Client", "@end"].join("\n");

test("parse: pacman packages with AUR marked, Flatpak apps, their updates", () => {
    const r = S.parse(OUT);
    assert.deepStrictEqual(r.pacman.map(p => [p.name, p.aur]), [["firefox", false], ["paru", true]]);
    assert.deepStrictEqual(r.flatpak.map(a => [a.id, a.installation]), [["org.gimp.GIMP", "system"], ["com.spotify.Client", "user"]]);
    assert.strictEqual(r.flatpakAvailable, true);
    assert.deepStrictEqual(r.updates, ["com.spotify.Client"]);   // not installed runtimes, no duplicates
});

test("parse: no flatpak, empty output", () => {
    const r = S.parse("@pacman\nvim 9.1-1\n@foreign\n@end\n");
    assert.strictEqual(r.flatpakAvailable, false);
    assert.strictEqual(r.pacman.length, 1);
    assert.deepStrictEqual(S.parse(""), { pacman: [], flatpak: [], flatpakAvailable: false, updates: [] });
});

test("filter: by name or id, case ignored, capped", () => {
    const list = [{ name: "Firefox", id: "" }, { name: "GIMP", id: "org.gimp.GIMP" }, { name: "fish" }];
    assert.deepStrictEqual(S.filter(list, "fi", 1), { items: [list[0]], more: 1 });
    assert.deepStrictEqual(S.filter(list, "ORG.GIMP", 5).items, [list[1]]);
    assert.strictEqual(S.filter(list, "", 10).items.length, 3);
});

test("argv: flatpak update / remove, pacman remove in a terminal; bad names refused", () => {
    assert.deepStrictEqual(S.flatpakUpdateArgv(), ["flatpak", "update", "-y", "--noninteractive"]);
    assert.deepStrictEqual(S.flatpakRemoveArgv("org.gimp.GIMP", "user"), ["flatpak", "uninstall", "-y", "--noninteractive", "--user", "--", "org.gimp.GIMP"]);
    assert.deepStrictEqual(S.flatpakRemoveArgv("org.gimp.GIMP", "system").slice(4, 5), ["--system"]);
    assert.deepStrictEqual(S.flatpakRemoveArgv("org.gimp.GIMP", "extra").slice(4, 5), ["--installation=extra"]);
    assert.throws(() => S.flatpakRemoveArgv("--help", "user"));
    assert.throws(() => S.flatpakRemoveArgv("org.gimp.GIMP", "a b"));
    assert.deepStrictEqual(S.pacmanRemoveArgv("firefox"), ["sudo", "pacman", "-Rns", "--", "firefox"]);
    assert.throws(() => S.pacmanRemoveArgv("-Syu"));
    assert.throws(() => S.pacmanRemoveArgv("a;rm"));
});

test("logAppend: progress redraws keep the last text, colours dropped, capped", () => {
    let l = S.logAppend([], "Updating 1/2…\r 10%\r 55%", 3);
    assert.deepStrictEqual(l, [" 55%"]);   // (indent kept)
    l = S.logAppend(l, "\x1b[1mDone\x1b[0m  ", 3);
    l = S.logAppend(l, "\r\r", 3);
    l = S.logAppend(l, "a", 3);
    l = S.logAppend(l, "b", 3);
    assert.deepStrictEqual(l, ["Done", "a", "b"]);
});
