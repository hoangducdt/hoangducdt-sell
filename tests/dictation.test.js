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

test("locked or asked for a password: listening stops, preparing is dropped before the microphone opens (audit 12 R1#3, R2#4)", () => {
    assert.deepEqual(["idle", "checking", "starting", "listening", "transcribing"].map(D.whenBlocked), ["", "cancel", "cancel", "stop", ""]);
    const src = fs.readFileSync(path.join(__dirname, "../services/Dictation.qml"), "utf8");
    assert.match(src, /onBlockedChanged:[^\n]*D\.whenBlocked\(phase\)/);
});

test("a cancelled run leaves nothing for the next one: its timers and text go (audit 12 R1#3)", () => {
    const src = fs.readFileSync(path.join(__dirname, "../services/Dictation.qml"), "utf8");
    const body = n => new RegExp("function " + n + "\\(\\): void \\{([\\s\\S]*?)\\n    \\}").exec(src)[1];
    assert.match(body("forget"), /focusBack\.stop\(\)[\s\S]*settle\.stop\(\)[\s\S]*focusBack\.raw = ""/);
    assert.match(body("cancel"), /forget\(\)/);
    assert.match(body("start"), /forget\(\)/);
});

function fakeStt(t, files, args, stop) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stt-")), wav = path.join(dir, "v.wav");
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(wav, "x"); fs.writeFileSync(path.join(dir, "m.bin"), "x");
    for (const n in files) fs.writeFileSync(path.join(dir, n), "#!/bin/bash\n" + files[n], { mode: 0o755 });
    const run = path.join(dir, "run.sh");
    fs.writeFileSync(run, `bash "$@" & p=$!; ${stop ? "sleep 0.6; kill -TERM $p; " : ""}wait $p; echo "rc=$?"\n`);
    const r = spawnSync("bash", [run, path.join(__dirname, "../scripts/stt.sh"), ...args(dir, wav)], { encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH, D: dir } });
    return { dir, wav, out: r.stdout + r.stderr };
}

test("stt.sh: a cancel ends whisper / curl too, so no recording is still sent (audit 12 R1#22, R2#6)", t => {
    for (const [engine, name] of [["local", "whisper-cli"], ["openai", "curl"]]) {
        const slow = 'echo $$ > "$D/pid"; exec sleep 30', files = { [name]: slow, "secret-tool": "echo k" };
        const began = Date.now(), r = fakeStt(t, files, (d, w) => engine === "local" ? ["local", w, "auto", d + "/m.bin"] : ["openai", w, "auto"], true);
        assert.ok(Date.now() - began < 8000, name + " went on after the cancel");
        const pid = Number(fs.readFileSync(path.join(r.dir, "pid"), "utf8"));
        assert.throws(() => process.kill(pid, 0), /ESRCH/, name);
        assert.ok(!fs.existsSync(r.wav), name + ": the recording");
        assert.deepEqual(fs.readdirSync(r.dir).filter(f => /v\.wav/.test(f)), [], name);
    }
});

test("stt.sh: the text comes back; a language is a code, never a file to upload (audit 12 R2#7)", t => {
    const local = fakeStt(t, { "whisper-cli": 'printf "  xin chào\\n [BLANK_AUDIO] thế giới\\n"' }, (d, w) => ["local", w, "vi", d + "/m.bin"]);
    assert.match(local.out, /^xin chào\s+thế giới\s*rc=0/);
    const api = fakeStt(t, { "secret-tool": "echo k", curl: 'printf "%s\\n" "$@" > "$D/args"; echo \'{"text":"hi"}\'' }, (d, w) => ["openai", w, "@/etc/hostname"]);
    assert.match(api.out, /hi\s*rc=0/);
    assert.ok(!/hostname/.test(fs.readFileSync(path.join(api.dir, "args"), "utf8")));
});
