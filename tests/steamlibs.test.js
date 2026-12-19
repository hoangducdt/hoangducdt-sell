// 6.157.10: Steam's game libraries — lib/steamlibs.js, scripts/steam-lib-prep.sh and app-cfg-write.sh's
// steam-libs kinds, on a HOME of their own
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const S = require("../lib/steamlibs.js");
const G = require("../lib/games.js");

const VDF = `"libraryfolders"
{
	"0"
	{
		"path"		"/home/u/.local/share/Steam"
		"label"		""
		"contentid"		"111"
		"totalsize"		"0"
		"apps"
		{
			"228980"		"123"
		}
	}
	"1"
	{
		"path"		"/mnt/Data/Games/Steam"
		"contentid"		"222"
		"totalsize"		"500107816960"
		"apps"
		{
		}
	}
}
`;

test("libraries: key, path, games, drive size", () => {
    assert.deepStrictEqual(S.libraries(G.parseVdf(VDF)), [
        { key: "0", path: "/home/u/.local/share/Steam", apps: 1, size: 0 },
        { key: "1", path: "/mnt/Data/Games/Steam", apps: 0, size: 500107816960 }]);
    assert.deepStrictEqual(S.libraries({}), []);
});

test("add / remove / dump: round trip through parseVdf; Steam's own and a library with games kept", () => {
    const r = G.parseVdf(VDF);
    const a = S.add(r, "/mnt/Games2/Steam/", "333", 1e12);
    assert.deepStrictEqual(S.libraries(G.parseVdf(S.dump(a))).map(l => [l.key, l.path]), [["0", "/home/u/.local/share/Steam"], ["1", "/mnt/Data/Games/Steam"], ["2", "/mnt/Games2/Steam"]]);
    assert.strictEqual(G.parseVdf(S.dump(a)).libraryfolders["2"].contentid, "333");
    assert.strictEqual(G.parseVdf(S.dump(a)).libraryfolders["0"].apps["228980"], "123", "the rest kept");
    assert.strictEqual(S.add(r, "/mnt/Data/Games/Steam", "1", 0), null, "already there");
    for (const bad of ["relative", "/run/media/x", "/tmp/x", "/a/../b", '/a"b', "/a\\b", "/a\nb", "/"]) assert.strictEqual(S.add(r, bad, "1", 0), null, bad);
    assert.strictEqual(S.add(r, "/mnt/X", "abc", 0), null);
    const d = S.remove(r, "/mnt/Data/Games/Steam");
    assert.deepStrictEqual(S.libraries(d).map(l => l.key), ["0"]);
    assert.strictEqual(S.remove(r, "/home/u/.local/share/Steam"), null, "Steam's own");
    const withGames = G.parseVdf(VDF.replace('"apps"\n\t\t{\n\t\t}', '"apps"\n\t\t{\n\t\t\t"570"\t\t"1"\n\t\t}'));
    assert.strictEqual(S.remove(withGames, "/mnt/Data/Games/Steam"), null, "games in it");
    assert.strictEqual(S.dump({ a: 'x"y\\z' }), '"a"\t\t"x\\"y\\\\z"\n');
    assert.deepStrictEqual(S.prep("123\t456\n"), { contentid: "123", size: 456 });
    assert.strictEqual(S.prep("junk"), null);
});

test("steam-lib-prep.sh: steamapps made, a marker made once (an old one kept); app-cfg-write.sh steam-libs checks the text", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-steamlib-"));
    try {
        const lib = path.join(d, "Games", "Steam");
        // (no steam running in the test: pgrep finds none — a stub PATH keeps it so on any machine)
        const bin = path.join(d, "bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "pgrep"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        const env = { ...process.env, HOME: d, PATH: bin + ":" + process.env.PATH };
        const prep = p => spawnSync(path.join(__dirname, "../scripts/steam-lib-prep.sh"), [p], { encoding: "utf8", env });
        let r = prep(lib);
        assert.strictEqual(r.status, 0, r.stderr);
        const p1 = S.prep(r.stdout);
        assert.ok(p1 && p1.size > 0);
        assert.ok(fs.statSync(path.join(lib, "steamapps")).isDirectory());
        assert.strictEqual(G.parseVdf(fs.readFileSync(path.join(lib, "libraryfolder.vdf"), "utf8")).libraryfolder.contentid, p1.contentid);
        assert.strictEqual(S.prep(prep(lib).stdout).contentid, p1.contentid, "an old library keeps its contentid");
        for (const bad of ["relative", '/a"b', "/a/../b"]) assert.notStrictEqual(prep(bad).status, 0, bad);
        fs.writeFileSync(path.join(bin, "pgrep"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
        assert.strictEqual(prep(lib).status, 75, "Steam running");

        const target = path.join(d, ".local", "share", "Steam", "steamapps", "libraryfolders.vdf");
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, VDF);
        const write = (kind, text) => spawnSync(path.join(__dirname, "../scripts/app-cfg-write.sh"), [kind], { input: text, encoding: "utf8", env: { ...env, XDG_STATE_HOME: path.join(d, "state") } });
        const next = S.dump(S.add(G.parseVdf(VDF), "/mnt/Games2/Steam", "333", 1));
        assert.strictEqual(write("steam-libs", next).status, 0);
        assert.strictEqual(fs.readFileSync(target, "utf8"), next);
        for (const bad of ['"libraryfolders"\n{\n"a" x\n}\n', '"libraryfolders"\n{\n', '"other"\n{\n}\n', ""]) {
            assert.strictEqual(write("steam-libs", bad).status, 2, JSON.stringify(bad));
            assert.strictEqual(fs.readFileSync(target, "utf8"), next);
        }
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
