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
                const files = {};
                for (const id of Object.keys(seen.prepare.files)) files[id] = "tok-" + id;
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
