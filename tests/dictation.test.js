const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const D = require("../lib/dictation.js");
const B = require("../lib/binds.js");

const ok = { engine: "local", aiOn: false, hasWhisper: true, hasModel: true, hasKey: false };
test("problem: the local engine needs whisper.cpp and a model, not the AI feature", () => {
    assert.equal(D.problem(ok), "");
    assert.equal(D.problem({ ...ok, hasWhisper: false }), "whisper");
    assert.equal(D.problem({ ...ok, hasModel: false }), "model");
});
test("problem: the API needs the AI feature on and a saved key", () => {
    assert.equal(D.problem({ ...ok, engine: "openai", aiOn: true, hasKey: true }), "");
    assert.equal(D.problem({ ...ok, engine: "openai", aiOn: false, hasKey: true }), "aioff");
    assert.equal(D.problem({ ...ok, engine: "openai", aiOn: true }), "key");
});

test("clean: one line, no control characters (a new line would press Enter in a terminal)", () => {
    assert.equal(D.clean("  xin chào\nrm -rf x\r\n\tthế giới \u0007\u001b[A "), "xin chào rm -rf x thế giới [A");
    assert.equal(D.clean("a\u2028b\u0085c"), "a b c");
    assert.equal(D.clean(null), "");
});

const base = { text: "xin chào", target: 7, focused: 7, locked: false, polkit: false, panel: false, wtype: true, to: "type" };
test("plan: typed only into the window that was in use when dictation began", () => {
    assert.deepEqual(D.plan(base), { how: "type", why: "" });
    assert.deepEqual(D.plan({ ...base, focused: 8 }), { how: "copy", why: "focus" });
    assert.deepEqual(D.plan({ ...base, focused: -1 }), { how: "copy", why: "focus" });
    assert.deepEqual(D.plan({ ...base, target: -1, focused: -1 }), { how: "copy", why: "nowindow" });
});
test("plan: never typed while locked, into a password prompt, or into a panel of the shell", () => {
    assert.deepEqual(D.plan({ ...base, locked: true }), { how: "copy", why: "locked" });
    assert.deepEqual(D.plan({ ...base, polkit: true }), { how: "copy", why: "prompt" });
    assert.deepEqual(D.plan({ ...base, panel: true }), { how: "copy", why: "focus" });
});
test("plan: no wtype, or the clipboard chosen → the clipboard; no text → nothing", () => {
    assert.deepEqual(D.plan({ ...base, wtype: false }), { how: "copy", why: "wtype" });
    assert.deepEqual(D.plan({ ...base, to: "copy" }), { how: "copy", why: "" });
    assert.deepEqual(D.plan({ ...base, text: "" }), { how: "none", why: "" });
});

test("typeArgv: the text is one argument after --, never part of a shell command", () => {
    assert.deepEqual(D.typeArgv('-k $(id); "x"'), ["wtype", "--", '-k $(id); "x"']);
});

test("every reason and problem has a message", () => {
    for (const k of ["focus", "nowindow", "locked", "prompt", "wtype", "failed", ""]) assert.ok(D.WHY[k], k);
    for (const k of ["whisper", "model", "aioff", "key"]) assert.ok(D.PROBLEMS[k], k);
    const T = require("../lib/i18n.js");
    for (const m of [...Object.values(D.WHY), ...Object.values(D.PROBLEMS)]) assert.ok(T.DICT[m], m);
});

test("a key is offered for it and the shortcut list names it", () => {
    const b = B.listBinds(fs.readFileSync(path.join(__dirname, "../niri/sell.kdl"), "utf8")).filter(x => x.action === "dictation toggle");
    assert.equal(b.length, 1);
    assert.notEqual(b[0].props["allow-when-locked"], "true");
    assert.ok(B.SHELL["dictation toggle"]);
    assert.equal(D.keyOf([{ key: "Mod+X", action: "dictation toggle" }]), "Mod+X");
    assert.equal(D.keyOf([]), "");
});

test("stt.sh deletes the recording when it ends, also on errors", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stt-")), wav = path.join(dir, "v.wav");
    fs.writeFileSync(wav, "x");
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/stt.sh"), "local", wav, "auto", path.join(dir, "none.bin")], { encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.equal(fs.existsSync(wav), false);
    fs.rmSync(dir, { recursive: true });
});
