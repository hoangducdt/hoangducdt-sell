"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");

const USER = "nguoi-dung";
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE = /^(\d+)-([a-z0-9][a-z0-9-]*)\.md$/;
const KINDS = ["codex", "agy", "claude", "external"];
const EFFORTS = ["low", "medium", "high", "xhigh"];
const TURNS_MAX = 60, TURNS_USUAL = 6;
const turnsOk = n => Number.isInteger(n) && n >= 1 && n <= TURNS_MAX;
const QUOTA_MAX = { "5h": 90, week: 95 };
const quotaOk = q => q !== null && typeof q === "object" && !Array.isArray(q) && Object.entries(q).every(([kind, n]) => Object.hasOwn(QUOTA_MAX, kind) && Number.isInteger(n) && n >= 1 && n <= 100);
const DECIDE = /^\*\*ĐANG CHỜ QUYẾT/;

const box = dir => path.join(dir, "y-kien");
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function config(dir) {
    const file = path.join(dir, "phong.json"), c = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!c.parties || !Object.keys(c.parties).length) throw new Error(`${file}: thiếu parties`);
    for (const [who, p] of Object.entries(c.parties)) {
        if (!NAME.test(who) || who === USER) throw new Error(`${file}: tên bên không hợp lệ: ${who}`);
        if (!KINDS.includes(p.kind)) throw new Error(`${file}: ${who}.kind phải là ${KINDS.join(" | ")}`);
        p.effort ??= "medium";
        if (!EFFORTS.includes(p.effort)) throw new Error(`${file}: ${who}.effort phải là ${EFFORTS.join(" | ")}`);
        if (p.quotaMax !== undefined && !quotaOk(p.quotaMax)) throw new Error(`${file}: ${who}.quotaMax chỉ nhận ${Object.keys(QUOTA_MAX).join(", ")}, số nguyên từ 1 đến 100`);
    }
    const cfg = { title: path.basename(dir), cwd: process.cwd(), maxTurnsPerHour: TURNS_USUAL, ...c };
    if (!turnsOk(cfg.maxTurnsPerHour)) throw new Error(`${file}: maxTurnsPerHour phải là số nguyên từ 1 đến ${TURNS_MAX}`);
    return cfg;
}

function setLimits(dir, { maxTurnsPerHour, quotaMax }) {
    const refuse = text => { throw Object.assign(new Error(text), { code: 400 }); };
    if (maxTurnsPerHour === undefined && quotaMax === undefined) refuse("Không có gì để lưu");
    if (maxTurnsPerHour !== undefined && !turnsOk(maxTurnsPerHour)) refuse(`Số lượt phải là số nguyên từ 1 đến ${TURNS_MAX}`);
    if (quotaMax !== undefined && (quotaMax === null || typeof quotaMax !== "object" || Array.isArray(quotaMax) || !Object.values(quotaMax).every(quotaOk))) refuse("Ngưỡng hạn mức phải là số nguyên từ 1 đến 100");
    const file = path.join(dir, "phong.json"), draft = path.join(dir, ".phong.json.tmp");
    locked(dir, () => {
        const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
        if (maxTurnsPerHour !== undefined) cfg.maxTurnsPerHour = maxTurnsPerHour;
        for (const [who, limits] of Object.entries(quotaMax ?? {})) {
            const party = Object.hasOwn(cfg.parties, who) ? cfg.parties[who] : null;
            if (!party || party.kind === "external") refuse(`Phòng không tự gọi bên ${who}`);
            party.quotaMax = Object.fromEntries(Object.entries({ ...party.quotaMax, ...limits }).filter(([kind, n]) => n !== QUOTA_MAX[kind]));
            if (!Object.keys(party.quotaMax).length) delete party.quotaMax;
        }
        fs.writeFileSync(draft, JSON.stringify(cfg, null, 2) + "\n");
        fs.renameSync(draft, file);
    });
}

function messages(dir, after = 0) {
    let names = [];
    try { names = fs.readdirSync(box(dir)); } catch { return []; }
    return names.map(file => [file, FILE.exec(file)]).filter(([, m]) => m && Number(m[1]) > after)
        .map(([file, m]) => ({ n: Number(m[1]), who: m[2], file, at: Math.round(fs.statSync(path.join(box(dir), file)).mtimeMs), body: fs.readFileSync(path.join(box(dir), file), "utf8") }))
        .sort((a, b) => a.n - b.n || a.who.localeCompare(b.who));
}

function locked(dir, action) {
    const lock = path.join(dir, ".khoa-dang");
    for (let i = 0; ; i++) {
        try { fs.mkdirSync(lock); break; } catch (e) {
            if (e.code !== "EEXIST") throw e;
            let age = 0;
            try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { continue; }
            if (age > 10000) { fs.rmSync(lock, { recursive: true, force: true }); continue; }
            if (i > 400) throw new Error("phòng đang bị khoá, thử lại sau");
            sleep(25);
        }
    }
    try { return action(); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

function post(dir, who, text) {
    if (!NAME.test(who)) throw new Error(`tên không hợp lệ: ${who}`);
    const body = text.replace(/\r\n/g, "\n").trim();
    if (!body) throw new Error("tin trống");
    fs.mkdirSync(box(dir), { recursive: true });
    return locked(dir, () => {
        const last = Math.max(0, ...fs.readdirSync(box(dir)).map(f => Number(FILE.exec(f)?.[1] ?? 0)));
        const file = `${String(last + 1).padStart(2, "0")}-${who}.md`, draft = path.join(box(dir), `.${file}.tmp`);
        fs.writeFileSync(draft, body + "\n");
        fs.renameSync(draft, path.join(box(dir), file));
        return file;
    });
}

const spoken = body => body.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ").replace(/^>.*$/gm, " ");
const mentions = (body, names) => names.filter(n => new RegExp(`(?<![\\w@.-])@${n}(?![\\w-])`, "i").test(spoken(body)));
const asksDecision = body => body.split("\n").filter(l => l.trim()).slice(0, 3).some(l => DECIDE.test(l.trim()));

function wakes(message, who, names) {
    if (message.who === who) return false;
    const called = mentions(message.body, names);
    if (called.includes(who)) return true;
    return message.who === USER ? !called.length : asksDecision(message.body);
}

function openItems(list, names) {
    return list.filter(m => asksDecision(m.body)).map(m => ({
        n: m.n, who: m.who,
        waiting: names.filter(w => w !== m.who && !list.some(r => r.n > m.n && r.who === w)),
    })).filter(i => i.waiting.length);
}

const MEDIA = {
    wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm",
};
const MEDIA_DIRS = ["media", "am-thanh"];
const MEDIA_NAME = new RegExp(`^[a-z0-9][\\w-]*\\.(${Object.keys(MEDIA).join("|")})$`, "i");

function keep(dir, data, type, box = "media") {
    const at = path.join(dir, box), name = `${crypto.createHash("sha256").update(data).digest("hex").slice(0, 16)}.${type}`, draft = path.join(at, `.${name}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`);
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(draft, data, { flag: "wx" });
    fs.renameSync(draft, path.join(at, name));
    return name;
}

const WAITING = "anh-cho", WAIT_MS = 864e5;

function hold(dir, data, type) {
    const at = path.join(dir, WAITING);
    fs.mkdirSync(at, { recursive: true });
    for (const name of fs.readdirSync(at)) {
        const file = path.join(at, name);
        if (Date.now() - fs.statSync(file).mtimeMs > WAIT_MS) fs.rmSync(file);
    }
    return keep(dir, data, type, WAITING);
}

function release(dir, names) {
    const at = name => path.join(dir, "media", name), waiting = name => path.join(dir, WAITING, name);
    if (!names.every(n => MEDIA_NAME.test(n) && (fs.existsSync(at(n)) || fs.existsSync(waiting(n))))) return false;
    fs.mkdirSync(path.join(dir, "media"), { recursive: true });
    for (const n of new Set(names)) if (fs.existsSync(waiting(n))) fs.renameSync(waiting(n), at(n));
    return true;
}

function imageType(data) {
    const head = data.subarray(0, 12).toString("latin1");
    if (head.startsWith("\x89PNG\r\n\x1a\n")) return "png";
    if (head.startsWith("\xff\xd8\xff")) return "jpg";
    if (/^GIF8[79]a/.test(head)) return "gif";
    return head.startsWith("RIFF") && head.slice(8) === "WEBP" ? "webp" : "";
}

function attach(dir, spec) {
    const cut = spec.indexOf("="), label = spec.slice(0, cut).replace(/[[\]\s]+/g, " ").trim(), file = spec.slice(cut + 1), type = path.extname(file).slice(1).toLowerCase();
    if (cut < 1 || !label || !MEDIA[type]) throw new Error(`--media cần dạng "Tên bản=tệp.${Object.keys(MEDIA).join("|")}": ${spec}`);
    return `![${label}](media/${keep(dir, fs.readFileSync(file), type)})`;
}

function openMedia(dir, name) {
    for (const box of MEDIA_DIRS) {
        try { return fs.openSync(path.join(dir, box, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); } catch { }
    }
    return null;
}

function media(dir, name) {
    const fd = MEDIA_NAME.test(name) ? openMedia(dir, name) : null;
    if (fd === null) return null;
    try { return fs.fstatSync(fd).isFile() ? { type: MEDIA[path.extname(name).slice(1).toLowerCase()], data: fs.readFileSync(fd) } : null; } finally { fs.closeSync(fd); }
}

const doing = (dir, who) => path.join(dir, "phien", `${who}.viec.json`);

function activity(dir, who) {
    try { return JSON.parse(fs.readFileSync(doing(dir, who), "utf8")); } catch { return null; }
}

function setActivity(dir, who, text) {
    fs.mkdirSync(path.join(dir, "phien"), { recursive: true });
    fs.writeFileSync(`${doing(dir, who)}.tmp`, JSON.stringify({ text: text.replace(/\s+/g, " ").trim().slice(0, 160), at: Date.now() }));
    fs.renameSync(`${doing(dir, who)}.tmp`, doing(dir, who));
}

module.exports = { USER, NAME, config, messages, post, mentions, asksDecision, wakes, openItems, box, activity, setActivity, attach, media, hold, release, imageType, setLimits, QUOTA_MAX, TURNS_MAX, TURNS_USUAL };
