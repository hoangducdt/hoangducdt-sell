"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const S = require("../lib/clipstore.js");
const CI = require("../lib/clipimg.js");

const FAKE = `#!/bin/sh
d=$(dirname "$0")
printf '%s|' "$@" >> "$d/log"; echo >> "$d/log"
case $1 in
get) [ "$2" = --to ] && { echo full > "$3"; exit 0; }; echo "body of $2" ;;
replace|forget) cat >> "$d/in" ;;
thumb) echo small > "$5" ;;
esac
[ -e "$d/fail-$1" ] && exit "$(cat "$d/fail-$1")"
exit 0
`;
function rig() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipstore-"));
    const put = (n, s) => fs.writeFileSync(path.join(d, n), s, { mode: 0o755 });
    put("sell-clip", FAKE);
    put("wl-copy", '#!/bin/sh\n[ "$1" = --sensitive ] && exit 1\ncat > "$(dirname "$0")/copied"\n');
    const run = (argv, extra) => spawnSync(argv[0], argv.slice(1), { encoding: "utf8", input: "", env: { PATH: d + ":/usr/bin:/bin", HOME: d, ...extra } });
    const read = n => { try { return fs.readFileSync(path.join(d, n), "utf8"); } catch { return ""; } };
    return { d, put, run, read, bin: path.join(d, "sell-clip"), log: () => read("log"), done: () => fs.rmSync(d, { recursive: true, force: true }) };
}

test("parseList: pins with their text apart, newest pin first; pictures described; junk skipped", () => {
    const r = S.parseList([
        { id: "9", mime: "text/plain", preview: "a b", size: 3 },
        { id: "8", mime: "image/png", w: 3840, h: 2160, size: 12600000, tags: ["shot"] },
        { id: "7", mime: "text/plain", preview: "p1", pinned: 5, text: "p1\nfull", tags: ["x"] },
        { id: "6", mime: "text/plain", preview: "p2", pinned: 9, text: "p2" },
        { id: "5", mime: "application/octet-stream", size: 12 },
        { id: "4; rm", preview: "no" }, { damaged: 2 }
    ].map(x => JSON.stringify(x)).concat(["{", ""]).join("\n"));
    assert.deepEqual(r.entries.map(e => [e.id, e.preview, e.isImage, e.tags]), [["9", "a b", false, []], ["8", "png 3840×2160 · 12.6 MB", true, ["shot"]], ["5", "octet-stream · 12 B", false, []]]);
    assert.equal(r.entries[0].line, "9\t");
    assert.deepEqual(r.pins, [{ id: "6", text: "p2", at: 9, tags: [] }, { id: "7", text: "p1\nfull", at: 5, tags: ["x"] }]);
    assert.equal(r.damaged, 2);
    assert.equal(CI.ext(r.entries[1].preview), "png");
    assert.equal(CI.ext(S.describe({ mime: "image/jpeg", size: 1 })), "jpg");
});

test("the watcher hands sell-clip the skip file and the limit; the store itself drops secrets (clip/main_test.go)", () => {
    assert.deepEqual(S.watchCmd("/b/sell-clip", "image", "/run/skip", 100), ["wl-paste", "--type", "image", "--watch", "/b/sell-clip", "store", "--skip-if", "/run/skip", "--max-items", "100"]);
    assert.deepEqual(S.watchCmd("/b/sell-clip", "text", "", 0).slice(5), ["store", "--skip-if", ""]);
    assert.equal(S.binary("/home/u"), "/home/u/.local/bin/sell-clip");
    assert.equal(S.binary("/home/u", "/x"), "/x/sell-clip");
});

test("copy, read, thumbnail and open go through the store", () => {
    const s = rig();
    try {
        s.run(S.copyCmd(s.bin, "12"));
        assert.equal(s.read("copied"), "body of 12\n");
        assert.equal(s.run(S.readCmd(s.bin, "12", 4)).stdout, "body");
        const to = path.join(s.d, "t.img");
        s.run(S.thumbCmd(s.bin, "3", to)); s.run(S.thumbCmd(s.bin, "3", to));
        assert.equal(s.log().split("\n").filter(l => l.startsWith("thumb")).length, 1, "made once");
        const out = path.join(s.d, "edit.png");
        assert.equal(s.run(S.openCmd(s.bin, "3", out, ["cat", out])).stdout, "full\n");
        assert.deepEqual(S.openCmd(s.bin, "3", out, []), []);
    } finally { s.done(); }
});

test("texts and secrets travel in the environment and stdin, never in arguments", () => {
    const s = rig();
    try {
        const e = S.replaceCmd(s.bin, "5", "new $(x) text"), c = S.copySecretCmd(s.bin, "123456");
        assert.ok(!e.command.join(" ").includes("new $(x)") && !c.command.join(" ").includes("123456"));
        assert.equal(s.run(e.command, e.environment).status, 0);
        assert.equal(s.read("in"), "new $(x) text");
        assert.equal(s.run(c.command, c.environment).status, 0);
        assert.equal(s.read("copied"), "123456");
        assert.equal(s.read("in"), "new $(x) text123456", "an old wl-copy: the secret is taken out of the history");
    } finally { s.done(); }
});

test("keepCmd: restores the newest entry after an app closes, never after a secret", () => {
    const s = rig();
    try {
        const cmd = S.keepCmd(s.bin, path.join(s.d, "mark"), path.join(s.d, "skip")).slice(2);
        const run = st => s.run(cmd, { CLIPBOARD_STATE: st });
        run("nil"); assert.equal(s.read("copied"), "");
        run("data"); run("sensitive"); run("nil"); assert.equal(s.read("copied"), "");
        run("data"); run("nil"); assert.equal(s.read("copied"), "body of newest\n");
    } finally { s.done(); }
});

test("wipe and clear-at-login take the picture folders too; a failed clear keeps them and the flag unset", () => {
    const s = rig();
    try {
        const pics = path.join(s.d, "pics"), flag = path.join(s.d, "run", "started");
        const fill = () => { fs.mkdirSync(pics, { recursive: true }); };
        fill(); s.put("fail-clear", "2");
        assert.equal(s.run(S.wipeCmd(s.bin, [pics])).status, 2);
        assert.equal(s.run(S.startCmd(s.bin, flag, [pics])).status, 2);
        assert.ok(fs.existsSync(pics) && !fs.existsSync(flag));
        fs.rmSync(path.join(s.d, "fail-clear"));
        assert.equal(s.run(S.startCmd(s.bin, flag, [pics])).status, 0);
        assert.ok(!fs.existsSync(pics) && fs.existsSync(flag));
        const n = s.log().length;
        s.run(S.startCmd(s.bin, flag, [pics]));
        assert.equal(s.log().length, n, "once per login");
    } finally { s.done(); }
});

test("encrypting removes the plain pictures only once the store is sealed", () => {
    const s = rig();
    try {
        const pics = path.join(s.d, "pics"); fs.mkdirSync(pics);
        s.put("fail-seal", "2");
        assert.equal(s.run(S.cryptCmd(s.bin, "enable", pics)).status, 2);
        assert.ok(fs.existsSync(pics));
        fs.rmSync(path.join(s.d, "fail-seal"));
        assert.equal(s.run(S.cryptCmd(s.bin, "load", pics)).status, 0);
        assert.ok(!fs.existsSync(pics));
        s.run(S.cryptCmd(s.bin, "retry", pics));
        assert.equal(s.log(), "seal|\nseal|\nseal|--no-ask|\n", "trying again on its own never opens the password question");
        assert.deepEqual(S.cryptCmd("b", "disable"), ["b", "unseal"]);
        assert.deepEqual(S.cryptCmd("b", "discard"), ["b", "reset"]);
    } finally { s.done(); }
});

test("switching: build, seal when encryption is on, then import; each failure stops with its own reason", () => {
    const s = rig();
    try {
        s.put("build", "#!/bin/sh\necho building\n[ -e \"$(dirname \"$0\")/nogo\" ] && { echo missing go; exit 4; }\nexit 0\n");
        const go = sealed => s.run(S.switchCmd(s.bin, path.join(s.d, "build"), sealed, "/p", "/t"));
        s.put("cliphist", "#!/bin/sh\n");
        assert.equal(go(true).status, 0);
        assert.equal(s.log(), "seal|\nimport-cliphist|--pins|/p|--tags|/t|\n");
        s.put("log", ""); s.put("fail-seal", "2");
        assert.equal(go(true).status, 2);
        assert.doesNotMatch(s.log(), /import/, "nothing goes into a store that could not be sealed");
        assert.equal(go(false).status, 0);
        s.put("nogo", "");
        const r = go(false);
        assert.equal(r.status, S.NEED_GO);
        assert.equal(r.stdout, "missing go\n");
        for (const c of [1, 2, 4, 7, 20, 21]) assert.ok(S.errorOf(c));
        assert.equal(S.errorOf(0), "");
        assert.equal(S.count('{"count":12}\n'), 12);
        assert.equal(S.count("x"), 0);
    } finally { s.done(); }
});

test("the old history: found, and dropped with its pins, tags, encrypted copy and undo files — the rest of the folder stays", () => {
    const s = rig();
    try {
        const p = n => path.join(s.d, n), w = n => { fs.mkdirSync(path.dirname(p(n)), { recursive: true }); fs.writeFileSync(p(n), "x"); };
        const o = { cacheDir: p("cache/cliphist"), runDir: p("run/ch"), file: p("st/clipboard.gpg"), pins: p("st/clip-pins.json"), tags: p("st/clip-tags.json"), undo: p("st/undo") };
        s.put("secret-tool", '#!/bin/sh\necho "$@" > "$(dirname "$0")/ring"\n');
        assert.notEqual(s.run(S.oldCmd(false, o)).status, 0);
        for (const n of ["cache/cliphist/db", "cache/cliphist/mine", "st/clipboard.gpg", "st/clip-pins.json", "st/clip-tags.json", "st/undo/clip-1", "st/undo/note", "st/clip/1.clip"]) w(n);
        assert.equal(s.run(S.oldCmd(false, o)).status, 0);
        assert.equal(s.run(S.oldCmd(true, o)).status, 0);
        assert.notEqual(s.run(S.oldCmd(false, o)).status, 0);
        for (const n of ["cache/cliphist/mine", "st/undo/note", "st/clip/1.clip"]) assert.ok(fs.existsSync(p(n)), n);
        assert.ok(!fs.existsSync(p("st/undo/clip-1")));
        assert.match(s.read("ring"), /kind clipboard-key$/m);
    } finally { s.done(); }
});

test("the old history: an empty cliphist db (cliphist makes one as soon as it watches) is not history; one with an entry is; one cliphist cannot read still counts", { skip: spawnSync("sh", ["-c", "command -v cliphist"]).status !== 0 && "no cliphist" }, () => {
    const s = rig();
    try {
        const p = n => path.join(s.d, n);
        fs.mkdirSync(p("cache/cliphist"), { recursive: true });
        const o = { cacheDir: p("cache/cliphist"), runDir: p("run/ch"), file: p("st/clipboard.gpg"), pins: p("st/clip-pins.json"), tags: p("st/clip-tags.json"), undo: p("st/undo") };
        const db = p("cache/cliphist/db");
        assert.equal(spawnSync("cliphist", ["-db-path", db, "store"], { input: "old text" }).status, 0);
        assert.equal(s.run(S.oldCmd(false, o)).status, 0, "an entry is old history");
        assert.equal(spawnSync("cliphist", ["-db-path", db, "wipe"]).status, 0);
        assert.ok(fs.readdirSync(p("cache/cliphist")).includes("db"));
        assert.notEqual(s.run(S.oldCmd(false, o)).status, 0, "an empty db is a new install");
        fs.writeFileSync(db, "not a db");
        assert.equal(s.run(S.oldCmd(false, o)).status, 0, "unreadable: kept as history, never dropped by a guess");
    } finally { s.done(); }
});

test("pins are handled by their id, so two pins that share their first 20 000 letters are never mixed up", () => {
    const fs = require("node:fs"), path = require("node:path");
    const c = fs.readFileSync(path.join(__dirname, "../services/Clipboard.qml"), "utf8");
    assert.match(c, /function pinOf\(p: var\): var \{ return p && p\.id \? storePins\.find\(x => x\.id === p\.id\) \?\? null : null; \}/);
    for (const f of ["unpin(p: var)", "pinTags(p: var)", "setPinTags(p: var, list: var)", "savePinEdit(p: var, text: string)"]) assert.ok(c.includes("function " + f), f);
    const l = fs.readFileSync(path.join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    assert.ok(!/Clipboard\.(unpin|pinTags|setPinTags|savePinEdit)\((r\.pin|p|r\?\.pin)\.text/.test(l), "the launcher passes the pin, not its text");
});

test("switchLeft: how many old entries did not come across, read from the import's last line", () => {
    assert.equal(S.switchLeft('{"count":5,"tooBig":1,"dropped":2}\n'), 3);
    assert.equal(S.switchLeft('built\n{"count":5,"tooBig":0,"dropped":0}\n'), 0);
    assert.equal(S.switchLeft('{"count":0}\n'), 0);
    assert.equal(S.switchLeft("oops"), 0);
    const fs = require("node:fs"), path = require("node:path");
    const c = fs.readFileSync(path.join(__dirname, "../services/Clipboard.qml"), "utf8");
    assert.match(c, /root\.switchLeft = code === 0 \? CS\.switchLeft\(switchOut\.text\) : 0;/);
    const s = fs.readFileSync(path.join(__dirname, "../modules/settings/pages/LauncherPage.qml"), "utf8");
    assert.match(s, /Clipboard\.switchLeft > 0 \? I18n\.tr\("%1 mục cũ không chuyển sang được \(quá lớn hoặc vượt giới hạn lịch sử\); xoá lịch sử cũ sẽ mất chúng"\)\.arg\(Clipboard\.switchLeft\)/);
});

test("what did not come across is kept on disk, so the warning by 'drop the old history' is still there after the shell restarts, and goes with the old history", () => {
    const s = rig();
    try {
        const p = n => path.join(s.d, n);
        s.put("build", "#!/bin/sh\nexit 0\n");
        s.put("cliphist", "#!/bin/sh\necho '1\told'\n");
        s.put("sell-clip", FAKE.replace("thumb)", 'import-cliphist) echo \'{"count":5,"tooBig":1,"dropped":2}\' ;;\nthumb)'));
        const left = p("st/clip-left.json");
        fs.mkdirSync(p("st"), { recursive: true });
        const r = s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", left));
        assert.equal(r.status, 0);
        assert.equal(S.switchLeft(r.stdout), 3);
        const o = { cacheDir: p("cache/cliphist"), runDir: p("run/ch"), file: p("st/clipboard.gpg"), pins: p("st/clip-pins.json"), tags: p("st/clip-tags.json"), undo: p("st/undo"), left };
        fs.mkdirSync(p("cache/cliphist"), { recursive: true });
        fs.writeFileSync(p("cache/cliphist/db"), "x");
        const look = s.run(S.oldCmd(false, o));
        assert.equal(look.status, 0);
        assert.equal(S.switchLeft(look.stdout), 3, "a fresh shell reads the count back");
        assert.equal(s.run(S.oldCmd(true, o)).status, 0);
        assert.ok(!fs.readdirSync(p("st")).includes("clip-left.json"));
        assert.equal(s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", left)).status, 0);
        s.put("fail-import-cliphist", "7");
        assert.equal(s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", left)).status, 7);
        assert.equal(S.switchLeft(fs.readFileSync(left, "utf8")), 3, "a failed import keeps the count from before");
        fs.rmSync(p("fail-import-cliphist"));
        s.put("log", "");
        const nowhere = s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", p("no/such/dir/left.json")));
        assert.equal(nowhere.status, 22, "no place to keep the count: stop before anything is imported");
        assert.doesNotMatch(s.log(), /import/);
        fs.writeFileSync(left, '{"count":0,"tooBig":0,"dropped":0}\n');
        fs.mkdirSync(left + ".part");
        const unsaved = s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", left));
        assert.equal(unsaved.status, 0, "the store is in use even when the new count could not be written");
        assert.equal(S.switchLeft(unsaved.stdout), 3, "the count still reaches this shell");
        assert.equal(S.switchLeft(fs.readFileSync(left, "utf8"), 0), -1, "an old count of 0 does not stay on disk: a fresh shell knows it does not know");
        assert.equal(S.switchLeft(fs.readFileSync(left, "utf8"), 3), 3, "this shell keeps the count it was told");
        fs.rmSync(left + ".part", { recursive: true });
        assert.deepEqual(fs.readdirSync(p("st")).filter(n => n.includes("left")).sort(), ["clip-left.json"], "no half-written file left over");
        const tools = p("tools");
        fs.mkdirSync(tools);
        for (const t of ["bash", "sh", "cp", "mv", "rm", "cat", "tail", "dirname", "printf"]) fs.symlinkSync(require("node:child_process").execFileSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).trim(), path.join(tools, t));
        const bare = s.run(S.switchCmd(s.bin, p("build"), false, "/p", "/t", left), { PATH: tools });
        assert.equal(bare.status, 0, "no cliphist: the store is still turned on");
        assert.equal(S.switchLeft(bare.stdout), -1, "no cliphist to read the old history: what stayed behind is not known");
        assert.equal(S.switchLeft(fs.readFileSync(left, "utf8"), 0), -1);
    } finally { s.done(); }
    assert.equal(S.switchLeft("", 4), 4, "nothing to read keeps what is known");
    assert.equal(S.switchLeft('{"count":1,"tooBig":0,"dropped":0}', 4), 0);
    const page = fs.readFileSync(path.join(__dirname, "../modules/settings/pages/LauncherPage.qml"), "utf8");
    assert.match(page, /Clipboard\.sell && Clipboard\.oldHistory && Clipboard\.switchLeft > 0 \? I18n\.tr\("%1 mục cũ/);
    assert.match(page, /Clipboard\.sell && Clipboard\.oldHistory && Clipboard\.switchLeft < 0 \? I18n\.tr\("Chưa xác minh được mục nào không chuyển sang kho; xoá lịch sử cũ có thể mất dữ liệu"\)/);
    const c = fs.readFileSync(path.join(__dirname, "../services/Clipboard.qml"), "utf8");
    assert.match(c, /root\.switchLeft = dropping \|\| code !== 0 \? 0 : CS\.switchLeft\(oldOut\.text, root\.switchLeft\);/);
});

test("autoStore: a new install uses the Sell store by itself, only when it is built, no old history (cliphist db, clipboard.gpg, pins, tags) and no encryption, and never over the user's own choice", () => {
    const base = { loaded: true, set: false, built: true, looked: true, old: false, encrypt: false };
    assert.equal(S.autoStore(base), true);
    for (const [k, v] of [["loaded", false], ["set", true], ["built", false], ["looked", false], ["old", true], ["encrypt", true]])
        assert.equal(S.autoStore({ ...base, [k]: v }), false, k);
    assert.equal(S.autoStore(null), false);
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    assert.match(read("config/Config.qml"), /function isSet\(path: string\): bool \{ return Merge\.getPath\(user, path, undefined\) !== undefined; \}/);
    const svc = read("services/Clipboard.qml");
    assert.match(svc, /readonly property bool autoStore: CS\.autoStore\(\{ loaded: Config\.loadedOk && !Config\.parseError, set: Config\.isSet\("clipboard\.sellStore"\), built: ClipCrypt\.built, looked: oldLooked, old: oldHistory, encrypt: ClipCrypt\.on \}\)/);
    assert.match(svc, /onAutoStoreChanged: if \(autoStore\) Qt\.callLater\(\(\) => \{ if \(autoStore\) Config\.set\("clipboard\.sellStore", true\); \}\)/);
    assert.match(svc, /Component\.onCompleted: \{ applySkip\(\); lookOld\(\); \}/);
    const decided = { loaded: true, set: false, built: true, encrypt: false, looked: false, auto: false };
    assert.equal(S.storeDecided(decided), false, "nothing is recorded into cliphist before the old history is looked at: its first copy would look like old history");
    assert.equal(S.storeDecided({ ...decided, looked: true }), true);
    assert.equal(S.storeDecided({ ...decided, looked: true, auto: true }), false, "not while switching to the Sell store");
    for (const k of ["set", "encrypt"]) assert.equal(S.storeDecided({ ...decided, [k]: true }), true, k);
    assert.equal(S.storeDecided({ ...decided, built: false }), true);
    assert.match(svc, /readonly property bool recording: C\.recording\(available, paused\) && ClipCrypt\.ready && storeDecided\n/);
    assert.match(svc, /readonly property bool storeDecided: CS\.storeDecided\(\{ loaded: Config\.loadedOk && !Config\.parseError, set: Config\.isSet\("clipboard\.sellStore"\), built: ClipCrypt\.built, encrypt: ClipCrypt\.on, looked: oldLooked, auto: autoStore \}\)/);
});

test("cliphist is optional: the Sell store is the default, cliphist only for an old history kept as it was", () => {
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    assert.doesNotMatch(read("packages/required.txt"), /^cliphist\b/m);
    assert.match(read("packages/optional.txt"), /^## cliphist \|[^\n]*\ncliphist\n/m);
});

test("nothing is recorded before the config is read (it may say paused or encrypted); turning the Sell store off without cliphist installs cliphist first and keeps the Sell store until it is there", () => {
    const decided = { loaded: true, set: false, built: true, encrypt: false, looked: true, auto: false };
    assert.equal(S.storeDecided(decided), true);
    assert.equal(S.storeDecided({ ...decided, loaded: false }), false, "config still loading");
    assert.equal(S.storeDecided({ ...decided, loaded: false, set: true }), false);
    assert.equal(S.offPlan({ cliphist: true }), "off");
    assert.equal(S.offPlan({ cliphist: false }), "install");
    assert.equal(S.offPlan({}), "install");
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    const svc = read("services/Clipboard.qml");
    assert.match(svc, /readonly property bool storeDecided: CS\.storeDecided\(\{ loaded: Config\.loadedOk && !Config\.parseError, /);
    assert.match(svc, /if \(!on\) \{\n\s*if \(CS\.offPlan\(tools\) === "off"\) \{ Config\.set\("clipboard\.sellStore", false\); return; \}\n\s*offAfterInstall = Software\.installPackages\(\["cliphist"\]\);\n\s*if \(!offAfterInstall\) switchError = I18n\.tr\("Chưa cài %1"\)\.arg\("cliphist"\);\n\s*return;\n\s*\}/);
    assert.match(svc, /if \(root\.offAfterInstall && CS\.offPlan\(root\.tools\) === "off"\) \{ root\.offAfterInstall = false; Config\.set\("clipboard\.sellStore", false\); \}/);
    assert.match(svc, /function onJobChanged\(\): void \{ if \(Software\.job && !Software\.job\.running && \(Software\.job\.packages \?\? \[\]\)\.indexOf\("cliphist"\) >= 0 && Software\.job\.code !== 0\) root\.offAfterInstall = false; \}/, "a failed or cancelled install keeps the Sell store");
});
