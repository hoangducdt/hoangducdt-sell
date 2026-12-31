const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const { spawnSync, spawn } = require("node:child_process");
const R = require("../scripts/agent-room/room.js"), { Waker, CLI, prompt, blockedBy, SKIP } = require("../scripts/agent-room/agents.js");
const { createServer, key } = require("../scripts/agent-room/server.js"), { quotaOf, usageCache } = require("../scripts/agent-room/stats.js"), { create } = require("../scripts/agent-room/agent-room.js");

const TOOL = path.join(__dirname, "..", "scripts", "agent-room", "agent-room.js");
const root = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "agent-room-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
function room(t, parties = "codex,agy,lam:external") {
    const base = root(t), topic = path.join(base, "topic.md");
    fs.writeFileSync(topic, "# Phòng thử\n");
    return { base, dir: create(base, "thu", { topic, parties, cwd: base }) };
}
const until = async (what, check) => { for (let i = 0; i < 400; i++) { const v = check(); if (v) return v; await new Promise(ok => setTimeout(ok, 25)); } assert.fail(`không thấy: ${what}`); };

test("tin đánh số tăng dần, nhiều tiến trình đăng cùng lúc không trùng số", async t => {
    const { base, dir } = room(t);
    const jobs = Array.from({ length: 12 }, () => new Promise(ok => { const p = spawn(process.execPath, [TOOL, "say", "thu", "lam", "--root", base], { stdio: ["pipe", "ignore", "ignore"] }); p.on("close", ok); p.stdin.end("chào"); }));
    assert.deepEqual(new Set(await Promise.all(jobs)), new Set([0]));
    assert.deepEqual(R.messages(dir).map(m => m.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("chỉ việc cần quyết, lời nhắc tên và lời người dùng mới đánh thức một bên", () => {
    const names = ["codex", "agy", "agy-2"], say = (who, body) => ({ who, body });
    const woken = m => names.filter(w => R.wakes(m, w, names));
    assert.deepEqual(woken(say("codex", "Đã đọc, đồng ý.")), []);
    assert.deepEqual(woken(say("codex", "**ĐANG CHỜ QUYẾT.** Chọn cách nào?")), ["agy", "agy-2"]);
    assert.deepEqual(woken(say("codex", "Trả lời mục ĐANG CHỜ QUYẾT ở tin 3")), []);
    assert.deepEqual(woken(say("codex", "@agy-2 xem giúp")), ["agy-2"]);
    assert.deepEqual(woken(say("codex", "lệnh `@agy` và\n> @agy đã nói\n```\n@agy\n```")), []);
    assert.deepEqual(woken(say(R.USER, "Tiến độ sao rồi?")), names);
    assert.deepEqual(woken(say(R.USER, "@codex xem lại")), ["codex"]);
});

test("việc chờ quyết còn mở tới khi mọi bên khác người đăng đều đã đáp", () => {
    const names = ["codex", "agy", "lam"], m = (n, who, body = "ý kiến") => ({ n, who, body });
    const list = [m(1, "lam", "**ĐANG CHỜ QUYẾT.** A"), m(2, "codex")];
    assert.deepEqual(R.openItems(list, names), [{ n: 1, who: "lam", waiting: ["agy"] }]);
    assert.deepEqual(R.openItems([...list, m(3, "agy")], names), []);
});

const FAKE = {
    codex: `if(a.includes("--help"))return;out({type:"thread.started",thread_id:"s-codex"});out({type:"item.started",item:{command:"rg x"}});out({type:"item.completed",item:{type:"agent_message",text}});out({type:"turn.completed"})`,
    agy: `out({event:"init",conversation_id:"s-agy"});out({event:"result",result:{conversation_id:"s-agy",status:"SUCCESS",response:text}})`,
    claude: `out({type:"system",session_id:"s-claude"});out({type:"result",subtype:"success",result:text,session_id:"s-claude"})`,
};
function fakes(base, dir, reply) {
    const cfg = R.config(dir), log = path.join(base, "goi.log");
    for (const [who, p] of Object.entries(cfg.parties)) {
        if (p.kind === "external") continue;
        p.command = path.join(base, `gia-${who}`);
        fs.writeFileSync(p.command, `#!${process.execPath}\nconst fs=require("fs"),a=process.argv.slice(2),out=o=>console.log(JSON.stringify(o)),input=fs.readFileSync(0,"utf8");fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({who:${JSON.stringify(who)},a,input})+"\\n");const text=${JSON.stringify(reply[who] ?? "Đồng ý.")};(()=>{${FAKE[p.kind]}})();`, { mode: 0o755 });
    }
    return { cfg, calls: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map(l => JSON.parse(l)) : [] };
}
const blockedUntil = (usage, party) => blockedBy(usage, party)?.until ?? 0;
function waker(t, dir, cfg, options) { const w = new Waker(dir, cfg, () => {}, { quota: () => 0, settleMs: 1, ...options }); t.after(() => w.close()); return w; }

test("đánh thức cả ba CLI, đăng nguyên văn câu trả lời, lượt sau nối đúng phiên cũ", async t => {
    const { base, dir } = room(t, "codex,agy,claude,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "**ĐỒNG Ý** `a:1`" });
    const w = waker(t, dir, cfg);
    R.post(dir, "lam", "**ĐANG CHỜ QUYẾT.** Chọn A?");
    w.check();
    await until("ba câu trả lời", () => R.messages(dir).length === 4);
    assert.equal(R.messages(dir).find(m => m.who === "codex").body, "**ĐỒNG Ý** `a:1`\n");
    await until("mọi bên rảnh", () => w.own.every(x => w.status[x].state === "idle"));
    R.post(dir, "lam", "@codex @agy @claude xem lại");
    w.check();
    await until("lượt hai", () => calls().length === 6);
    for (const c of calls().slice(0, 3)) assert.ok(!c.a.some(x => x.startsWith("s-")), `${c.who} mở phiên mới`);
    for (const c of calls().slice(3)) {
        assert.ok(c.a.includes(`s-${c.who}`), `${c.who} nối phiên`);
        assert.ok(!(c.input + c.a.join(" ")).includes("một bên độc lập"), "không gửi lại đề");
    }
    await until("lượt hai xong", () => R.messages(dir).length === 8);
});

test("trả lời không có mục chờ thì không đăng, và không bị gọi lại vì cùng một tin", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: SKIP + "." });
    const w = waker(t, dir, cfg);
    R.post(dir, "lam", "@codex báo cho biết");
    w.check();
    await until("đã xem", () => w.state.codex.seen === 1);
    w.check();
    await new Promise(ok => setTimeout(ok, 200));
    assert.equal(calls().length, 1);
    assert.equal(R.messages(dir).length, 1);
});

test("hai bên gọi nhau vòng vòng bị chặn ở số lượt mỗi giờ", async t => {
    const { base, dir } = room(t, "codex,agy"), { cfg, calls } = fakes(base, dir, { codex: "@agy xem", agy: "@codex xem" });
    cfg.maxTurnsPerHour = 2;
    const w = waker(t, dir, cfg), timer = setInterval(() => w.check(), 20);
    t.after(() => clearInterval(timer));
    R.post(dir, R.USER, "@codex bắt đầu");
    await until("cả hai bị chặn", () => w.own.some(x => w.status[x].state === "limit"));
    await new Promise(ok => setTimeout(ok, 300));
    assert.ok(calls().length <= 4, `${calls().length} lượt`);
});

test("hết hạn mức thì không gọi; lỗi thì giữ tin để thử lại; mất phiên thì mở phiên mới", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, {});
    R.post(dir, "lam", "@codex xem");
    const full = waker(t, dir, cfg, { quota: () => ({ until: 1, text: "đã dùng 96 %" }) });
    full.check();
    await until("tạm dừng", () => full.status.codex.state === "limit");
    assert.equal(calls().length, 0);
    const good = cfg.parties.codex.command;
    cfg.parties.codex.command = path.join(base, "hong");
    fs.writeFileSync(cfg.parties.codex.command, `#!${process.execPath}\nconsole.error("Error: session s-cu not found");process.exit(1)`, { mode: 0o755 });
    const w = waker(t, dir, cfg, { retryMs: 400 });
    w.state.codex.session = "s-cu";
    w.check();
    await until("báo lỗi", () => w.status.codex.state === "error");
    assert.equal(w.state.codex.session, "");
    assert.equal(w.state.codex.seen, 0);
    cfg.parties.codex.command = good;
    await until("tự thử lại", () => R.messages(dir).length === 2);
});

test("số hạn mức nhảy tạm thì kiểm lại sau retryMs, không đợi tới giờ đặt lại", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "xong" });
    R.post(dir, "lam", "@codex xem");
    let reads = 0;
    const w = waker(t, dir, cfg, { retryMs: 100, quota: () => reads++ ? null : { until: Date.now() + 86400000, text: "" } });
    w.check();
    await until("gọi lại sau lần đọc nhảy", () => calls().length === 1);
});

test("ngưỡng hạn mức riêng của một bên thay ngưỡng mặc định, chỉ ở loại hạn mức được ghi", () => {
    const usage = (week, hours) => ({
        blocked: [{ kind: "week", group: "Gemini Models", resetsAt: 5000 }],
        windows: [{ kind: "week", group: "Gemini Models", used: week, resetsAt: 5000 }, { kind: "5h", group: "Gemini Models", used: hours, resetsAt: 900 }],
    });
    const party = { kind: "agy", quotaMax: { week: 98 } };
    assert.equal(blockedUntil(usage(95.2, 4), { kind: "agy" }), 5000);
    assert.equal(blockedUntil(usage(95.2, 4), party), 0);
    assert.equal(blockedUntil(usage(98, 4), party), 5000);
    assert.equal(blockedUntil(usage(95.2, 91), party), 900);
    assert.equal(blockedUntil(null, party), 0);
    assert.equal(blockedBy(usage(99, 4), party).text, "đã dùng 99 % hạn mức tuần, ngưỡng dừng gọi là 98 %");
    assert.equal(blockedBy(usage(95.2, 91), party).text, "đã dùng 91 % hạn mức 5 giờ, ngưỡng dừng gọi là 90 %");
});

test("người dùng đổi ngưỡng hạn mức từ trang: chỉ ghi số khác mặc định, giữ số lượt, bên đang bị chặn được gọi ngay", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "xong" }), file = path.join(dir, "phong.json");
    const before = { ...cfg, maxTurnsPerHour: 7, ghiChu: "giữ" }, saved = () => JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify(before));
    R.post(dir, "lam", "@codex xem");
    const usage = { known: true, blocked: [{ kind: "week", group: "", used: 96, resetsAt: Date.now() + 9e6 }], windows: [{ kind: "week", group: "", used: 96, resetsAt: Date.now() + 9e6 }] };
    const port = await start(t, { root: base, wake: true, waker: { quota: async p => blockedBy(usage, p), settleMs: 1 }, readUsage: async () => usage });
    const set = (data, headers) => request(port, "POST", "/api/room/thu/settings", { data, headers });
    const codex = async () => JSON.parse((await request(port, "GET", "/api/room/thu/stats")).text).parties.find(p => p.who === "codex");
    for (let i = 0; i < 200 && (await codex()).state !== "limit"; i++) await new Promise(ok => setTimeout(ok, 10));
    assert.match((await codex()).text, /đã dùng 96 % hạn mức tuần, ngưỡng dừng gọi là 95 %/);
    assert.deepEqual((await codex()).limits, { "5h": 90, week: 95 });
    const files = fs.readdirSync(path.join(dir, "y-kien"));
    for (const bad of [{ codex: { week: 0 } }, { codex: { week: 101 } }, { codex: { week: 97.5 } }, { codex: { week: "97" } }, { codex: { thang: 50 } }, { codex: null }, { lam: { week: 97 } }, { la: { week: 97 } }, { constructor: { week: 97 } }, [], null])
        assert.equal((await set({ quotaMax: bad })).code, 400, JSON.stringify(bad));
    assert.equal((await set({})).code, 400);
    assert.equal((await set({ maxTurnsPerHour: 99, quotaMax: { codex: { week: 97 } } })).code, 400, "một số sai thì không lưu gì");
    assert.equal((await set({ quotaMax: { codex: { week: 97 } } }, { Origin: "http://evil.example" })).code, 403);
    assert.deepEqual(saved(), before);
    assert.equal(calls().length, 0);
    assert.equal((await set({ quotaMax: { codex: { "5h": 90, week: 97 } } })).code, 200);
    assert.deepEqual(saved().parties.codex, { ...before.parties.codex, quotaMax: { week: 97 } });
    assert.deepEqual([saved().maxTurnsPerHour, saved().ghiChu], [7, "giữ"]);
    await until("codex được gọi ngay sau khi nới", () => calls().length === 1);
    assert.ok(files.length === 1, "chuyện hạn mức không thành tin trong phòng");
    assert.equal((await set({ maxTurnsPerHour: 8, quotaMax: { codex: { "5h": 90, week: 95 } } })).code, 200);
    assert.deepEqual(saved(), { ...before, maxTurnsPerHour: 8 }, "về mặc định thì bỏ hẳn quotaMax");
});

test("đổi ngưỡng đúng lúc đang hỏi hạn mức thì xét lại theo ngưỡng mới", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "xong" });
    R.post(dir, "lam", "@codex xem");
    let free;
    const w = waker(t, dir, cfg, { quota: p => p.quotaMax ? null : new Promise(ok => { free = () => ok({ until: Date.now() + 9e6, text: "" }); }) });
    w.check();
    await until("đang hỏi", () => free);
    w.use({ ...cfg, parties: { ...cfg.parties, codex: { ...cfg.parties.codex, quotaMax: { week: 99 } } } });
    w.check(); free();
    await until("gọi theo ngưỡng mới", () => calls().length === 1);
});

test("ngưỡng hạn mức sai trong phong.json bị báo lỗi", t => {
    const { dir } = room(t), file = path.join(dir, "phong.json"), cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const bad of [{ week: 0 }, { week: "98" }, { "5h": 101 }, 98]) {
        fs.writeFileSync(file, JSON.stringify({ ...cfg, parties: { codex: { kind: "codex", quotaMax: bad } } }));
        assert.throws(() => R.config(dir), /codex\.quotaMax/, JSON.stringify(bad));
    }
});

test("khối lệnh trong tin có nút chép, chép được cả khi trang mở từ máy khác không có HTTPS", async t => {
    const { base } = room(t), port = await start(t, { root: base, wake: false }), page = (await request(port, "GET", "/")).text;
    assert.match(page, /press\("copy", "Chép"/);
    assert.match(page, /navigator\.clipboard\?\.writeText/);
    assert.match(page, /execCommand\("copy"\)/);
});

test("cài đặt phòng có ô ngưỡng hạn mức, và chỗ báo tạm dừng có nút mở cài đặt", async t => {
    const { base } = room(t), port = await start(t, { root: base, wake: false }), page = (await request(port, "GET", "/")).text;
    assert.match(page, /id="quotas"/);
    assert.match(page, /Dừng gọi khi đã dùng/);
    assert.match(page, /Chỉ áp dụng cho bên phòng tự gọi/);
    assert.match(page, /chạy ở phiên riêng nên không có ở đây/);
    assert.match(page, /press\("", "Mở cài đặt"/);
});

test("người dùng đổi số lượt gọi tối đa từ trang: ghi vào phong.json, giữ phần còn lại, bên đang bị chặn được gọi ngay", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "xong" }), file = path.join(dir, "phong.json");
    assert.ok(cfg.parties.codex.command.startsWith(base), "chỉ gọi CLI giả");
    const before = { ...cfg, maxTurnsPerHour: 1, ghiChu: "giữ" };
    fs.writeFileSync(file, JSON.stringify(before));
    fs.mkdirSync(path.join(dir, "phien"), { recursive: true });
    fs.writeFileSync(path.join(dir, "phien", "codex.json"), JSON.stringify({ seen: 0, session: "", calls: [Date.now()] }));
    R.post(dir, "lam", "@codex xem");
    const port = await start(t, { root: base, wake: true, waker: { quota: () => 0, settleMs: 1 }, readUsage: async () => null });
    const set = (maxTurnsPerHour, headers) => request(port, "POST", "/api/room/thu/settings", { data: { maxTurnsPerHour }, headers });
    const codex = async () => JSON.parse((await request(port, "GET", "/api/room/thu/stats")).text).parties.find(p => p.who === "codex");
    for (let i = 0; i < 200 && (await codex()).state !== "limit"; i++) await new Promise(ok => setTimeout(ok, 10));
    assert.equal((await codex()).state, "limit");
    for (const bad of [0, -1, 1.5, 61, "9", null]) assert.equal((await set(bad)).code, 400, String(bad));
    assert.equal((await set(5, { Origin: "http://evil.example" })).code, 403);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), before);
    assert.equal((await set(3)).code, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { ...before, maxTurnsPerHour: 3 });
    assert.equal((await codex()).maxTurns, 3);
    await until("codex được gọi ngay sau khi nới", () => calls().length === 1);
    fs.writeFileSync(file, JSON.stringify({ ...before, maxTurnsPerHour: 3, parties: { codex: { kind: "la" } } }));
    assert.equal((await set(4)).code, 409, "cấu hình hỏng ở chỗ khác thì không báo đã lưu");
});

test("số lượt tối đa sai trong phong.json bị báo lỗi, không thành không giới hạn", t => {
    const { dir } = room(t), file = path.join(dir, "phong.json"), cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const bad of ["abc", "6", 0, 61, 2.5, null]) {
        fs.writeFileSync(file, JSON.stringify({ ...cfg, maxTurnsPerHour: bad }));
        assert.throws(() => R.config(dir), /maxTurnsPerHour/, String(bad));
    }
    delete cfg.maxTurnsPerHour; fs.writeFileSync(file, JSON.stringify(cfg));
    assert.equal(R.config(dir).maxTurnsPerHour, 6);
});

test("giảm số lượt tối đa: gọi lại khi đủ lượt cũ hết hạn, giữ lịch sử lượt gọi", async t => {
    const { base, dir } = room(t, "codex,lam:external"), { cfg, calls } = fakes(base, dir, { codex: "xong" }), HOUR = 3600000, now = Date.now();
    const w = waker(t, dir, { ...cfg, maxTurnsPerHour: 2 });
    w.state.codex.calls = [now - HOUR + 60000, now - HOUR + 120000, now - HOUR + 600000, now - HOUR + 900000];
    R.post(dir, "lam", "@codex xem");
    const waits = []; w.arm = (who, ms) => waits.push(ms);
    await w.turn("codex");
    assert.equal(w.status.codex.state, "limit");
    assert.ok(Math.abs(waits[0] - 601000) < 5000, `chờ ${waits[0]} ms`);
    assert.equal(w.state.codex.calls.length, 4);
    assert.equal(calls().length, 0);
});

test("hạn mức agy xét đúng nhóm model đang dùng", () => {
    const usage = { blocked: [{ kind: "5h", group: "Gemini Models", resetsAt: 900 }, { kind: "week", group: "Gemini Models", resetsAt: 5000 }] };
    assert.equal(blockedUntil(usage, { kind: "agy" }), 5000);
    assert.equal(blockedUntil(usage, { kind: "agy", model: "claude-sonnet-5-5-low" }), 0);
    assert.equal(blockedUntil({ blocked: [{ kind: "5h", group: "", resetsAt: 0 }] }, { kind: "codex" }), 1);
    assert.equal(blockedUntil(null, { kind: "codex" }), 0);
});

test("mặc định mọi bên chỉ đọc; đề có tên bên và đường dẫn tin", t => {
    const { dir } = room(t);
    const p = { kind: "x", effort: "medium" }, args = k => CLI[k].args(p, "", "đề", dir, dir)[0].join(" ");
    assert.match(args("codex"), /sandbox_mode=read-only/);
    assert.match(args("agy"), /--mode plan/);
    assert.match(args("claude"), /--permission-mode plan/);
    const text = prompt(dir, "codex", true, [{ file: "01-lam.md" }], [], ["codex", "moi-vao"]);
    assert.match(text, /Các bên đang có trong phòng: codex, moi-vao\./);
    assert.match(text, /Bạn là \*\*codex\*\*/);
    assert.ok(text.includes(path.join(dir, "y-kien", "01-lam.md")) && !text.includes("{{"));
});

function request(port, method, url, { data, headers = {} } = {}) {
    return new Promise((ok, fail) => {
        const q = http.request({ port, method, path: url, headers: { Host: `localhost:${port}`, Origin: `http://localhost:${port}`, "Content-Type": "application/json", ...headers } }, res => {
            const got = []; res.on("data", d => got.push(d)).on("end", () => { const raw = Buffer.concat(got); ok({ code: res.statusCode, headers: res.headers, raw, text: raw.toString("utf8") }); });
        });
        q.on("error", fail); q.end(Buffer.isBuffer(data) ? data : data && JSON.stringify(data));
    });
}
async function start(t, options) { const app = createServer({ wake: false, ...options }); await new Promise(ok => app.server.listen(0, "127.0.0.1", ok)); t.after(() => app.close()); return app.server.address().port; }

test("tin đăng bằng lệnh hiện ở trang đang mở mà không tải lại", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base });
    let seen = "";
    const q = http.get({ port, path: "/api/room/thu/events", headers: { Host: `localhost:${port}` } }, r => r.setEncoding("utf8").on("data", d => { seen += d; }));
    q.on("error", () => {}); t.after(() => q.destroy());
    await until("trạng thái đầu", () => seen.includes("event: init"));
    assert.match(JSON.parse(/event: init\ndata: (.*)/.exec(seen)[1]).topic, /^# /);
    const at = Date.now();
    R.post(dir, "lam", "**ĐANG CHỜ QUYẾT.** tin nóng");
    await until("tin mới", () => seen.includes("event: message") && seen.includes("event: pending"));
    assert.ok(Date.now() - at < 1000, `${Date.now() - at} ms`);
    assert.equal((await request(port, "POST", "/api/room/thu", { data: { text: "@codex chào" } })).code, 200);
    assert.equal(R.messages(dir).at(-1).who, R.USER);
});

test("thống kê nêu từng bên đang làm gì, số lượt, tin gần nhất và hạn mức đúng nhóm model", async t => {
    const { base, dir } = room(t), file = path.join(dir, "phong.json"), cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    cfg.parties.lam.tool = "claude"; fs.writeFileSync(file, JSON.stringify(cfg));
    const asked = [], win = (kind, group, used) => ({ kind, group, used, resetsAt: Date.now() + 9e5 });
    const readUsage = async kind => { asked.push(kind); return kind === "codex" ? null : { known: true, windows: [win("week", "Gemini Models", 81.6), win("5h", "Gemini Models", 40), ...(kind === "agy" ? [win("5h", "Claude and GPT models", 3)] : [])] }; };
    const port = await start(t, { root: base, readUsage }), get = async () => JSON.parse((await request(port, "GET", "/api/room/thu/stats")).text);
    R.post(dir, "codex", "Đồng ý.");
    assert.equal(spawnSync(process.execPath, [TOOL, "doing", "thu", "lam", "chạy phép đo", "--root", base]).status, 0);
    assert.equal(spawnSync(process.execPath, [TOOL, "doing", "thu", "codex", "x", "--root", base]).status, 1);
    const [codex, agy, lam] = (await get()).parties;
    assert.deepEqual([codex.state, codex.count, codex.last.n, codex.turns, codex.maxTurns, codex.quota], ["idle", 1, 1, 0, 6, []]);
    assert.deepEqual(agy.quota.map(q => [q.kind, q.used]), [["5h", 40], ["week", 82]]);
    assert.deepEqual([lam.state, lam.text, lam.quota.length], ["working", "chạy phép đo", 2]);
    spawnSync(process.execPath, [TOOL, "doing", "thu", "lam", "--root", base]);
    assert.equal((await get()).parties[2].state, "external");
    assert.deepEqual(asked.sort(), ["agy", "claude", "codex"]);
});

test("hạn mức được đọc lại ngay khi qua giờ đặt lại", async () => {
    let reads = 0;
    const usage = usageCache(async () => ({ known: true, windows: [{ kind: "5h", group: "", used: ++reads, resetsAt: Date.now() + 40 }] }));
    await usage("codex"); await usage("codex");
    assert.equal(reads, 1);
    await new Promise(ok => setTimeout(ok, 60));
    assert.equal(quotaOf(await usage("codex"), { kind: "codex" })[0].used, 2);
});

test("đổi tên phòng, đổi các bên, mở phòng mới lúc máy chủ đang chạy đều được theo kịp", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base, wake: true, pollMs: 40, waker: { quota: () => ({ until: Date.now() + 9e5, text: "" }), settleMs: 1 }, readUsage: async () => null });
    const get = async id => JSON.parse((await request(port, "GET", `/api/room/${id}/stats`)).text).parties, file = path.join(dir, "phong.json"), cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    let seen = "";
    const q = http.get({ port, path: "/api/room/thu/events", headers: { Host: `localhost:${port}` } }, r => r.setEncoding("utf8").on("data", d => { seen += d; }));
    q.on("error", () => {}); t.after(() => q.destroy());
    await until("trạng thái đầu", () => seen.includes("event: init"));
    fs.writeFileSync(file, "{ đang gõ dở");
    await new Promise(ok => setTimeout(ok, 120));
    assert.deepEqual((await get("thu")).map(p => p.who), ["codex", "agy", "lam"]);
    delete cfg.parties.agy; cfg.title = "Việc khác"; cfg.parties["claude-2"] = { kind: "claude" };
    fs.writeFileSync(file, JSON.stringify(cfg));
    await until("trang được báo", () => seen.includes("event: room"));
    assert.deepEqual((await get("thu")).map(p => p.who), ["codex", "lam", "claude-2"]);
    R.post(dir, "lam", "@claude-2 xem giúp");
    let state; for (let i = 0; i < 100 && state !== "limit"; i++) { await new Promise(ok => setTimeout(ok, 25)); state = (await get("thu"))[2].state; }
    assert.equal(state, "limit");
    const moi = create(base, "phong-hai", { topic: path.join(base, "topic.md"), parties: "claude,an:external", cwd: base });
    R.post(moi, "an", "@claude chào");
    await until("phòng mới tự gọi các bên", () => fs.existsSync(path.join(moi, "phien")));
    assert.deepEqual((await get("phong-hai")).map(p => p.who), ["claude", "an"]);
});

test("từ chối tên miền lạ, trang khác gửi tới, đường dẫn thoát khỏi thư mục phòng", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base }), post = headers => request(port, "POST", "/api/room/thu", { data: { text: "x" }, headers });
    assert.equal((await request(port, "GET", "/api/rooms", { headers: { Host: "evil.example" } })).code, 403);
    assert.equal((await post({ Origin: "http://evil.example" })).code, 403);
    assert.equal((await post({ "Content-Type": "text/plain" })).code, 403);
    assert.equal((await request(port, "GET", "/api/room/..%2F..%2Fetc/events")).code, 404);
    assert.equal(R.messages(dir).length, 0);
});

test("mã vào phòng tạo một lần rồi giữ nguyên, chỉ chủ máy đọc được", t => {
    const { base } = room(t), first = key(base);
    assert.match(first, /^[\w-]{24}$/);
    assert.equal(key(base), first);
    assert.equal(fs.statSync(path.join(base, ".ma-vao-phong")).mode & 0o777, 0o600);
});

test("trang phòng luôn có đủ tab Trò chuyện và tab Media", async t => {
    const port = await start(t, { root: room(t).base }), { text } = await request(port, "GET", "/");
    for (const [tab, label] of [["chat", "Trò chuyện"], ["media", "Media"]]) assert.match(text, new RegExp(`<button type="button" data-view="${tab}" aria-pressed="\\w+">${label}</button>`));
});

test("âm thanh, ảnh, video được chép vào phòng và mở lại được; tên lạ, liên kết, loại tệp khác bị từ chối", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base }), wav = path.join(base, "a b.wav"), box = path.join(dir, "media"), png = path.join(base, "man hinh.PNG"), mp4 = path.join(base, "quay.mp4");
    fs.writeFileSync(wav, "RIFF-goc"); fs.writeFileSync(png, "anh"); fs.writeFileSync(mp4, "phim");
    const say = (...a) => spawnSync(process.execPath, [TOOL, "say", "thu", "lam", ...a, "--root", base], { encoding: "utf8", input: "Nghe thử câu 6\n" });
    assert.equal(say("--media", `Bản gốc=${wav}`, "--listen", `Bản lồng=${wav}`, "--media", `Trang phòng=${png}`, "--media", `Cảnh quay=${mp4}`).status, 0);
    const files = [...R.messages(dir)[0].body.matchAll(/^!\[(.+)\]\(media\/(.+)\)$/gm)];
    assert.deepEqual(files.map(f => f[1]), ["Bản gốc", "Bản lồng", "Trang phòng", "Cảnh quay"]);
    const stored = files.map(f => fs.readdirSync(box).find(name => name === f[2]));
    assert.ok(stored.every(Boolean), "mỗi liên kết trong tin trỏ tới một tệp có thật trong thư mục media");
    const get = name => request(port, "GET", `/api/room/thu/media/${encodeURIComponent(name)}`), heard = await get(stored[0]);
    assert.deepEqual([heard.code, heard.headers["content-type"], heard.text], [200, "audio/wav", "RIFF-goc"]);
    const seen = await Promise.all(stored.slice(2).map(get));
    assert.deepEqual(seen.map(r => [r.code, r.headers["content-type"], r.text]), [[200, "image/png", "anh"], [200, "video/mp4", "phim"]]);
    fs.mkdirSync(path.join(dir, "am-thanh")); fs.writeFileSync(path.join(dir, "am-thanh", "cu.wav"), "cu");
    assert.equal((await get("cu.wav")).text, "cu", "tệp của phòng mở trước khi có thư mục media");
    fs.symlinkSync(wav, path.join(box, "lien-ket.wav")); fs.writeFileSync(path.join(box, "x.html"), "x");
    for (const bad of ["../phong.json", "../../a b.wav", "lien-ket.wav", "x.html", "x.svg", "khong-co.wav"]) assert.equal((await get(bad)).code, 404, bad);
    assert.equal(say("--media", `Ghi chú=${path.join(base, "topic.md")}`).status, 1);
    assert.equal(R.messages(dir).length, 1);
});

const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from([0, 255, 128, 10, 13, 0])]);

test("người dùng đăng ảnh từ trang: lưu đúng từng byte, đuôi theo nội dung, tin chỉ có ảnh vẫn gửi được", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base });
    const send = (data, type = "image/png") => request(port, "POST", "/api/room/thu/media", { data, headers: { "Content-Type": type } });
    const kinds = { png: PNG, jpg: Buffer.from("ffd8ffe000104a46", "hex"), gif: Buffer.from("GIF89a\u0001\u0000"), webp: Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBPVP8 ")]) };
    for (const [ext, data] of Object.entries(kinds)) {
        const sent = await send(data);
        assert.equal(sent.code, 200, ext);
        const { file } = JSON.parse(sent.text);
        assert.match(file, new RegExp(`^[0-9a-f]{16}\\.${ext}$`));
        assert.equal((await request(port, "POST", "/api/room/thu", { data: { images: [file] } })).code, 200);
        assert.deepEqual((await request(port, "GET", `/api/room/thu/media/${file}`)).raw, data, ext);
    }
    assert.deepEqual(fs.readdirSync(path.join(dir, "media")).filter(f => f.startsWith(".")), [], "không để lại tệp tạm");
    const { file } = JSON.parse((await send(PNG)).text);
    assert.equal((await request(port, "POST", "/api/room/thu", { data: { text: " Xem này ", images: [file, file] } })).code, 200);
    assert.equal(R.messages(dir).at(-1).body, `Xem này\n\n![Ảnh 1](media/${file})\n![Ảnh 2](media/${file})\n`);
});

test("ảnh tải lên mà tin chưa gửi thì nằm ở chỗ chờ, quá một ngày mới bị xoá; gửi lại được, ảnh đã gửi còn nguyên", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base }), waiting = path.join(dir, "anh-cho"), kept = path.join(dir, "media");
    const send = async data => JSON.parse((await request(port, "POST", "/api/room/thu/media", { data, headers: { "Content-Type": "image/png" } })).text).file;
    const say = (...images) => request(port, "POST", "/api/room/thu", { data: { text: "", images } }), more = n => Buffer.concat([PNG, Buffer.from([n])]);
    const first = await send(PNG);
    assert.deepEqual([fs.readdirSync(waiting), fs.existsSync(kept)], [[first], false]);
    assert.equal(await send(PNG), first, "gửi lại cùng ảnh không sinh bản thứ hai");
    assert.equal((await say(first, first)).code, 200);
    assert.deepEqual([fs.readdirSync(waiting), fs.readdirSync(kept)], [[], [first]]);
    const old = await send(more(1)), young = await send(more(2)), day = Date.now() / 1000 - 90000;
    fs.utimesSync(path.join(waiting, old), day, day); fs.utimesSync(path.join(kept, first), day, day);
    const last = await send(more(3));
    assert.deepEqual(fs.readdirSync(waiting).sort(), [young, last].sort());
    assert.deepEqual(fs.readdirSync(kept), [first], "ảnh đã nằm trong tin không bao giờ bị dọn");
    assert.equal((await say(old)).code, 409, "ảnh đã mất thì báo, không đăng tin thiếu ảnh");
    assert.equal((await say(...Array(11).fill(young))).code, 400);
    for (const bad of ["../phong.json", "x.svg", 5, null]) assert.equal((await say(bad)).code, 409, String(bad));
    assert.equal((await request(port, "POST", "/api/room/thu", { data: { text: "x", images: "a.png" } })).code, 400);
    assert.equal(R.messages(dir).length, 1);
    const quoted = "Trích phòng khác:\n![Ảnh 1](media/khong-co-o-day.png)";
    assert.equal((await request(port, "POST", "/api/room/thu", { data: { text: quoted } })).code, 200);
    assert.equal(R.messages(dir).at(-1).body, `${quoted}\n`);
});

test("ảnh đăng từ trang: từ chối tệp giả ảnh, SVG, quá cỡ, trang khác gửi tới, phòng lạ, chưa có mã", async t => {
    const { base, dir } = room(t), port = await start(t, { root: base, maxImage: 1000 });
    const send = (data, headers = {}, url = "/api/room/thu/media") => request(port, "POST", url, { data, headers: { "Content-Type": "image/png", ...headers } });
    assert.equal((await send(Buffer.from("chữ thường"))).code, 415);
    assert.equal((await send(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).code, 415);
    assert.equal((await send(Buffer.alloc(0))).code, 415);
    for (const type of ["image/svg+xml", "text/html", "application/json", "text/plain"]) assert.equal((await send(PNG, { "Content-Type": type })).code, 403, type);
    assert.equal((await send(PNG, { Origin: "http://evil.example" })).code, 403);
    assert.equal((await send(PNG, {}, "/api/room/khong-co/media")).code, 404);
    assert.equal((await send(PNG, {}, "/api/room/thu")).code, 403, "đường gửi chữ vẫn chỉ nhận JSON");
    const big = Buffer.concat([PNG, Buffer.alloc(1000)]);
    assert.equal((await send(big, { "Content-Length": big.length })).code, 413);
    assert.equal((await send(big, { "Transfer-Encoding": "chunked" })).code, 413);
    const locked = await start(t, { root: base, token: "ma-thu" });
    assert.equal((await request(locked, "POST", "/api/room/thu/media", { data: PNG, headers: { "Content-Type": "image/png" } })).code, 401);
    assert.ok(!fs.existsSync(path.join(dir, "media")), "không ảnh nào bị từ chối mà vẫn được lưu");
    assert.ok(!fs.existsSync(path.join(dir, "anh-cho")));
});

test("bấm ảnh thì xem ngay trong trang, không mở trang mới", async t => {
    const port = await start(t, { root: room(t).base }), { text } = await request(port, "GET", "/");
    assert.match(text, /<dialog id="viewer" aria-label="Xem ảnh">/);
    assert.doesNotMatch(text, /_blank|window\.open/);
});

test("trang phòng có nút đính kèm ảnh, chỉ chọn loại ảnh máy chủ nhận", async t => {
    const port = await start(t, { root: room(t).base }), { text } = await request(port, "GET", "/");
    assert.match(text, /<input id="file" type="file" accept="image\/png,image\/jpeg,image\/webp,image\/gif" multiple hidden>/);
    assert.match(text, /id="attach"[^>]*aria-label="Đính kèm ảnh"/);
});

test("phiếu cho mục media: nhận đúng dòng phiếu có tên tệp, bỏ qua trích dẫn, khối mã, dòng ảnh và phiếu chung", () => {
    const page = fs.readFileSync(path.join(path.dirname(TOOL), "index.html"), "utf8"), line = n => page.match(new RegExp(`^const ${n} = .*$`, "m"))[0];
    const votesIn = new Function(`${line("VOTE")}\n${line("votesIn")}\nreturn votesIn;`)(), one = (verdict, file, n = 0) => [{ verdict, file, n }];
    assert.deepEqual(votesIn("**ĐỒNG Ý**: Ảnh (tin 5, `media/ab12.png`)"), one("ĐỒNG Ý", "ab12.png", 5));
    assert.deepEqual(votesIn("Đã xem.\n- **KHÔNG ĐỒNG Ý**: nút lệch (media/a.png)"), one("KHÔNG ĐỒNG Ý", "a.png"));
    assert.deepEqual(votesIn("**ĐỒNG Ý**: Nút Lưu, sửa theo góp ý (tin 52) (tin 61, media/ab.png)"), one("ĐỒNG Ý", "ab.png", 61));
    assert.deepEqual(votesIn("**ĐỒNG Ý**: Ảnh thay media/cu.png (tin 61, `media/ab.png`)"), one("ĐỒNG Ý", "ab.png", 61));
    assert.deepEqual(votesIn("CHƯA ĐỦ CĂN CỨ media/a-b.wav"), one("CHƯA ĐỦ CĂN CỨ", "a-b.wav"));
    for (const none of ["> **ĐỒNG Ý**: media/a.png", "![ĐỒNG Ý](media/a.png)", "**ĐỒNG Ý** hướng này", "```\n**ĐỒNG Ý**: media/a.png\n```"]) assert.deepEqual(votesIn(none), [], none);
});

test("trạng thái từng bên ở một mục media: chưa trả lời, đã trả lời mà chưa bỏ phiếu, phiếu mới nhất; ảnh dùng lại ở tin khác không nhận nhầm phiếu", () => {
    const page = fs.readFileSync(path.join(path.dirname(TOOL), "index.html"), "utf8");
    const standing = new Function(`${page.match(/^function standing\([\s\S]*?^}/m)[0]}\nreturn standing;`)();
    const msg = (n, who, ...votes) => ({ n, who, files: who === "lam" ? ["a.png"] : [], votes: votes.map(([verdict, file, at = 0]) => ({ verdict, file, n: at })) });
    const old = msg(1, "lam"), again = msg(5, "lam"), ask = (all, m) => standing(all, m, ["a.png"], "codex");
    assert.equal(ask([old], old), null);
    assert.equal(ask([old, msg(2, "codex")], old).verdict, undefined);
    assert.equal(ask([old, msg(2, "codex"), msg(3, "codex")], old).m.n, 2, "mở câu trả lời đầu tiên");
    assert.equal(ask([old, msg(2, "codex", ["ĐỒNG Ý", "a.png", 1]), msg(3, "codex", ["KHÔNG ĐỒNG Ý", "a.png", 1]), msg(4, "codex")], old).verdict, "KHÔNG ĐỒNG Ý");
    assert.equal(ask([old, msg(2, "codex", ["ĐỒNG Ý", "a.png", 1]), again], again), null, "phiếu cho tin 1 không tính cho tin 5");
    assert.equal(ask([old, again, msg(6, "codex", ["ĐỒNG Ý", "a.png", 1])], again).verdict, undefined, "phiếu ghi rõ tin 1 dù đăng sau tin 5");
    assert.equal(ask([old, again, msg(6, "codex", ["ĐỒNG Ý", "a.png"])], again).verdict, "ĐỒNG Ý");
    assert.equal(ask([old, again, msg(6, "codex", ["ĐỒNG Ý", "a.png"])], old).verdict, undefined, "thiếu số tin thì chỉ tính cho tin gần nhất có ảnh");
    assert.equal(ask([old, msg(2, "codex", ["ĐỒNG Ý", "b.png", 1])], old).verdict, undefined, "phiếu cho tệp khác");
});

test("mở ra ngoài máy thì phải có mã vào phòng; thử sai nhiều lần bị chặn", async t => {
    const { base } = room(t), token = "ma-thu-cua-test", port = await start(t, { root: base, token }), login = code => request(port, "POST", "/api/login", { data: { code } });
    assert.equal((await request(port, "GET", "/api/rooms")).code, 401);
    const ok = await login(token), cookie = ok.headers["set-cookie"][0];
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    assert.equal((await request(port, "GET", "/api/rooms", { headers: { Cookie: cookie.split(";")[0] } })).text, '["thu"]');
    for (let i = 0; i < 10; i++) assert.equal((await login("sai")).code, 401);
    assert.equal((await login(token)).code, 429);
});

test("serve ở 127.0.0.1 cũng đòi mã: không có mã thì không đọc, không đăng được; địa chỉ in ra vào được phòng", async t => {
    const { base, dir } = room(t), p = require("node:child_process").spawn(process.execPath, [TOOL, "serve", "--no-wake", "--port", "0", "--root", base]);
    t.after(() => p.kill());
    let out = "";
    p.stdout.setEncoding("utf8").on("data", d => { out += d; });
    await until("địa chỉ", () => out.includes("\n"));
    const [, port, code] = /^http:\/\/127\.0\.0\.1:(\d+)\/#ma=([\w-]+)$/m.exec(out), before = R.messages(dir).length;
    assert.equal((await request(port, "GET", "/api/room/thu/events")).code, 401);
    assert.equal((await request(port, "POST", "/api/room/thu", { data: { text: "tin lạ" } })).code, 401);
    assert.equal(R.messages(dir).length, before);
    const cookie = (await request(port, "POST", "/api/login", { data: { code } })).headers["set-cookie"][0].split(";")[0];
    assert.equal((await request(port, "GET", "/api/rooms", { headers: { Cookie: cookie } })).text, '["thu"]');
    assert.equal((await request(port, "GET", "/api/rooms", { headers: { Cookie: cookie, Host: "evil.example" } })).code, 403);
    assert.match(fs.readFileSync(path.join(path.dirname(TOOL), "index.html"), "utf8"), /history\.replaceState\(null, "", location\.pathname\); await api\("\/api\/login", \{ code \}\)/);
});

test("lệnh: wait in tin cần bên đó, status nêu còn chờ ai, sai tên thì báo", t => {
    const { base, dir } = room(t), run = (...a) => spawnSync(process.execPath, [TOOL, ...a, "--root", base], { encoding: "utf8", input: "x" });
    assert.equal(run("wait", "thu", "lam", "--timeout", "0").status, 3);
    R.post(dir, "codex", "**ĐANG CHỜ QUYẾT.** B?");
    const r = run("wait", "thu", "lam");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /== 01-codex\.md/);
    assert.match(run("status", "thu").stdout, /tin 1 \(codex\) còn chờ: agy, lam/);
    assert.equal(run("say", "thu", R.USER).status, 1);
    assert.equal(run("say", "../x", "lam").status, 1);
});

test("the page opens a cut or silent connection again by itself, keeping the draft", () => {
    const page = fs.readFileSync(path.join(path.dirname(TOOL), "index.html"), "utf8");
    const body = page.match(/^const QUIET = [\s\S]*?^function listen\(\) \{[\s\S]*?^\}$/m)[0];
    let clock = 0, timers = [], made = [];
    class Source { constructor(url) { this.url = url; this.readyState = 0; this.on = {}; made.push(this); } addEventListener(n, f) { this.on[n] = f; } close() { this.readyState = 2; } }
    const text = {}, run = new Function("EventSource", "setTimeout", "clearTimeout", "now", "$", "handlers", `let live, id = "p"; ${body}; return { listen, again, state: () => live };`);
    const page2 = run(Source, (f, ms) => { timers.push({ f, at: clock + ms }); return timers.length; }, i => { if (timers[i - 1]) timers[i - 1].f = () => {}; }, () => clock, () => text, { init() {}, message() {}, status() {}, room() {} });
    const pass = ms => { const end = clock + ms; for (;;) { const t = timers.filter(x => !x.done && x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) break; clock = t.at; t.done = true; t.f(); } clock = end; };
    page2.listen();
    made[0].on.init({ data: "{}" });
    made[0].readyState = 2; made[0].onerror();
    assert.equal(text.textContent, "Mất kết nối, đang nối lại");
    pass(1500);
    assert.equal(made.length, 2, "a source the browser closed for good is replaced");
    made[1].on.init({ data: "{}" });
    for (let i = 0; i < 40; i++) { pass(2000); made[1].on.beat({}); }
    assert.equal(made.length, 2, "beats keep it");
    pass(60000);
    assert.ok(made.length > 2, "silence means a dead connection");
    const n = made.length; made.at(-1).readyState = 2; page2.again();
    assert.equal(made.length, n + 1, "back on the tab: at once");
    made.at(-1).readyState = 1; page2.again();
    assert.equal(made.length, n + 1, "an open one is left alone");
    assert.match(fs.readFileSync(path.join(path.dirname(TOOL), "server.js"), "utf8"), /event: beat\\ndata: 1\\n\\n"\), 2000\)/, "Firefox closes a connection that stays silent for 5 seconds after a network change");
});

test("asking for the quota does not stop the server, and never starts a party twice", async t => {
    const { base, dir } = room(t), { cfg } = fakes(base, dir, { codex: "x" }); let asked = 0, free;
    R.post(dir, "lam", "@codex xem giúp");
    const w = waker(t, dir, cfg, { quota: () => { asked++; return new Promise(ok => { free = () => ok({ until: Date.now() + 9e5, text: "" }); }); } });
    w.check();
    await until("hỏi hạn mức", () => asked);
    for (let i = 0; i < 5; i++) { w.check(); await new Promise(ok => setTimeout(ok, 10)); }
    assert.equal(asked, 1);
    free();
    await until("báo hết hạn mức", () => w.status.codex.state === "limit");
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(TOOL), "agents.js"), "utf8"), /spawnSync/);
});

test("một bên không nghe lệnh dừng thì bị dừng hẳn", async t => {
    const { base, dir } = room(t), stubborn = path.join(base, "li"), cfg = JSON.parse(fs.readFileSync(path.join(dir, "phong.json"), "utf8"));
    fs.writeFileSync(stubborn, "#!/bin/sh\ntrap '' TERM\necho $$ > \"$0.pid\"\nwhile :; do sleep 0.2; done\n", { mode: 0o755 });
    cfg.cwd = base; cfg.parties = { codex: { kind: "codex", command: stubborn, timeoutMs: 400 } };
    const w = waker(t, dir, cfg, { retryMs: 9e5 });
    R.post(dir, R.USER, "@codex làm đi");
    w.check();
    await until("đang chạy", () => fs.existsSync(stubborn + ".pid") && fs.readFileSync(stubborn + ".pid", "utf8").trim());
    t.after(() => spawnSync("pkill", ["-KILL", "-f", stubborn]));
    const pid = Number(fs.readFileSync(stubborn + ".pid", "utf8"));
    await until("bị dừng hẳn", () => { try { process.kill(pid, 0); return false; } catch { return true; } });
    await until("báo lỗi", () => w.running.size === 0);
});

test("đăng câu trả lời lỗi thì chưa coi là đã đọc: lần sau vẫn có câu trả lời", async t => {
    const { base, dir } = room(t), cli = path.join(base, "tra-loi"), cfg = JSON.parse(fs.readFileSync(path.join(dir, "phong.json"), "utf8")), box = path.join(dir, "y-kien");
    fs.writeFileSync(cli, `#!/usr/bin/env node
const fs = require("node:fs"), box = ${JSON.stringify(box)};
fs.readFileSync(0);
if (!fs.existsSync(__filename + ".1")) { fs.writeFileSync(__filename + ".1", ""); fs.chmodSync(box, 0o500); }
for (const e of [{ type: "thread.started", thread_id: "x" }, { type: "item.completed", item: { type: "agent_message", text: "câu trả lời" } }, { type: "turn.completed" }]) console.log(JSON.stringify(e));
`, { mode: 0o755 });
    cfg.cwd = base; cfg.parties = { codex: { kind: "codex", command: cli } };
    const w = waker(t, dir, cfg, { retryMs: 100 });
    R.post(dir, R.USER, "@codex làm đi");
    w.check();
    await until("đăng lỗi", () => fs.existsSync(cli + ".1") && w.running.size === 0);
    fs.chmodSync(box, 0o700);
    await until("câu trả lời", () => R.messages(dir).some(m => m.who === "codex" && m.body.includes("câu trả lời")));
});
