"use strict";
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const { USER, NAME, config, messages, post, openItems, box, media } = require("./room.js");
const { Waker } = require("./agents.js");
const { stats, usageCache } = require("./stats.js");

const MAX_BODY = 64000, LOCAL = ["127.0.0.1", "localhost", "[::1]"];

function topic(dir) {
    try { return fs.readFileSync(path.join(dir, "CHU_DE.md"), "utf8"); } catch (e) { if (e.code === "ENOENT") return ""; throw e; }
}

function rooms(root) {
    return fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && NAME.test(d.name) && fs.existsSync(path.join(root, d.name, "phong.json"))).map(d => d.name)
        .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
}

const same = (a, b) => { const [x, y] = [a, b].map(v => crypto.createHash("sha256").update(v).digest()); return crypto.timingSafeEqual(x, y); };

function key(root) {
    const file = path.join(root, ".ma-vao-phong");
    try { fs.writeFileSync(file, crypto.randomBytes(18).toString("base64url") + "\n", { mode: 0o600, flag: "wx" }); } catch (e) { if (e.code !== "EEXIST") throw e; }
    return fs.readFileSync(file, "utf8").trim();
}

function createServer({ root, wake = true, pollMs = 5000, token = "", waker = {}, readUsage }) {
    const open = new Map(), sockets = new Set(), usage = usageCache(readUsage);
    let failures = [];

    function room(id) {
        let r = open.get(id);
        if (r) return r;
        const dir = path.join(root, id), cfg = config(dir);
        r = { id, dir, cfg, names: Object.keys(cfg.parties), clients: new Set(), last: Math.max(0, ...messages(dir).map(m => m.n)), sent: new Set(messages(dir).map(m => m.file)) };
        r.waker = new Waker(dir, cfg, (who, status) => push(r, "status", { who, ...status }), waker);
        fs.mkdirSync(box(dir), { recursive: true });
        r.watch = fs.watch(box(dir), () => scan(r));
        r.poll = setInterval(() => { reload(r); scan(r); }, pollMs);
        open.set(id, r);
        if (wake) r.waker.check();
        return r;
    }

    function reload(r) {
        let cfg;
        try { cfg = config(r.dir); } catch { return; }
        if (JSON.stringify(cfg) === JSON.stringify(r.cfg)) return;
        r.cfg = cfg; r.names = Object.keys(cfg.parties);
        r.waker.use(cfg);
        push(r, "room", {});
        if (wake) r.waker.check();
    }

    function push(r, event, data) { const text = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; r.clients.forEach(c => c.write(text)); }

    function scan(r) {
        const all = messages(r.dir), fresh = all.filter(m => !r.sent.has(m.file));
        if (!fresh.length) return;
        fresh.forEach(m => { r.sent.add(m.file); push(r, "message", m); });
        push(r, "pending", openItems(all, r.names));
        if (wake) r.waker.check();
    }

    const snapshot = r => ({ id: r.id, title: r.cfg.title, topic: topic(r.dir), user: USER, parties: r.names, messages: messages(r.dir), open: openItems(messages(r.dir), r.names), status: r.waker.status, wake });

    const json = (res, code, value) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(value)); };

    async function body(req) {
        let raw = "";
        for await (const c of req.setEncoding("utf8")) { raw += c; if (Buffer.byteLength(raw) > MAX_BODY) throw Object.assign(new Error("Tin quá dài"), { code: 413 }); }
        try { return JSON.parse(raw); } catch { throw Object.assign(new Error("Yêu cầu hỏng"), { code: 400 }); }
    }

    function trusted(req) {
        const host = req.headers.host ?? "";
        if (!token && !LOCAL.includes(host.replace(/:\d+$/, ""))) return false;
        return req.method === "GET" || (req.headers.origin === `http://${host}` || req.headers.origin === `https://${host}`) && /^application\/json\b/.test(req.headers["content-type"] ?? "");
    }

    const signedIn = req => !token || same((req.headers.cookie ?? "").match(/(?:^|;\s*)phong=([\w-]+)/)?.[1] ?? "", token);

    async function handle(req, res) {
        if (!trusted(req)) return json(res, 403, { error: "Yêu cầu không đến từ trang này" });
        const parts = new URL(req.url, "http://localhost").pathname.split("/").filter(Boolean).map(decodeURIComponent);
        if (!parts.length && req.method === "GET") {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; media-src blob:; img-src blob:; base-uri 'none'; form-action 'none'" });
            return res.end(fs.readFileSync(path.join(__dirname, "index.html")));
        }
        if (parts[0] !== "api") return json(res, 404, { error: "Không có trang này" });
        if (parts[1] === "login" && req.method === "POST") {
            failures = failures.filter(t => Date.now() - t < 60000);
            if (failures.length >= 10) return json(res, 429, { error: "Sai mã nhiều lần, đợi một phút" });
            if (!token || !same(String((await body(req)).code ?? "").trim(), token)) { failures.push(Date.now()); return json(res, 401, { error: "Sai mã vào phòng" }); }
            res.setHeader("Set-Cookie", `phong=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`);
            return json(res, 200, {});
        }
        if (!signedIn(req)) return json(res, 401, { error: "Cần mã vào phòng" });
        if (parts[1] === "rooms" && req.method === "GET") return json(res, 200, rooms(root));
        if (parts[1] !== "room" || !rooms(root).includes(parts[2])) return json(res, 404, { error: "Không có phòng này" });
        const r = room(parts[2]);
        if (req.method === "POST" && parts.length === 3) {
            const { text } = await body(req);
            if (typeof text !== "string" || !text.trim()) return json(res, 400, { error: "Tin trống" });
            const file = post(r.dir, USER, text);
            scan(r);
            return json(res, 200, { file });
        }
        if (req.method === "GET" && parts.length === 4 && parts[3] === "stats") return json(res, 200, await stats({ ...r, viewers: r.clients.size }, usage));
        if (req.method === "GET" && parts.length === 5 && parts[3] === "media") {
            const file = media(r.dir, parts[4]);
            if (!file) return json(res, 404, { error: "Không có tệp này" });
            res.writeHead(200, { "Content-Type": file.type, "Content-Length": file.data.length, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
            return res.end(file.data);
        }
        if (req.method !== "GET" || parts.length !== 4 || parts[3] !== "events") return json(res, 404, { error: "Không có" });
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
        res.write(`retry: 1500\nevent: init\ndata: ${JSON.stringify(snapshot(r))}\n\n`);
        r.clients.add(res);
        const beat = setInterval(() => res.write(":\n\n"), 20000);
        res.on("close", () => { clearInterval(beat); r.clients.delete(res); });
    }

    const server = http.createServer((req, res) => handle(req, res).catch(e => { if (res.headersSent) res.end(); else json(res, e.code >= 400 ? e.code : 500, { error: e.message }); }));
    server.on("connection", s => { sockets.add(s); s.on("close", () => sockets.delete(s)); });
    const adopt = () => rooms(root).forEach(id => { try { room(id); } catch (e) { console.error(e.message); } });
    if (wake) adopt();
    const fresh = wake && setInterval(adopt, pollMs);
    return {
        server,
        close() { clearInterval(fresh); open.forEach(r => { r.watch.close(); clearInterval(r.poll); r.waker.close(); }); sockets.forEach(s => s.destroy()); return new Promise(ok => server.close(ok)); },
    };
}

module.exports = { createServer, rooms, key };
