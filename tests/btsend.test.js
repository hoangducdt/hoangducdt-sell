const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const B = require("../lib/btsend.js");
const SCRIPT = path.join(__dirname, "..", "scripts", "bt-sendfile.sh");

test("argv: a MAC address and an absolute file, else nothing", () => {
    assert.deepEqual(B.argv("/s/bt.sh", "AA:BB:CC:DD:EE:FF", "/home/u/a b.jpg"), ["/s/bt.sh", "AA:BB:CC:DD:EE:FF", "/home/u/a b.jpg"]);
    assert.equal(B.argv("/s/bt.sh", "AA:BB", "/x"), null);
    assert.equal(B.argv("/s/bt.sh", "AA:BB:CC:DD:EE:FF", "rel.txt"), null);
    assert.equal(B.argv("/s/bt.sh", "AA:BB:CC:DD:EE:FF", "/a\nb"), null);
    assert.equal(B.argv("", "AA:BB:CC:DD:EE:FF", "/x"), null);
});

test("parse: the last @ line — done, a known reason, or obexd's words", () => {
    assert.deepEqual(B.parse("noise\n@done\n"), { ok: true });
    assert.deepEqual(B.parse("@fail rejected"), { ok: false, reason: "rejected", text: "" });
    assert.deepEqual(B.parse("@fail Unable to connect"), { ok: false, reason: "", text: "Unable to connect" });
    assert.deepEqual(B.parse(""), { ok: false, reason: "", text: "" });
    for (const k of Object.keys(B.REASONS)) assert.ok(B.REASONS[k]);
});

// the script against a fake gdbus: CreateSession / SendFile answer, Status is what STATUS says
function run(status, file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "btsend-"));
    const calls = path.join(dir, "calls");
    fs.writeFileSync(path.join(dir, "gdbus"), `#!/bin/sh
echo "$*" >> "${calls}"
case "$*" in
  monitor*) exec sleep 5 ;;
  *CreateSession*) echo "(objectpath '/org/bluez/obex/client/session3',)" ;;
  *SendFile*) echo "(objectpath '/org/bluez/obex/client/session3/transfer7', {'Status': <'queued'>})" ;;
  *Transfer1\\ Status*) [ "${status}" = gone ] && exit 1; echo "(<'${status}'>,)" ;;
  *RemoveSession*) echo "()" ;;
esac
`, { mode: 0o755 });
    const r = spawnSync("sh", [SCRIPT, "AA:BB:CC:DD:EE:FF", file], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH, XDG_RUNTIME_DIR: dir }), encoding: "utf8", timeout: 10000 });
    const log = fs.existsSync(calls) ? fs.readFileSync(calls, "utf8") : "";
    const left = fs.readdirSync(dir).filter(f => f.startsWith("sell-btsend"));
    fs.rmSync(dir, { recursive: true, force: true });
    return { out: r.stdout, code: r.status, log, left };
}

test("bt-sendfile.sh: complete → @done, session removed, no temp file left", () => {
    const r = run("complete", __filename);
    assert.equal(r.out.trim(), "@done");
    assert.equal(r.code, 0);
    assert.match(r.log, /CreateSession AA:BB:CC:DD:EE:FF \{'Target': <'opp'>\}/);
    assert.match(r.log, /ObjectPush1\.SendFile .*btsend\.test\.js/);
    assert.match(r.log, /RemoveSession \/org\/bluez\/obex\/client\/session3/);
    assert.deepEqual(r.left, []);
});

test("bt-sendfile.sh: error / gone without complete → rejected; a missing file stops first", () => {
    assert.equal(run("error", __filename).out.trim(), "@fail rejected");
    assert.equal(run("gone", __filename).out.trim(), "@fail rejected");
    const m = run("complete", "/nonexistent/file");
    assert.equal(m.out.trim(), "@fail no-file");
    assert.equal(m.log, "");
});

// audit 10 R1#9: stopped half-way (TERM / INT / HUP: the shell quitting, a send cancelled) the script
// left `gdbus monitor` running, its temp file and obexd's session behind
test("bt-sendfile.sh: stopped while waiting → no monitor left, no temp file, the session removed", async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "btsend-"));
        const calls = path.join(dir, "calls"), mon = path.join(dir, "mon");
        fs.writeFileSync(path.join(dir, "gdbus"), `#!/bin/sh
echo "$*" >> "${calls}"
case "$*" in
  monitor*) echo $$ > "${mon}"; exec sleep 977 ;;
  *CreateSession*) echo "(objectpath '/org/bluez/obex/client/session3',)" ;;
  *SendFile*) echo "(objectpath '/org/bluez/obex/client/session3/transfer7', {'Status': <'queued'>})" ;;
  *Transfer1\\ Status*) echo "(<'active'>,)" ;;
  *RemoveSession*) echo "()" ;;
esac
`, { mode: 0o755 });
        const ch = require("node:child_process").spawn("sh", [SCRIPT, "AA:BB:CC:DD:EE:FF", __filename], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH, XDG_RUNTIME_DIR: dir }), stdio: ["ignore", "pipe", "pipe"] });
        let out = ""; ch.stdout.on("data", d => out += d);
        const done = new Promise(r => ch.on("exit", () => r()));
        for (let i = 0; i < 200 && !fs.existsSync(mon); i++) await sleep(25);
        await sleep(200);
        const p = Number(fs.readFileSync(mon, "utf8"));
        ch.kill(sig);
        await Promise.race([done, sleep(5000)]);
        await sleep(100);
        let alive = false; try { process.kill(p, 0); alive = !/ Z /.test(fs.readFileSync(`/proc/${p}/stat`, "utf8")); } catch { /* gone */ }
        if (alive) process.kill(p, "SIGKILL");
        const log = fs.readFileSync(calls, "utf8"), left = fs.readdirSync(dir).filter(f => f.startsWith("sell-btsend"));
        fs.rmSync(dir, { recursive: true, force: true });
        assert.ok(!alive, sig + ": gdbus monitor left running");
        assert.deepEqual(left, [], sig + ": temp file left");
        assert.match(log, /RemoveSession/, sig + ": obexd's session left");
        assert.match(out, /@fail cancelled/, sig);
    }
    const qml = fs.readFileSync(path.join(__dirname, "..", "services", "BtSend.qml"), "utf8");
    assert.match(qml, /proc\.command = Proc\.guarded\(a\)/, "the script dies with the shell");
});
