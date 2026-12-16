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
