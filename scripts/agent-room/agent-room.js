#!/usr/bin/env node
"use strict";
const fs = require("node:fs"), path = require("node:path");
const { NAME, config, messages, post, wakes, openItems, setActivity, attach } = require("./room.js");
const { createServer, rooms, key } = require("./server.js");

const USAGE = `agent-room.js — phòng thảo luận nhiều bên (docs/4.41-agent-room.md)
  new <phòng> --topic <tệp.md> [--parties codex,agy,claude,<tên>:external] [--cwd <thư mục>]
  say <phòng> <bên> < tin.md          đăng một tin
      [--media "Bản gốc=a.wav"]…       kèm âm thanh, ảnh, video cho tab Media; lặp lại cờ để đặt nhiều bản cạnh nhau
  wait <phòng> <bên> [--timeout giây] chờ tới khi có tin cần bên đó, in tin ra rồi thoát (3: hết giờ)
  status <phòng>                      việc còn chờ ai
  doing <phòng> <bên> [việc]          bên external báo đang làm gì cho cột Các bên; bỏ trống là đã xong
  serve [--port 8740] [--host địa-chỉ] [--no-wake]
Thư mục gốc của các phòng: --root <thư mục> hoặc biến AGENT_ROOMS (ngoài repo).`;

function options(argv) {
    const rest = [], o = {};
    for (let i = 0; i < argv.length; i++) {
        if (!argv[i].startsWith("--")) rest.push(argv[i]);
        else if (argv[i] === "--no-wake") o.wake = false;
        else if (argv[i + 1] === undefined) throw new Error(`${argv[i]} thiếu giá trị`);
        else if (["--media", "--listen"].includes(argv[i])) (o.media ??= []).push(argv[++i]);
        else o[argv[i].slice(2)] = argv[++i];
    }
    return { rest, o };
}

function create(root, id, o) {
    const dir = path.join(root, id);
    if (fs.existsSync(dir)) throw new Error(`đã có phòng ${id}`);
    if (!o.topic) throw new Error("thiếu --topic");
    const parties = Object.fromEntries((o.parties ?? "codex,agy").split(",").map(p => p.split(":")).map(([who, kind = who]) => [who, { kind, effort: "medium" }]));
    const topic = fs.readFileSync(o.topic, "utf8");
    fs.mkdirSync(path.join(dir, "y-kien"), { recursive: true });
    try {
        fs.writeFileSync(path.join(dir, "phong.json"), JSON.stringify({ title: /^#\s+(.+)$/m.exec(topic)?.[1] ?? id, cwd: path.resolve(o.cwd ?? "."), maxTurnsPerHour: 6, parties }, null, 2) + "\n");
        fs.writeFileSync(path.join(dir, "CHU_DE.md"), topic);
        config(dir);
    } catch (e) { fs.rmSync(dir, { recursive: true }); throw e; }
    return dir;
}

async function wait(dir, who, seconds) {
    const names = Object.keys(config(dir).parties), end = Date.now() + seconds * 1000;
    if (!names.includes(who)) throw new Error(`phòng không có bên ${who}`);
    for (;;) {
        const list = messages(dir), last = Math.max(0, ...list.filter(m => m.who === who).map(m => m.n));
        const need = list.filter(m => m.n > last && wakes(m, who, names));
        if (need.length) { need.forEach(m => console.log(`== ${m.file}\n${m.body}`)); return 0; }
        if (Date.now() >= end) return 3;
        await new Promise(ok => setTimeout(ok, 1000));
    }
}

function serve(root, o) {
    const host = o.host ?? "127.0.0.1", port = Number(o.port ?? 8740), local = ["127.0.0.1", "::1", "localhost"].includes(host);
    const token = key(root), lock = path.join(root, ".may-chu.pid");
    try { process.kill(Number(fs.readFileSync(lock, "utf8")), 0); throw new Error(`đang có máy chủ phòng chạy (${lock})`); } catch (e) { if (!["ENOENT", "ESRCH"].includes(e.code)) throw e; }
    fs.writeFileSync(lock, String(process.pid));
    const app = createServer({ root, wake: o.wake !== false, token, local });
    const end = async code => { fs.rmSync(lock, { force: true }); await app.close(); process.exit(code); };
    app.server.on("error", e => { console.error(e.message); end(1); });
    app.server.listen(port, host, () => console.log(`http://${host}:${app.server.address().port}/${local ? `#ma=${token}` : `  (mã vào phòng ở ${path.join(root, ".ma-vao-phong")})`}`));
    for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => end(0));
}

async function main(argv) {
    const { rest: [verb, id, who, ...more], o } = options(argv), root = o.root ?? process.env.AGENT_ROOMS;
    if (!["new", "say", "wait", "status", "doing", "serve"].includes(verb)) { console.log(USAGE); return verb ? 2 : 0; }
    if (!root) throw new Error("chưa đặt AGENT_ROOMS hoặc --root");
    if (verb === "serve") { fs.mkdirSync(root, { recursive: true }); serve(path.resolve(root), o); return null; }
    if (!NAME.test(id ?? "")) throw new Error("thiếu tên phòng (chữ thường, số, gạch nối)");
    if (verb === "new") { console.log(create(path.resolve(root), id, o)); return 0; }
    if (!rooms(root).includes(id)) throw new Error(`không có phòng ${id}`);
    const dir = path.join(path.resolve(root), id);
    if (verb === "wait") return wait(dir, who, Number(o.timeout ?? 1800));
    if (verb === "status") {
        const items = openItems(messages(dir), Object.keys(config(dir).parties));
        console.log(items.map(i => `tin ${i.n} (${i.who}) còn chờ: ${i.waiting.join(", ")}`).join("\n") || "không còn việc chờ quyết");
        return 0;
    }
    if (!config(dir).parties[who]) throw new Error(`phòng không có bên ${who}; lời người dùng gửi từ trang`);
    if (verb === "doing") {
        if (config(dir).parties[who].kind !== "external") throw new Error(`${who} do máy chủ theo dõi, không cần báo`);
        setActivity(dir, who, more.join(" "));
        return 0;
    }
    console.log(path.join(dir, "y-kien", post(dir, who, [fs.readFileSync(0, "utf8").trimEnd(), ...(o.media ?? []).map(f => attach(dir, f))].join("\n\n"))));
    return 0;
}

if (require.main === module) main(process.argv.slice(2)).then(c => { if (c !== null) process.exitCode = c; }, e => { console.error(e.message); process.exitCode = 1; });
module.exports = { options, create };
