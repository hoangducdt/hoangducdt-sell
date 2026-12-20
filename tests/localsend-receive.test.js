"use strict";
// Receiving over the LAN (6.131.2): scripts/localsend.py receive asks before every transfer (a line on
// stdout, the answer on stdin), saves only what was asked, from that address, at its declared size, under
// a safe name that never overwrites.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const { spawn } = require("node:child_process");
const readline = require("node:readline");
const LS = require("../lib/localsend.js");
const PY = path.join(__dirname, "..", "scripts", "localsend.py");

function freePort() {
    return new Promise(r => { const s = http.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
}
// A receiver that answers every ask with `answer` ("accept" | "reject" | null = never)
async function receiver(answer, env, protocol) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lsr-")), state = fs.mkdtempSync(path.join(os.tmpdir(), "lss-"));
    const port = await freePort();
    const p = spawn("python3", ["-I", PY, "receive", String(port), protocol || "http", "Recv", dir, state, "nomc"], { env: Object.assign({}, process.env, env || {}) });
    const events = [];
    readline.createInterface({ input: p.stdout }).on("line", l => {
        const e = LS.parseLine(l);
        if (!e) return;
        events.push(e);
        if (e.t === "ask" && answer) p.stdin.write(answer + " " + e.id + "\n");
    });
    await new Promise((r, j) => {
        const t = setInterval(() => { if (events.some(e => e.t === "ready")) { clearInterval(t); r(); } }, 50);
        setTimeout(() => { clearInterval(t); j(new Error("receiver did not start")); }, 5000);
    });
    return { p, dir, state, port, events, stop() { p.kill(); fs.rmSync(dir, { recursive: true }); fs.rmSync(state, { recursive: true }); } };
}
function send(port, files, protocol) {
    return new Promise(r => {
        const p = spawn("python3", ["-I", PY, "send", "127.0.0.1", String(port), protocol || "http", "Sender"].concat(files));
        let out = "";
        p.stdout.on("data", d => out += d);
        p.on("close", code => r({ code, lines: out.trim().split("\n").map(LS.parseLine).filter(Boolean) }));
    });
}
function post(port, pathq, body) {
    return new Promise(r => {
        const q = http.request({ host: "127.0.0.1", port, path: pathq, method: "POST", headers: { "Content-Type": "application/json" } }, res => {
            let d = ""; res.on("data", c => d += c); res.on("end", () => r({ status: res.statusCode, body: d }));
        });
        q.on("error", () => r({ status: 0, body: "" }));
        q.end(body);
    });
}

test("parseLine: ask / recv / ready lines from the receiver", () => {
    assert.deepEqual(LS.parseLine('{"t":"ask","id":"a1","alias":"Phone","ip":"10.0.0.5","files":[{"name":"a.jpg","size":5}],"total":5}'),
        { t: "ask", id: "a1", alias: "Phone", ip: "10.0.0.5", files: [{ name: "a.jpg", size: 5 }], total: 5 });
    assert.deepEqual(LS.parseLine('{"t":"recv","id":"a1","name":"a.jpg","path":"/d/a.jpg"}'), { t: "recv", id: "a1", name: "a.jpg", path: "/d/a.jpg" });
    assert.deepEqual(LS.parseLine('{"t":"finished","id":"a1","count":1,"dir":"/d"}'), { t: "finished", id: "a1", count: 1, dir: "/d" });
    assert.deepEqual(LS.parseLine('{"t":"ready","port":53317,"fingerprint":"ab"}'), { t: "ready", port: 53317, fingerprint: "ab" });
    assert.equal(LS.parseLine('{"t":"ask","id":"a1"}'), null);
    assert.equal(LS.askBody({ alias: "Phone", files: [{ name: "a.jpg", size: 5 }], total: 5 }).length > 0, true);
});

test("receive: accepted → the files arrive whole in the folder; a name that exists gets (1)", async () => {
    const r = await receiver("accept");
    try {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "lsf-")), f = path.join(d, "ảnh 1.txt");
        fs.writeFileSync(f, "nội dung");
        let s = await send(r.port, [f]);
        assert.equal(s.lines.pop().t, "done");
        assert.equal(fs.readFileSync(path.join(r.dir, "ảnh 1.txt"), "utf8"), "nội dung");
        s = await send(r.port, [f]);
        assert.equal(s.lines.pop().t, "done");
        assert.equal(fs.readFileSync(path.join(r.dir, "ảnh 1 (1).txt"), "utf8"), "nội dung");
        assert.ok(r.events.some(e => e.t === "finished" && e.count === 1));
        fs.rmSync(d, { recursive: true });
    } finally { r.stop(); }
});

test("receive: rejected → 403 for the sender, nothing written", async () => {
    const r = await receiver("reject");
    try {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "lsf-")), f = path.join(d, "x.txt");
        fs.writeFileSync(f, "x");
        const s = await send(r.port, [f]);
        assert.deepEqual(s.lines.pop(), { t: "error", code: "rejected" });
        assert.deepEqual(fs.readdirSync(r.dir), []);
        fs.rmSync(d, { recursive: true });
    } finally { r.stop(); }
});

// Audit 10 R1#1: an ask nobody answers ends with an "expired" line (its id), so the shell drops that
// ask's notification instead of leaving its buttons live for the next device.
test("receive: an ask nobody answers expires — 403 for the sender, an expired line with its id", async () => {
    const r = await receiver(null, { SELL_LS_ASK_SECONDS: "1" });
    try {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "lsf-")), f = path.join(d, "x.txt");
        fs.writeFileSync(f, "x");
        const s = await send(r.port, [f]);
        assert.deepEqual(s.lines.pop(), { t: "error", code: "rejected" });
        const ask = r.events.find(e => e.t === "ask");
        assert.ok(ask);
        assert.ok(r.events.some(e => e.t === "expired" && e.id === ask.id), JSON.stringify(r.events));
        fs.rmSync(d, { recursive: true });
    } finally { r.stop(); }
});

test("receive: ../ names are cut to their last part; a wrong token or a body over the declared size is refused", async () => {
    const r = await receiver("accept");
    try {
        const info = { alias: "Evil", version: "2.1", deviceModel: null, deviceType: "desktop", fingerprint: "e", port: 1, protocol: "http" };
        const files = { f1: { id: "f1", fileName: "../../etc/x.txt", size: 3, fileType: "text/plain" }, f2: { id: "f2", fileName: "big.bin", size: 2, fileType: "application/octet-stream" } };
        const prep = await post(r.port, "/api/localsend/v2/prepare-upload", JSON.stringify({ info, files }));
        assert.equal(prep.status, 200);
        const { sessionId, files: tok } = JSON.parse(prep.body);
        assert.equal((await post(r.port, `/api/localsend/v2/upload?sessionId=${sessionId}&fileId=f1&token=bad`, "abc")).status, 403);
        assert.equal((await post(r.port, `/api/localsend/v2/upload?sessionId=${sessionId}&fileId=f2&token=${tok.f2}`, "abcdef")).status, 400);
        assert.equal((await post(r.port, `/api/localsend/v2/upload?sessionId=${sessionId}&fileId=f1&token=${tok.f1}`, "abc")).status, 200);
        assert.deepEqual(fs.readdirSync(r.dir).sort(), ["x.txt"]);
        assert.equal(fs.readFileSync(path.join(r.dir, "x.txt"), "utf8"), "abc");
    } finally { r.stop(); }
});

test("receive: a second sender while one is being asked gets 409; /info and /register answer with this device", async () => {
    const r = await receiver(null);
    try {
        const info = { alias: "A", version: "2.1", deviceType: "desktop", fingerprint: "a", port: 1, protocol: "http" };
        const files = { f: { id: "f", fileName: "a", size: 1, fileType: "text/plain" } };
        post(r.port, "/api/localsend/v2/prepare-upload", JSON.stringify({ info, files }));
        await new Promise(x => setTimeout(x, 400));
        assert.equal((await post(r.port, "/api/localsend/v2/prepare-upload", JSON.stringify({ info, files }))).status, 409);
        const reg = await post(r.port, "/api/localsend/v2/register", JSON.stringify(info));
        assert.equal(reg.status, 200);
        assert.equal(JSON.parse(reg.body).alias, "Recv");
    } finally { r.stop(); }
});

test("certificate: made once (0600 key) in the state folder; the fingerprint is its sha256", () => {
    const { spawnSync } = require("node:child_process");
    const st = fs.mkdtempSync(path.join(os.tmpdir(), "lsc-"));
    try {
        const a = spawnSync("python3", ["-I", PY, "cert", st], { encoding: "utf8" });
        assert.equal(a.status, 0, a.stderr);
        const fp = a.stdout.trim();
        assert.match(fp, /^[0-9A-F]{64}$/);
        assert.equal((fs.statSync(path.join(st, "localsend-key.pem")).mode & 0o777), 0o600);
        assert.equal(spawnSync("python3", ["-I", PY, "cert", st], { encoding: "utf8" }).stdout.trim(), fp);
    } finally { fs.rmSync(st, { recursive: true }); }
});

// audit 10 R2#7: the TLS handshake ran in the listening thread's accept() (the listening socket was
// wrapped), with no timeout — one TCP connection that sends nothing stopped every other device.
test("a silent TCP connection does not block /info of another one (https, < 2 s)", async () => {
    const r = await receiver(null, null, "https");
    const net = require("node:net"), https = require("node:https");
    const silent = net.connect(r.port, "127.0.0.1");
    try {
        await new Promise(ok => silent.on("connect", ok));
        const t0 = Date.now();
        const status = await new Promise(ok => {
            // (the receiver's own self-signed certificate, pinned by its fingerprint — as a LocalSend sender does)
            const ca = fs.readFileSync(path.join(r.state, "localsend-cert.pem"));
            const fp = r.events.find(e => e.t === "ready").fingerprint;
            const pinned = (host, cert) => cert.fingerprint256.replace(/:/g, "") === fp ? undefined : new Error("not the receiver's certificate");
            const q = https.get({ host: "127.0.0.1", port: r.port, path: "/api/localsend/v2/info", ca, checkServerIdentity: pinned, timeout: 4000 },
                res => { res.resume(); ok(res.statusCode); });
            q.on("timeout", () => { q.destroy(); ok(0); });
            q.on("error", () => ok(0));
        });
        assert.equal(status, 200);
        assert.ok(Date.now() - t0 < 2000, "answered in " + (Date.now() - t0) + " ms");
    } finally { silent.destroy(); r.stop(); }
});

test("over https a file still arrives (TLS per connection)", async () => {
    const r = await receiver("accept", null, "https");
    const src = fs.mkdtempSync(path.join(os.tmpdir(), "lsx-"));
    try {
        fs.writeFileSync(path.join(src, "a.txt"), "hello");
        const res = await send(r.port, [path.join(src, "a.txt")], "https");
        assert.equal(res.code, 0, JSON.stringify(res.lines));
        assert.equal(fs.readFileSync(path.join(r.dir, "a.txt"), "utf8"), "hello");
    } finally { r.stop(); fs.rmSync(src, { recursive: true, force: true }); }
});

// audit 11 R2#5: the notification body is rich text (NotificationCard: Text.StyledText, lib/notifs.js keeps
// <b> <i> <u> <br> <p> <a href>) — a sender's file name "<br><br><br>….desktop" pushed the real extension out
// of the card. The names are escaped; the summary (the alias) is plain text already.
test("askBody shows <br>, <a href> in a name as text; the card keeps each name's last extension", () => {
    const LS = require("../lib/localsend.js");
    // (escaped by Proc.notifyArgv, the one place every notification body goes through — audit 11 R2#5b)
    const P = require("../lib/proc.js");
    const body = P.notifyArgv("s", LS.askBody({ alias: "Phone", files: [{ name: "photo<br><br><br><br>.png<p>&amp;.desktop", size: 1 }, { name: '<a href="https://x.example">a</a>.sh', size: 1 }], total: 2 })).pop();
    assert.doesNotMatch(body, /<br>|<p>|<a /);
    assert.match(body, /• photo&lt;br&gt;&lt;br&gt;&lt;br&gt;&lt;br&gt;\.png&lt;p&gt;&amp;amp;\.desktop/);
    assert.match(body, /&lt;\/a&gt;\.sh/);
});
