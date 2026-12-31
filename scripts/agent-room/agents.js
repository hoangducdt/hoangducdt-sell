"use strict";
const fs = require("node:fs"), path = require("node:path"), { spawn, execFile } = require("node:child_process");
const { messages, wakes, post, QUOTA_MAX } = require("./room.js");

const SKIP = "KHÔNG CÓ MỤC CHỜ";
const QUOTA = path.join(__dirname, "..", "ai-quota.js");
const TIMEOUT_MS = 45 * 60000, HOUR_MS = 3600000;

const LOST = /(session|conversation|thread|rollout)\b.*\b(not found|does not exist|missing)|no (saved )?(session|conversation|rollout)/i;

const parse = line => { try { return JSON.parse(line); } catch { return null; } };

const CLI = {
    codex: {
        args: (p, id, prompt, dir, cwd) => [["exec", ...(id ? ["resume"] : ["-C", cwd]), "--skip-git-repo-check", "--json",
            "-c", "sandbox_mode=read-only", "-c", `model_reasoning_effort=${p.effort}`, ...(p.model ? ["-m", p.model] : []), ...(p.args ?? []), ...(id ? [id] : []), "-"], prompt],
        read(e, turn) {
            if (e.type === "thread.started") turn.session = e.thread_id;
            if (e.type === "item.started") turn.doing(e.item?.command ?? e.item?.type);
            if (e.type === "item.completed" && e.item?.type === "agent_message") turn.text = e.item.text;
            if (e.type === "turn.completed") turn.done = true;
            if (e.type === "turn.failed" || e.type === "error") turn.error = e.error?.message ?? e.message;
        },
    },
    agy: {
        args: (p, id, prompt, dir, cwd) => [[...(id ? ["--conversation", id] : []), ...(p.model ? ["--model", p.model] : ["--effort", p.effort]), "--mode", "plan",
            "--add-dir", dir, "--add-dir", cwd, "--output-format", "stream-json", ...(p.args ?? []), `-p=${prompt}`], ""],
        read(e, turn) {
            if (e.conversation_id) turn.session = e.conversation_id;
            if (e.event === "step_update" && !["user_input", "agent_response"].includes(e.step_update?.step_type)) turn.doing("");
            if (e.event !== "result") return;
            turn.session = e.result.conversation_id;
            if (e.result.status === "SUCCESS") { turn.text = e.result.response; turn.done = true; } else turn.error = e.result.error || e.result.status;
        },
    },
    claude: {
        args: (p, id, prompt, dir) => [["-p", ...(id ? ["--resume", id] : []), "--permission-mode", "plan", "--effort", p.effort, ...(p.model ? ["--model", p.model] : []),
            "--add-dir", dir, "--output-format", "stream-json", "--verbose", ...(p.args ?? [])], prompt],
        read(e, turn) {
            if (e.session_id) turn.session = e.session_id;
            if (e.type === "assistant") for (const c of e.message?.content ?? []) if (c.type === "tool_use") turn.doing(c.name);
            if (e.type !== "result") return;
            if (e.subtype === "success" && !e.is_error) { turn.text = e.result; turn.done = true; } else turn.error = e.result || e.subtype;
        },
    },
};

const template = name => fs.readFileSync(path.join(__dirname, name), "utf8").replace(/\r\n/g, "\n");
const clock = t => new Date(t).toLocaleTimeString("vi", { hour: "2-digit", minute: "2-digit" });
const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k]);

function prompt(dir, who, first, need, rest, names) {
    const files = list => list.map(m => `- ${path.join(dir, "y-kien", m.file)}`).join("\n") || "- (không có)";
    const own = path.join(dir, "DE-CHUNG.md");
    const brief = first ? `${fill(template("brief.md"), { who, dir })}\n${fs.existsSync(own) ? `\n${fs.readFileSync(own, "utf8")}\n` : ""}\n` : "";
    return brief + fill(template("turn.md"), { need: files(need), rest: files(rest), names: names.join(", "), skip: SKIP });
}

function run(cli, party, session, text, dir, cwd, onDoing) {
    const [args, input] = cli.args(party, session, text, dir, cwd);
    const turn = { session, text: "", done: false, error: "", doing: onDoing };
    let child;
    const finished = new Promise(resolve => {
        child = spawn(party.command ?? party.kind, args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
        let rest = "", noise = "";
        const line = l => { const e = parse(l); if (e) cli.read(e, turn); };
        const timer = setTimeout(() => { turn.error = "quá 45 phút"; stop(child); }, party.timeoutMs ?? TIMEOUT_MS);
        child.stdout.setEncoding("utf8").on("data", d => { const p = (rest + d).split("\n"); rest = p.pop(); p.forEach(line); });
        child.stderr.setEncoding("utf8").on("data", d => { noise = (noise + d).slice(-600); });
        child.stdin.on("error", () => { turn.error ||= "không gửi được đề"; });
        child.on("error", e => { clearTimeout(timer); resolve({ ...turn, done: false, error: e.message }); });
        child.on("close", code => {
            clearTimeout(timer); line(rest);
            const ok = turn.done && !turn.error && turn.text.trim();
            resolve({ ...turn, done: Boolean(ok), error: ok ? "" : turn.error || noise.trim().split("\n").at(-1) || `thoát ${code}, không có câu trả lời` });
        });
        child.stdin.end(input);
    });
    return { child, finished };
}

const KILL_AFTER_MS = 5000;
function stop(child) {
    const send = signal => { try { process.kill(-child.pid, signal); } catch { child.kill(signal); } };
    send("SIGTERM");
    if (child.exitCode === null && child.signalCode === null) child.once("exit", clearTimeout.bind(null, setTimeout(send, KILL_AFTER_MS, "SIGKILL")));
}

const usageGroup = party => party.kind === "agy" ? /^(claude|gpt)/i.test(party.model ?? "") ? /claude|gpt/i : /gemini/i : /(?:)/;

const limitsOf = party => ({ ...QUOTA_MAX, ...party.quotaMax });

function blockedBy(usage, party) {
    const group = usageGroup(party), limits = limitsOf(party), limit = w => limits[w.kind] ?? limits["5h"];
    const over = (party.quotaMax ? (usage?.windows ?? []).filter(w => w.used >= limit(w)) : usage?.blocked ?? []).filter(w => group.test(w.group ?? ""));
    if (!over.length) return null;
    const last = over.reduce((a, b) => (b.resetsAt || 1) > (a.resetsAt || 1) ? b : a);
    return { until: last.resetsAt || 1, text: `đã dùng ${Math.round(last.used)} % hạn mức ${last.kind === "week" ? "tuần" : "5 giờ"}, ngưỡng dừng gọi là ${limit(last)} %` };
}

const quota = party => new Promise(ok => execFile(process.execPath, [QUOTA, party.kind, "--json"], { encoding: "utf8", timeout: 90000 }, (_, out) => ok(blockedBy(parse(out ?? ""), party))));

class Waker {
    constructor(dir, cfg, onStatus, options = {}) {
        Object.assign(this, { dir, onStatus, state: {}, status: {}, quota: options.quota ?? quota, retryMs: options.retryMs ?? 600000, settleMs: options.settleMs ?? 3000, running: new Map(), asking: new Set(), timers: new Map(), closed: false });
        fs.mkdirSync(path.join(dir, "phien"), { recursive: true });
        this.use(cfg);
    }

    use(cfg) {
        const old = this.cfg?.parties ?? {}, kept = w => old[w]?.kind === cfg.parties[w]?.kind;
        for (const who of Object.keys(old)) {
            clearTimeout(this.timers.get(who)); this.timers.delete(who);
            if (!kept(who)) { if (this.running.has(who)) stop(this.running.get(who)); this.running.delete(who); delete this.status[who]; delete this.state[who]; }
        }
        this.cfg = cfg;
        this.names = Object.keys(cfg.parties);
        this.own = this.names.filter(w => cfg.parties[w].kind !== "external");
        for (const w of this.names) this.status[w] ??= { state: this.own.includes(w) ? "idle" : "external" };
        for (const w of this.own) if (!this.state[w]) { this.state[w] = this.load(w); if (old[w]) this.state[w].session = ""; }
    }

    file(who) { return path.join(this.dir, "phien", `${who}.json`); }

    load(who) {
        try { return { seen: 0, session: "", calls: [], ...JSON.parse(fs.readFileSync(this.file(who), "utf8")) }; } catch (e) {
            if (e.code !== "ENOENT") throw e;
            return { seen: Math.max(0, ...messages(this.dir).filter(m => m.who === who).map(m => m.n)), session: "", calls: [] };
        }
    }

    save(who) {
        fs.writeFileSync(`${this.file(who)}.tmp`, JSON.stringify(this.state[who], null, 2));
        fs.renameSync(`${this.file(who)}.tmp`, this.file(who));
    }

    set(who, state, text = "") {
        this.status[who] = { state, text: String(text).replace(/\s+/g, " ").slice(0, 160), at: Date.now() };
        this.onStatus(who, this.status[who]);
    }

    check() { if (!this.closed) for (const who of this.own) this.arm(who, this.settleMs); }

    arm(who, ms) {
        if (this.closed || this.running.has(who) || this.asking.has(who) || this.timers.has(who)) return;
        this.timers.set(who, setTimeout(() => { this.timers.delete(who); this.turn(who).catch(e => { this.running.delete(who); this.set(who, "error", e.message); this.arm(who, this.retryMs); }); }, ms));
    }

    async turn(who) {
        const s = this.state[who], party = this.cfg.parties[who];
        const fresh = messages(this.dir, s.seen), need = fresh.filter(m => wakes(m, who, this.names));
        if (!need.length || this.running.has(who) || this.asking.has(who)) return;
        const now = Date.now();
        s.calls = s.calls.filter(t => now - t < HOUR_MS);
        if (s.calls.length >= this.cfg.maxTurnsPerHour) {
            const free = s.calls[s.calls.length - this.cfg.maxTurnsPerHour] + HOUR_MS;
            this.set(who, "limit", `phòng đã gọi ${this.cfg.maxTurnsPerHour} lần trong một giờ, gọi lại lúc ${clock(free)}`);
            return this.arm(who, free - now + 1000);
        }
        this.asking.add(who);
        let full;
        try { full = await this.quota(party); } finally { this.asking.delete(who); }
        if (this.closed) return;
        if (this.state[who] !== s) return this.own.includes(who) ? this.arm(who, this.settleMs) : undefined;
        if (this.cfg.parties[who] !== party) return this.arm(who, this.settleMs);
        if (full) {
            const ms = full.until > now ? Math.min(this.retryMs, full.until - now + 30000) : this.retryMs;
            this.set(who, "limit", `${full.text}, kiểm lại lúc ${clock(now + ms)}`);
            return this.arm(who, ms);
        }
        s.calls.push(now); this.save(who); this.set(who, "working", `đọc tin ${need.map(m => m.n).join(", ")}`);
        const rest = fresh.filter(m => m.who !== who && !need.includes(m));
        const job = run(CLI[party.kind], party, s.session, prompt(this.dir, who, !s.session, need, rest, this.names), this.dir, this.cfg.cwd, what => this.set(who, "working", what));
        this.running.set(who, job.child);
        const r = await job.finished;
        if (this.closed || this.running.get(who) !== job.child) return;
        this.running.delete(who);
        if (r.session) s.session = r.session;
        if (!r.done && LOST.test(r.error)) s.session = "";
        if (!r.done) { this.save(who); this.set(who, "error", r.error); return this.arm(who, this.retryMs); }
        if (!r.text.trim().toLocaleUpperCase("vi").startsWith(SKIP)) post(this.dir, who, r.text);
        s.seen = fresh.at(-1).n;
        this.save(who);
        this.set(who, "idle");
        this.arm(who, this.settleMs);
    }

    close() {
        this.closed = true;
        this.timers.forEach(clearTimeout);
        this.running.forEach(stop);
    }
}

module.exports = { Waker, CLI, prompt, blockedBy, limitsOf, usageGroup, SKIP };
