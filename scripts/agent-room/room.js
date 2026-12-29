"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");

const USER = "nguoi-dung";
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE = /^(\d+)-([a-z0-9][a-z0-9-]*)\.md$/;
const KINDS = ["codex", "agy", "claude", "external"];
const EFFORTS = ["low", "medium", "high", "xhigh"];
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
    }
    return { title: path.basename(dir), cwd: process.cwd(), maxTurnsPerHour: 6, ...c };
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

function attach(dir, spec) {
    const cut = spec.indexOf("="), label = spec.slice(0, cut).replace(/[[\]\s]+/g, " ").trim(), file = spec.slice(cut + 1), type = path.extname(file).slice(1).toLowerCase();
    if (cut < 1 || !label || !MEDIA[type]) throw new Error(`--media cần dạng "Tên bản=tệp.${Object.keys(MEDIA).join("|")}": ${spec}`);
    const data = fs.readFileSync(file), name = `${crypto.createHash("sha256").update(data).digest("hex").slice(0, 16)}.${type}`;
    fs.mkdirSync(path.join(dir, "media"), { recursive: true });
    fs.writeFileSync(path.join(dir, "media", name), data);
    return `![${label}](media/${name})`;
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

module.exports = { USER, NAME, config, messages, post, mentions, asksDecision, wakes, openItems, box, activity, setActivity, attach, media };
