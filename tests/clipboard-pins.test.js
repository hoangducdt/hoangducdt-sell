"use strict";
// Clipboard (5.57): what a password manager marks secret never reaches the history, and pinned texts
// stay at the top (kept by the shell in a file only the user can read, not wiped with the history).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const C = require("../lib/clipboard.js");

// a fake cliphist on PATH that records each store
function fakeBin() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
    fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\necho "$1:$(cat)" >> "$(dirname "$0")/stored"\n', { mode: 0o755 });
    return d;
}

test("the store watcher skips what wl-paste marks sensitive (x-kde-passwordManagerHint), stores the rest", () => {
    const d = fakeBin();
    try {
        const argv = C.watchCmd("text");
        assert.deepEqual(argv.slice(0, 4), ["wl-paste", "--type", "text", "--watch"]);
        const cmd = argv.slice(4);   // what wl-paste runs on each change, stdin = the clipboard
        const run = (state, input) => spawnSync(cmd[0], cmd.slice(1), { input, env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }, state === undefined ? {} : { CLIPBOARD_STATE: state }) });
        run("sensitive", "hunter2");
        run("data", "hello");
        run(undefined, "old wl-clipboard");   // (before 2.3 nothing is marked: stored as before)
        assert.equal(fs.readFileSync(path.join(d, "stored"), "utf8"), "store:hello\nstore:old wl-clipboard\n");
        assert.equal(C.watchCmd("image")[2], "image");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("pins: newest first, no doubles, a bounded list, junk ignored", () => {
    assert.deepEqual(C.parsePins(""), []);
    assert.deepEqual(C.parsePins("{"), []);
    assert.deepEqual(C.parsePins('[{"text":"a","at":1},{"text":""},{"x":1},"s",{"text":"b","at":"z"}]'), [{ text: "a", at: 1 }, { text: "b", at: 0 }]);
    let p = C.addPin([], "a", 1);
    p = C.addPin(p, "b", 2);
    p = C.addPin(p, "a", 3);
    assert.deepEqual(p.map(x => x.text), ["a", "b"]);
    assert.deepEqual(C.removePin(p, "a").map(x => x.text), ["b"]);
    assert.deepEqual(C.addPin(p, "", 4), p, "empty text is not pinned");
    let many = [];
    for (let i = 0; i < C.MAX_PINS + 5; i++) many = C.addPin(many, "t" + i, i);
    assert.equal(many.length, C.MAX_PINS);
    assert.equal(many[0].text, "t" + (C.MAX_PINS + 4));
    assert.deepEqual(C.parsePins(C.serializePins(p)), p);
    assert.equal(C.isPinned(p, "b"), true);
    assert.equal(C.isPinned(p, "c"), false);
});

test("the pins file is written readable by the user only (0600), atomically", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
    try {
        const f = path.join(d, "sub", "clip-pins.json");
        const argv = require("../lib/proc.js").atomicWriteArgv(f);
        const r = spawnSync(argv[0], argv.slice(1), { input: "[1]\n" });
        assert.equal(r.status, 0, String(r.stderr));
        assert.equal(fs.readFileSync(f, "utf8"), "[1]\n");
        assert.equal(fs.statSync(f).mode & 0o777, 0o600);
        assert.deepEqual(fs.readdirSync(path.dirname(f)), ["clip-pins.json"], "no temp file left");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("copySecret: an old wl-copy without --sensitive still copies, then that exact entry leaves the history (audit 8 R2#L4)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
    try {
        // wl-copy before 2.3: --sensitive is an unknown option; a plain copy is "stored" by the watcher
        fs.writeFileSync(path.join(d, "wl-copy"), '#!/bin/sh\n[ "$1" = --sensitive ] && exit 1\nt=$(cat)\nprintf "%s\\n" "$t" >> "$(dirname "$0")/copied"\n'
            + 'printf "9\\t%s\\n" "$t" >> "$(dirname "$0")/hist"\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "hist"), "7\tcode 123456 here\n8\t123456x\n5\t0123456\n4\t123456.0\n");
        fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\nh="$(dirname "$0")/hist"\ncase "$1" in list) cat "$h";; '
            + 'delete) l=$(cat); grep -vxF -- "$l" "$h" > "$h.n"; mv "$h.n" "$h";; esac\n', { mode: 0o755 });
        const o = C.copySecretCmd("123456"), cmd = o.command;
        const env = Object.assign({}, process.env, o.environment, { PATH: d + ":" + process.env.PATH });
        const r = spawnSync(cmd[0], cmd.slice(1), { env });
        assert.equal(r.status, 0, String(r.stderr));
        assert.equal(fs.readFileSync(path.join(d, "copied"), "utf8"), "123456\n");
        assert.equal(fs.readFileSync(path.join(d, "hist"), "utf8"), "7\tcode 123456 here\n8\t123456x\n5\t0123456\n4\t123456.0\n",
            "only the exact entry goes — 0123456 / 123456.0 are other texts (audit 9 R2-L2: awk compared them as numbers)");
        // a wl-copy that knows --sensitive: nothing else runs
        fs.writeFileSync(path.join(d, "wl-copy"), '#!/bin/sh\necho "$@ <$(cat)>" >> "$(dirname "$0")/new"\n', { mode: 0o755 });
        spawnSync(cmd[0], cmd.slice(1), { env });
        assert.equal(fs.readFileSync(path.join(d, "new"), "utf8"), "--sensitive <123456>\n", "the text on stdin");
        // never in argv: /proc/<pid>/cmdline is readable by every user (audit 9 R2-L3)
        assert.ok(!cmd.some(a => a.includes("123456")), "the secret is not an argument");
        const src = fs.readFileSync(path.join(__dirname, "..", "services/Clipboard.qml"), "utf8");
        assert.match(src, /execDetached\(C\.copySecretCmd\(text\)\)/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// 6.4: private mode — nothing new is stored while the history is paused (clipboard.paused)
test("recording: the watchers run only with cliphist + wl-paste and not paused", () => {
    const C2 = require("../lib/clipboard.js");
    assert.equal(C2.recording(true, false), true);
    assert.equal(C2.recording(true, true), false);
    assert.equal(C2.recording(false, false), false);
});

// audit 10 R2#13: a copied text (a journal line, a pin, a password-like snippet) sat in wl-copy's argv —
// readable by every user in /proc/<pid>/cmdline for as long as wl-copy serves it. In the environment
// (its owner only) and on stdin instead, like copySecretCmd.
test("copyText does not put the text in argv", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipcp-"));
    try {
        const bin = path.join(d, "bin"); fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "wl-copy"), `#!/bin/sh\nprintf '%s\\n' "$*" > "${d}/argv"; cat > "${d}/in"\n`, { mode: 0o755 });
        const o = C.copyTextCmd("s3cret -- line\nzwei");
        assert.ok(!o.command.some(a => a.includes("s3cret")), "the text in argv: " + JSON.stringify(o.command));
        const r = spawnSync(o.command[0], o.command.slice(1), { env: { ...process.env, ...o.environment, PATH: bin + ":" + process.env.PATH } });
        assert.equal(r.status, 0, String(r.stderr));
        assert.equal(fs.readFileSync(path.join(d, "in"), "utf8"), "s3cret -- line\nzwei");
        assert.doesNotMatch(fs.readFileSync(path.join(d, "argv"), "utf8"), /s3cret/);
        const src = fs.readFileSync(path.join(__dirname, "..", "services", "Clipboard.qml"), "utf8");
        assert.match(src, /function copyText\(text: string\): void \{ Quickshell\.execDetached\(C\.copyTextCmd\(text\)\); \}/);
        // and no other place copies with the text in wl-copy's argv
        const left = require("node:child_process").execSync("git ls-files '*.qml'", { cwd: path.join(__dirname, ".."), encoding: "utf8" }).trim().split("\n")
            .filter(f => /\[\s*"wl-copy"\s*,\s*"--"/.test(fs.readFileSync(path.join(__dirname, "..", f), "utf8")));
        assert.deepEqual(left, []);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
