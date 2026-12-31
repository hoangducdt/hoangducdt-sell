"use strict";
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const { USER, NAME, config, messages, post, openItems, box, media, hold, release, imageType, setLimits, QUOTA_MAX, TURNS_MAX, TURNS_USUAL } = require("./room.js");
const { Waker, limitsOf } = require("./agents.js");
const { stats, usageCache } = require("./stats.js");

const MAX_BODY = 64000, MAX_IMAGE = 20 * 1024 * 1024, MAX_IMAGES = 10, UPLOAD = /^\/api\/room\/[^/]+\/media$/, LOCAL = ["127.0.0.1", "localhost", "[::1]"];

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

function createServer({ root, wake = true, pollMs = 5000, token = "", local = !token, waker = {}, readUsage, maxImage = MAX_IMAGE }) {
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
        try { cfg = config(r.dir); } catch { return false; }
        if (JSON.stringify(cfg) === JSON.stringify(r.cfg)) return true;
        r.cfg = cfg; r.names = Object.keys(cfg.parties);
        r.waker.use(cfg);
        push(r, "room", {});
        if (wake) r.waker.check();
        return true;
    }

    function push(r, event, data) { const text = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; r.clients.forEach(c => c.write(text)); }

    function scan(r) {
        const all = messages(r.dir), fresh = all.filter(m => !r.sent.has(m.file));
        if (!fresh.length) return;
        fresh.forEach(m => { r.sent.add(m.file); push(r, "message", m); });
        push(r, "pending", openItems(all, r.names));
        if (wake) r.waker.check();
    }

    const quotas = r => Object.fromEntries(r.waker.own.map(who => [who, limitsOf(r.cfg.parties[who])]));
    const snapshot = r => ({ id: r.id, title: r.cfg.title, topic: topic(r.dir), user: USER, parties: r.names, messages: messages(r.dir), open: openItems(messages(r.dir), r.names), status: r.waker.status, wake, maxTurns: r.cfg.maxTurnsPerHour, defaultTurns: TURNS_USUAL, topTurns: TURNS_MAX, quotas: quotas(r), usualQuota: QUOTA_MAX });

    const json = (res, code, value) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(value)); };

    async function body(req) {
        let raw = "";
        for await (const c of req.setEncoding("utf8")) { raw += c; if (Buffer.byteLength(raw) > MAX_BODY) throw Object.assign(new Error("Tin quá dài"), { code: 413 }); }
        try { return JSON.parse(raw); } catch { throw Object.assign(new Error("Yêu cầu hỏng"), { code: 400 }); }
    }

    async function image(req) {
        const big = Object.assign(new Error(`Ảnh lớn hơn ${Math.floor(maxImage / 1048576)} MB`), { code: 413 }), got = [];
        if (Number(req.headers["content-length"]) > maxImage) throw big;
        let size = 0;
        for await (const c of req.iterator({ destroyOnReturn: false })) { size += c.length; if (size > maxImage) throw big; got.push(c); }
        return Buffer.concat(got);
    }

    function trusted(req) {
        const host = req.headers.host ?? "";
        if (local && !LOCAL.includes(host.replace(/:\d+$/, ""))) return false;
        const wanted = UPLOAD.test(new URL(req.url, "http://localhost").pathname) ? /^image\/(png|jpeg|webp|gif)$/ : /^application\/json\b/;
        return req.method === "GET" || (req.headers.origin === `http://${host}` || req.headers.origin === `https://${host}`) && wanted.test(req.headers["content-type"] ?? "");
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
            const { text = "", images = [] } = await body(req);
            if (typeof text !== "string" || !Array.isArray(images)) return json(res, 400, { error: "Yêu cầu hỏng" });
            if (!text.trim() && !images.length) return json(res, 400, { error: "Tin trống" });
            if (images.length > MAX_IMAGES) return json(res, 400, { error: `Mỗi tin tối đa ${MAX_IMAGES} ảnh` });
            if (images.length && !release(r.dir, images)) return json(res, 409, { error: "Ảnh không còn trên máy chủ, gửi lại" });
            const file = post(r.dir, USER, [text.trim(), images.map((f, n) => `![Ảnh ${n + 1}](media/${f})`).join("\n")].filter(Boolean).join("\n\n"));
            scan(r);
            return json(res, 200, { file });
        }
        if (req.method === "POST" && parts.length === 4 && parts[3] === "settings") {
            const wanted = await body(req);
            setLimits(r.dir, wanted ?? {});
            if (!reload(r)) return json(res, 409, { error: "phong.json đang có lỗi ở chỗ khác, phòng vẫn dùng số cũ" });
            return json(res, 200, { maxTurnsPerHour: r.cfg.maxTurnsPerHour, quotas: quotas(r) });
        }
        if (req.method === "POST" && parts.length === 4 && parts[3] === "media") {
            let data;
            try { data = await image(req); } catch (e) { if (e.code === 413) res.setHeader("Connection", "close"); throw e; }
            const type = imageType(data);
            return type ? json(res, 200, { file: hold(r.dir, data, type) }) : json(res, 415, { error: "Chỉ nhận ảnh PNG, JPEG, WebP, GIF" });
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
        const beat = setInterval(() => res.write("event: beat\ndata: 1\n\n"), 2000);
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
