const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const T = require("../lib/cliptidy.js");

// a cliphist stand-in: one file per entry in $FAKE_DB (ids grow), list newest first, binary = a "png" file
const FAKE = `#!/bin/sh
db="$FAKE_DB"; mkdir -p "$db"
case "$1" in
list) for f in $(ls "$db" | sort -rn); do if [ -e "$db/$f.png" ] || [ "\${f%.png}" != "$f" ]; then case "$f" in *.png) printf '%s\\t[[ binary data 1 KiB png 1x1 ]]\\n' "\${f%.png}";; esac; else printf '%s\\t%s\\n' "$f" "$(head -c 20 "$db/$f" | tr '\\n' ' ')"; fi; done ;;
decode) IFS="$(printf '\\t')" read -r id rest; cat "$db/$id" ;;
store) n=$(( $(ls "$db" | sed 's/\\.png$//' | sort -n | tail -1) + 1 )); cat > "$db/$n" ;;
wipe) rm -rf "$db"/* ;;
esac
`;

function sandbox() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cliptidy-"));
    fs.mkdirSync(path.join(dir, "bin"));
    fs.writeFileSync(path.join(dir, "bin", "cliphist"), FAKE, { mode: 0o755 });
    const env = Object.assign({}, process.env, { PATH: path.join(dir, "bin") + ":" + process.env.PATH, FAKE_DB: path.join(dir, "db") });
    const run = (argv) => execFileSync(argv[0], argv.slice(1), { env, encoding: "utf8" });
    return { dir, env, run, store: (t) => execFileSync("cliphist", ["store"], { env, input: t }) };
}

test("export → wipe → import: the texts come back in the same order, images are left out, file is 0600", () => {
    const s = sandbox();
    s.store("first line\nsecond line\n");
    s.store("tab\there ünicode ✓");
    fs.writeFileSync(path.join(s.env.FAKE_DB, "3.png"), "PNG");
    s.store("newest");
    const out = path.join(s.dir, "clip.txt");
    assert.strictEqual(s.run(T.exportArgv(out)).trim(), "3");
    // one open: the mode and the content of the same file (CodeQL js/file-system-race)
    const fd = fs.openSync(out, "r");
    try {
        assert.strictEqual(fs.fstatSync(fd).mode & 0o777, 0o600);
        assert.strictEqual(fs.readFileSync(fd, "utf8").split("\n")[0], T.HEADER);
    } finally { fs.closeSync(fd); }
    s.run(["cliphist", "wipe"]);
    assert.strictEqual(s.run(T.importArgv(out)).trim(), "3");
    const db = s.env.FAKE_DB;
    const texts = fs.readdirSync(db).sort((a, b) => a - b).map(f => fs.readFileSync(path.join(db, f), "utf8"));
    assert.deepStrictEqual(texts, ["first line\nsecond line\n", "tab\there ünicode ✓", "newest"]);
});

test("import: not an export file → exit 3, nothing stored; bad lines are skipped", () => {
    const s = sandbox();
    const bad = path.join(s.dir, "bad.txt");
    fs.writeFileSync(bad, "hello\n" + Buffer.from("x").toString("base64") + "\n");
    assert.throws(() => s.run(T.importArgv(bad)), e => e.status === 3);
    const mixed = path.join(s.dir, "mixed.txt");
    fs.writeFileSync(mixed, T.HEADER + "\n" + Buffer.from("ok").toString("base64") + "\n!!!not base64!!!\n\n");
    assert.strictEqual(s.run(T.importArgv(mixed)).trim(), "1");
});

test("start: the history is wiped once per login (a flag in the runtime dir), not on a shell reload", () => {
    const s = sandbox();
    s.store("secret");
    const flag = path.join(s.dir, "run", "flag"), cache = path.join(s.dir, "cache", "clip");
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, "1.png"), "x");
    s.run(T.startArgv(flag, cache));
    assert.deepStrictEqual(fs.readdirSync(s.env.FAKE_DB), []);
    assert.ok(fs.existsSync(flag));
    assert.ok(!fs.existsSync(cache));
    s.store("kept");
    s.run(T.startArgv(flag, cache));
    assert.deepStrictEqual(fs.readdirSync(s.env.FAKE_DB), ["1"]);
});

test("due: off → nothing; first time → only mark; after the interval → wipe", () => {
    const H = 3600000, now = 100 * H;
    assert.strictEqual(T.due(0, now, 0), "");
    assert.strictEqual(T.due(0, now, 6), "mark");
    assert.strictEqual(T.due(now - 5 * H, now, 6), "");
    assert.strictEqual(T.due(now - 6 * H, now, 6), "wipe");
    assert.strictEqual(T.due(now + H, now, 6), "mark", "a clock set back: start over");
    assert.strictEqual(T.hours(7), 0, "only the offered choices");
    assert.strictEqual(T.hours(24), 24);
});

test("exportName: a dated file name", () => {
    assert.strictEqual(T.exportName(new Date(2026, 11, 16, 9, 5)), "clipboard-20261216-0905.txt");
});
