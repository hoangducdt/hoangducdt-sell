// 6.139.2: scripts/claude-statusline.sh — Claude Code's statusLine command that keeps rate_limits for
// the bar's AI usage chips, then runs the user's own statusline. Only ever in an isolated HOME.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "../scripts/claude-statusline.sh");
const SAMPLE = {
    session_id: "s-1", cwd: "/home/x/private", transcript_path: "/home/x/t.jsonl", cost: { total_cost_usd: 1.5 },
    rate_limits: { five_hour: { used_percentage: 42, resets_at: 1797490000 }, seven_day: { used_percentage: 10, resets_at: 1797900000 } }
};

function home() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-statusline-"));
    const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: path.join(d, ".config"), XDG_STATE_HOME: path.join(d, "state"), XDG_CACHE_HOME: path.join(d, "cache") };
    const run = (args, input) => spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8", env, input: input ?? "" });
    const settings = path.join(d, ".claude/settings.json");
    const read = () => JSON.parse(fs.readFileSync(settings, "utf8"));
    const write = o => { fs.mkdirSync(path.dirname(settings), { recursive: true }); fs.writeFileSync(settings, JSON.stringify(o, null, 2)); };
    const cache = path.join(d, "cache/hoangducdt/ai-usage/claude.json");
    return { d, run, read, write, cache, done: () => fs.rmSync(d, { recursive: true, force: true }) };
}

test("enable points statusLine at the script and keeps the old one; disable gives it back", () => {
    const h = home();
    try {
        h.write({ model: "x", statusLine: { type: "command", command: "echo old-$((1+1))", padding: 1 } });
        assert.equal(h.run(["status"]).stdout.trim(), "off");
        const e = h.run(["enable"]);
        assert.equal(e.status, 0, e.stderr);
        const s = h.read();
        assert.equal(s.model, "x");
        assert.match(s.statusLine.command, /claude-statusline\.sh/);
        assert.equal(s.statusLine.padding, 1);
        assert.equal(h.run(["status"]).stdout.trim(), "on");
        // twice: still one level, the saved command is still the user's own
        assert.equal(h.run(["enable"]).status, 0);
        const out = h.run([], JSON.stringify(SAMPLE));
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), "old-2");
        const d = h.run(["disable"]);
        assert.equal(d.status, 0, d.stderr);
        assert.deepEqual(h.read().statusLine, { type: "command", command: "echo old-$((1+1))", padding: 1 });
        assert.equal(h.run(["status"]).stdout.trim(), "off");
        // backups made by app-cfg-write.sh
        assert.ok(fs.readdirSync(path.join(h.d, "state/hoangducdt/cfg-backups")).some(f => f.startsWith("claude-")));
    } finally { h.done(); }
});

test("with no statusLine before, disable removes it and the run prints nothing", () => {
    const h = home();
    try {
        assert.equal(h.run(["enable"]).status, 0);   // no settings.json at all
        const out = h.run([], JSON.stringify(SAMPLE));
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout, "");
        assert.equal(h.run(["disable"]).status, 0);
        assert.equal("statusLine" in h.read(), false);
    } finally { h.done(); }
});

test("the run keeps only rate_limits, mode 600, and a broken input changes nothing", () => {
    const h = home();
    try {
        assert.equal(h.run([], JSON.stringify(SAMPLE)).status, 0);
        // mode and content from one open file (CodeQL js/file-system-race)
        const readKept = () => {
            const fd = fs.openSync(h.cache, "r");
            try { return { mode: fs.fstatSync(fd).mode & 0o777, data: JSON.parse(fs.readFileSync(fd, "utf8")) }; }
            finally { fs.closeSync(fd); }
        };
        const first = readKept(), kept = first.data;
        assert.deepEqual(kept.rate_limits, SAMPLE.rate_limits);
        assert.equal(kept.cwd, undefined);
        assert.equal(kept.session_id, undefined);
        assert.equal(kept.cost, undefined);
        assert.equal(first.mode, 0o600);
        assert.equal(h.run([], "{not json").status, 0);
        assert.equal(h.run([], JSON.stringify({ cwd: "/x" })).status, 0);   // no rate_limits (API key users)
        assert.deepEqual(readKept().data.rate_limits, SAMPLE.rate_limits);
    } finally { h.done(); }
});

test("a settings.json that is not JSON is left alone", () => {
    const h = home();
    try {
        fs.mkdirSync(path.join(h.d, ".claude"));
        fs.writeFileSync(path.join(h.d, ".claude/settings.json"), "{ broken");
        assert.notEqual(h.run(["enable"]).status, 0);
        assert.equal(fs.readFileSync(path.join(h.d, ".claude/settings.json"), "utf8"), "{ broken");
    } finally { h.done(); }
});
