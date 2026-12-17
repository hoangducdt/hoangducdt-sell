"use strict";
// LAN file sharing that LocalSend devices understand (6.131.1): "/lan" in the launcher finds devices by
// multicast and sends files through scripts/localsend.py (prepare-upload, then upload).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const { spawn } = require("node:child_process");
const LS = require("../lib/localsend.js");
const PY = path.join(__dirname, "..", "scripts", "localsend.py");

test("parseLine: devices, progress, done, errors; junk is null", () => {
    assert.deepEqual(LS.parseLine('{"t":"device","ip":"10.0.0.5","alias":"Phone","deviceType":"mobile","deviceModel":"Pixel","port":53317,"protocol":"https","fingerprint":"ab"}'),
        { t: "device", ip: "10.0.0.5", alias: "Phone", deviceType: "mobile", deviceModel: "Pixel", port: 53317, protocol: "https", fingerprint: "ab" });
    assert.deepEqual(LS.parseLine('{"t":"progress","sent":5,"total":10}'), { t: "progress", sent: 5, total: 10 });
    assert.deepEqual(LS.parseLine('{"t":"done"}'), { t: "done" });
    assert.deepEqual(LS.parseLine('{"t":"error","code":"rejected"}'), { t: "error", code: "rejected" });
    for (const j of ["", "x", "[]", '{"t":"what"}', '{"t":"device","ip":"1.2.3.4"}', '{"t":"device","ip":"a b","alias":"x"}', '{"t":"progress","sent":"a"}'])
        assert.equal(LS.parseLine(j), null, j);
});

test("addDevice: one row per device (by fingerprint, else ip), sorted by name", () => {
    let l = [];
    l = LS.addDevice(l, { ip: "10.0.0.9", alias: "b", fingerprint: "f1" });
    l = LS.addDevice(l, { ip: "10.0.0.8", alias: "a", fingerprint: "f2" });
    l = LS.addDevice(l, { ip: "10.0.0.7", alias: "b2", fingerprint: "f1" });
    assert.deepEqual(l.map(d => d.alias), ["a", "b2"]);
});

test("argv: discover / send; alias trimmed, only real files", () => {
    assert.deepEqual(LS.discoverArgv("/s", 4, " me "), ["python3", "-I", "/s/scripts/localsend.py", "discover", "4", "me"]);
    assert.deepEqual(LS.sendArgv("/s", { ip: "10.0.0.5", port: 53317, protocol: "http" }, "", ["/a b", "", null]),
        ["python3", "-I", "/s/scripts/localsend.py", "send", "10.0.0.5", "53317", "http", "", "/a b"]);
    assert.equal(LS.sendArgv("/s", { ip: "10.0.0.5" }, "", []), null);
    assert.equal(LS.sendArgv("/s", { ip: "-x" }, "", ["/a"]), null);
});

test("errorLabel / iconOf: every code has a Vietnamese label; unknown → generic", () => {
    for (const c of ["rejected", "pin", "busy", "unreachable", "bad-file"]) assert.ok(LS.errorLabel(c).length > 3, c);
    assert.equal(LS.errorLabel("http-500"), LS.errorLabel("whatever"));
    assert.equal(LS.iconOf("mobile"), "smartphone");
    assert.equal(LS.iconOf("??"), "devices");
});

// A fake receiver (plain HTTP): what the script sends, and the answer it gets
function receiver(status) {
    const seen = { prepare: null, uploads: [] };
    const srv = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", c => chunks.push(c));
        req.on("end", () => {
            const body = Buffer.concat(chunks), u = new URL(req.url, "http://x");
            if (u.pathname === "/api/localsend/v2/prepare-upload") {
                seen.prepare = JSON.parse(body.toString());
                if (status !== 200) { res.writeHead(status); return res.end(); }
                const files = Object.fromEntries(Object.keys(seen.prepare.files).map(id => [id, "tok-" + id]));
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ sessionId: "S1", files }));
            }
            if (u.pathname === "/api/localsend/v2/upload") {
                seen.uploads.push({ q: Object.fromEntries(u.searchParams), body: body.toString() });
                res.writeHead(200); return res.end();
            }
            res.writeHead(404); res.end();
        });
    });
    return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ srv, seen, port: srv.address().port })));
}
function run(args) {
    return new Promise(r => {
        const p = spawn("python3", ["-I", PY].concat(args));
        let out = "";
        p.stdout.on("data", d => out += d);
        p.on("close", code => r({ code, lines: out.trim().split("\n").map(LS.parseLine).filter(Boolean) }));
    });
}

test("localsend.py send: prepare-upload (info, files) then upload (ids, token, body)", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ls-")), f = path.join(d, "hello world.txt");
    fs.writeFileSync(f, "xin chào");
    const { srv, seen, port } = await receiver(200);
    try {
        const r = await run(["send", "127.0.0.1", String(port), "http", "Tester", f]);
        assert.equal(r.code, 0);
        assert.equal(r.lines[r.lines.length - 1].t, "done");
        assert.ok(r.lines.some(l => l.t === "progress" && l.sent === l.total));
        assert.equal(seen.prepare.info.alias, "Tester");
        assert.equal(seen.prepare.info.version.split(".")[0], "2");
        const [meta] = Object.values(seen.prepare.files);
        assert.equal(meta.fileName, "hello world.txt");
        assert.equal(meta.size, Buffer.byteLength("xin chào"));
        assert.equal(seen.uploads.length, 1);
        assert.deepEqual(seen.uploads[0].q, { sessionId: "S1", fileId: meta.id, token: "tok-" + meta.id });
        assert.equal(seen.uploads[0].body, "xin chào");
    } finally { srv.close(); fs.rmSync(d, { recursive: true }); }
});

test("localsend.py send: 403 → rejected, nothing uploaded; no receiver → unreachable; missing file → bad-file", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ls-")), f = path.join(d, "a.bin");
    fs.writeFileSync(f, "x");
    const { srv, seen, port } = await receiver(403);
    try {
        let r = await run(["send", "127.0.0.1", String(port), "http", "T", f]);
        assert.equal(r.code, 1);
        assert.deepEqual(r.lines.pop(), { t: "error", code: "rejected" });
        assert.equal(seen.uploads.length, 0);
        srv.close();
        r = await run(["send", "127.0.0.1", String(port), "http", "T", f]);
        assert.deepEqual(r.lines.pop(), { t: "error", code: "unreachable" });
        r = await run(["send", "127.0.0.1", String(port), "http", "T", path.join(d, "none")]);
        assert.deepEqual(r.lines.pop(), { t: "error", code: "bad-file" });
    } finally { srv.close(); fs.rmSync(d, { recursive: true }); }
});

// Audit 10 R1#1: one shared asker answered the newest ask — "Accept" on an old notification (its ask
// expired after ASK_SECONDS, then another device asked) accepted the other device's files. Each ask
// now runs its own notify-send and its answer line carries that ask's id.
test("answer of an expired ask is never applied to a newer one", () => {
    const { execFileSync } = require("node:child_process");
    const run = argv => execFileSync(argv[0], argv.slice(1), { encoding: "utf8" });
    const a = LS.askArgv("aaaa11112222", ["echo", "accept"]);
    assert.equal(LS.answerLine(run(a)), "accept aaaa11112222\n");
    // closed without a choice → a reject of that same ask
    assert.equal(LS.answerLine(run(LS.askArgv("bbbb11112222", ["true"]))), "reject bbbb11112222\n");
    // anything but "accept" is a reject
    assert.equal(LS.answerLine(run(LS.askArgv("cccc11112222", ["echo", "acceptX"]))), "reject cccc11112222\n");
    // an id that is not the receiver's is never put in a command
    assert.equal(LS.askArgv("x; rm -rf ~", ["true"]), null);
    assert.equal(LS.answerLine("accept"), "");
    assert.equal(LS.answerLine("accept ../x"), "");
    assert.deepEqual(LS.parseLine('{"t":"expired","id":"aaaa11112222"}'), { t: "expired", id: "aaaa11112222" });
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services", "LocalSend.qml"), "utf8");
    assert.doesNotMatch(qml, /root\.asked\b/, "no shared 'asked' the answer is applied to");
    assert.match(qml, /LS\.answerLine\(/);
    assert.match(qml, /LS\.askArgv\(/);
});

test("an expired ask's notification closes: notify-send gets SIGINT when its ask is stopped", async () => {
    const { spawn } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "lsask-")), mark = path.join(d, "int");
    // a notify-send stand-in that records SIGINT (what libnotify's closes its notification on)
    const fake = ["python3", "-c", `import signal,sys,time
def h(*a):
    open(${JSON.stringify(mark)},"w").write("int"); sys.exit(0)
signal.signal(signal.SIGINT,h)
time.sleep(30)`];
    const argv = LS.askArgv("dddd11112222", fake);
    const p = spawn(argv[0], argv.slice(1));
    let out = ""; p.stdout.on("data", c => out += c);
    await new Promise(r => setTimeout(r, 500));
    p.kill("SIGTERM");
    await new Promise(r => setTimeout(r, 800));
    assert.equal(fs.existsSync(mark), true, "notify-send was not told to close");
    fs.rmSync(d, { recursive: true });
});

// audit 10 R2#14: with no alias (the default) the machine's hostname went out to every device on the
// LAN (often the owner's name). A name made from the certificate's fingerprint instead (random when
// there is none), never the hostname.
test("name('') does not give the hostname", () => {
    const os = require("node:os"), { spawnSync } = require("node:child_process");
    const py = `import importlib.util, sys
s = importlib.util.spec_from_file_location("ls", sys.argv[1]); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
print(m.name(""), m.name("  "), m.name("", "ab12cd34ef"), m.name(" Mine "), sep="|")`;
    const r = spawnSync("python3", ["-I", "-c", py, PY], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const [a, b, c, d] = r.stdout.trim().split("|");
    for (const n of [a, b, c]) { assert.ok(n && !n.includes(os.hostname()), n); assert.match(n, /^Linux-[0-9A-F]{6}$/); }
    assert.equal(c, "Linux-AB12CD", "from the fingerprint: the same at every start");
    assert.equal(d, "Mine");
});
