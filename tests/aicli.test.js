const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const A = require("../lib/ai.js");

test("CLI providers: Claude Code and Codex, no key or endpoint", () => {
    assert.ok(A.isCli("claude-code") && A.isCli("codex"));
    assert.ok(!A.isCli("ollama") && !A.isCli("anthropic"));
    assert.equal(A.PROVIDERS["claude-code"].needsKey, false);
    assert.equal(A.PROVIDERS.codex.needsKey, false);
    assert.equal(A.modelsRequest("claude-code", {}), null);
    assert.ok(A.cliModels("claude-code").includes("sonnet"));
});

test("cliCommand: claude -p streams JSON; resumes the chat's session; model and system prompt", () => {
    let c = A.cliCommand("claude-code", { model: "", session: "", system: "" });
    assert.deepEqual(c, ["claude", "-p", "--setting-sources", "user", "--output-format", "stream-json", "--verbose", "--include-partial-messages"]);
    c = A.cliCommand("claude-code", { model: "opus", session: "abc", system: "be brief" });
    assert.deepEqual(c.slice(8), ["--model", "opus", "--resume", "abc", "--append-system-prompt", "be brief"]);
    c = A.cliCommand("codex", { model: "", session: "", cwd: "/w" });
    assert.deepEqual(c, ["codex", "exec", "--json", "--skip-git-repo-check", "-C", "/w", "-"]);
    c = A.cliCommand("codex", { model: "gpt-5", session: "t1", cwd: "" });
    assert.deepEqual(c, ["codex", "exec", "--json", "--skip-git-repo-check", "-m", "gpt-5", "resume", "t1", "-"]);
});

test("cliPrompt: a resumed session gets only the new message; a fresh one the earlier turns (and codex the system prompt)", () => {
    const msgs = [{ role: "user", text: "hi" }, { role: "assistant", text: "hello" }, { role: "user", text: "and now?" }];
    assert.equal(A.cliPrompt("claude-code", msgs, true, "SYS"), "and now?");
    const p = A.cliPrompt("claude-code", msgs, false, "SYS");
    assert.match(p, /User: hi\nAssistant: hello/);
    assert.ok(p.endsWith("and now?"));
    assert.ok(!p.includes("SYS"));                     // claude gets it via --append-system-prompt
    assert.ok(A.cliPrompt("codex", msgs, false, "SYS").startsWith("SYS"));
    assert.equal(A.cliPrompt("codex", [{ role: "user", text: "x" }], false, ""), "x");
});

test("parseLine claude-code: text deltas, session id, done, errors (real stream)", () => {
    const lines = fs.readFileSync(path.join(__dirname, "fixtures/claude-code-stream.jsonl"), "utf8").split("\n");
    let text = "", session = "", done = false;
    for (const l of lines) {
        const r = A.parseLine("claude-code", l);
        if (!r) continue;
        text += r.text || "";
        if (r.session) session = r.session;
        if (r.done) done = true;
    }
    assert.equal(text, "ok");                          // the full "assistant" message isn't counted twice
    assert.match(session, /^[0-9a-f-]{36}$/);
    assert.ok(done);
    const e = A.parseLine("claude-code", JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: "Boom", session_id: "s" }));
    assert.equal(e.error, "Boom");
    const t = A.parseLine("claude-code", JSON.stringify({ type: "stream_event", event: { type: "content_block_start", content_block: { type: "tool_use", name: "Bash" } } }));
    assert.match(t.thinking, /Bash/);
});

test("parseLine codex: thread id, agent messages, reasoning, commands, failures", () => {
    const P = o => A.parseLine("codex", JSON.stringify(o));
    assert.equal(P({ type: "thread.started", thread_id: "019a-t" }).session, "019a-t");
    assert.equal(P({ type: "item.completed", item: { id: "i1", type: "agent_message", text: "Done." } }).text.trim(), "Done.");
    assert.equal(P({ type: "item.completed", item: { id: "i0", type: "reasoning", text: "thinking…" } }).thinking.trim(), "thinking…");
    assert.match(P({ type: "item.started", item: { id: "i2", type: "command_execution", command: "ls" } }).thinking, /ls/);
    assert.ok(P({ type: "turn.completed", usage: {} }).done);
    assert.equal(P({ type: "turn.failed", error: { message: "quota" } }).error, "quota");
    assert.equal(P({ type: "error", message: "bad" }).error, "bad");
    assert.equal(A.parseLine("codex", "not json"), null);
});

test("ai-cli.sh: a missing CLI answers with a JSON error the parser shows", () => {
    const { spawnSync } = require("node:child_process");
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/ai-cli.sh"), "no-such-cli-xyz", "exec"], { encoding: "utf8" });
    assert.equal(r.status, 127);
    assert.match(A.parseLine("codex", r.stdout.trim()).error, /no-such-cli-xyz/);
    assert.match(A.parseLine("claude-code", r.stdout.trim()).error, /no-such-cli-xyz/);
});

test("cliResume: resume only the session made in this directory with no turns from elsewhere since", () => {
    const s = { id: "S", cwd: "/w", n: 2 };
    assert.equal(A.cliResume(s, "/w", 3), "S");          // 2 messages synced, a new question → resume
    assert.equal(A.cliResume(s, "/other", 3), "");       // claude keeps sessions per project directory
    assert.equal(A.cliResume(s, "/w", 5), "");           // turns made with another provider since
    assert.equal(A.cliResume("S", "/w", 3), "");         // old format (bare id): start fresh
    assert.equal(A.cliResume(null, "/w", 1), "");
});

test("parseLine claude-code: separate text blocks are separated; sub-agent events are skipped", () => {
    const P = o => A.parseLine("claude-code", JSON.stringify(o));
    assert.equal(P({ type: "stream_event", event: { type: "content_block_start", index: 2, content_block: { type: "text", text: "" } } }).text, "\n\n");
    assert.equal(P({ type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } }), null);
    assert.equal(P({ type: "stream_event", parent_tool_use_id: "t1", event: { type: "content_block_delta", delta: { type: "text_delta", text: "x" } } }), null);
    const c = o => A.parseLine("codex", JSON.stringify(o));
    assert.equal(c({ type: "item.completed", item: { type: "agent_message", text: "B" } }).text, "B\n\n");
});

test("an API key is never sent over plain http to another machine (audit R2#16)", () => {
    const { spawnSync } = require("node:child_process"), path = require("node:path"), fs = require("node:fs"), os = require("node:os");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-key-"));
    try {
        fs.writeFileSync(path.join(d, "secret-tool"), "#!/bin/sh\necho SECRETKEY\n", { mode: 0o755 });
        fs.writeFileSync(path.join(d, "curl"), "#!/bin/sh\necho CURL \"$@\"\n", { mode: 0o755 });
        const env = { ...process.env, PATH: d + ":" + process.env.PATH };
        for (const s of ["ai-request.sh", "ai-models.sh"]) {
            let r = spawnSync("bash", [path.join(__dirname, "../scripts", s), "openai", "http://192.168.1.5:8080/v1/x", "Authorization", "Bearer "], { encoding: "utf8", env, input: "{}" });
            assert.doesNotMatch(r.stdout, /CURL/, s);
            assert.notEqual(r.status, 0, s);
            r = spawnSync("bash", [path.join(__dirname, "../scripts", s), "openai", "http://localhost:@evil.com/v1/x", "Authorization", "Bearer "], { encoding: "utf8", env, input: "{}" });
            assert.doesNotMatch(r.stdout, /CURL/, s + " userinfo trick");
            r = spawnSync("bash", [path.join(__dirname, "../scripts", s), "openai", "http://localhost:11434/v1/x", "Authorization", "Bearer "], { encoding: "utf8", env, input: "{}" });
            assert.match(r.stdout, /CURL/, s);
        }
    } finally { fs.rmSync(d, { recursive: true }); }
});

// audit 6 R2#L5: `claude -p` skips the folder-trust prompt, so a picked folder's own
// .claude/settings.json hooks ran unasked (checked on Claude Code 2.1.341: a SessionStart hook there
// ran). Only the user's settings are loaded.
test("cliCommand: claude -p loads only the user's settings (a folder's hooks don't run unasked)", () => {
    const c = A.cliCommand("claude-code", { model: "", session: "", system: "" });
    const i = c.indexOf("--setting-sources");
    assert.ok(i > 0, c.join(" "));
    assert.equal(c[i + 1], "user");
});

// 5.74: Codex CLI 0.177 — the composer's mode becomes a sandbox, pictures go in as --image,
// models come from Codex's own cache, nested API errors are unwrapped (all checked on a real codex)
test("cliCommand codex: mode → sandbox (auto: --approve-for-me alone, it refuses -s), pictures as --image=", () => {
    const C = o => A.cliCommand("codex", Object.assign({ cwd: "/w" }, o));
    assert.deepEqual(C({ mode: "manual" }).slice(4, 6), ["-s", "read-only"]);
    assert.deepEqual(C({ mode: "plan" }).slice(4, 6), ["-s", "read-only"]);
    assert.deepEqual(C({ mode: "edits" }).slice(4, 6), ["-s", "workspace-write"]);
    const auto = C({ mode: "auto" });
    assert.ok(auto.includes("--approve-for-me") && !auto.includes("-s"));
    // a picture: --image=<path> (a bare -i takes every following argument as a file, "-" too)
    const r = C({ mode: "manual", session: "t1", images: ["/c/a.png"] });
    assert.ok(r.includes("--image=/c/a.png"));
    assert.ok(r.indexOf("--image=/c/a.png") < r.indexOf("resume"));   // exec's options go before resume
    assert.deepEqual(r.slice(-3), ["resume", "t1", "-"]);
    assert.ok(!A.cliCommand("claude-code", { images: ["/c/a.png"] }).some(a => a.includes("a.png")));
});

test("cliMode codex: like Claude Code — writing modes need a working folder, untrusted turns only plan", () => {
    assert.equal(A.cliMode("codex", "auto", ""), "manual");
    assert.equal(A.cliMode("codex", "edits", ""), "manual");
    assert.equal(A.cliMode("codex", "edits", "/w"), "edits");
    assert.equal(A.cliMode("codex", "auto", "/w", true), "plan");
    assert.match(A.modeDesc("codex", "edits"), /Codex/);
    assert.match(A.modeDesc("claude-code", "edits"), /Claude Code/);
});

test("codex effort: the levels codex 0.177 models take (minimal is refused)", () => {
    assert.deepEqual(A.effortLevels("codex").map(l => l.id), ["low", "medium", "high", "xhigh", "max"]);
});

test("cliModels codex: listed models from Codex's models_cache.json; none readable → only its default", () => {
    const cache = JSON.stringify({ models: [{ slug: "m-a", visibility: "list" }, { slug: "m-hidden", visibility: "hide" }, { slug: "m-b", visibility: "list" }] });
    assert.deepEqual(A.cliModels("codex", cache), ["", "m-a", "m-b"]);
    assert.deepEqual(A.cliModels("codex", ""), [""]);
    assert.deepEqual(A.cliModels("codex", "{broken"), [""]);
});

test("parseLine codex: an API error wrapped as JSON text shows its own message", () => {
    const inner = JSON.stringify({ type: "error", error: { message: "Unsupported value: 'minimal'", type: "invalid_request_error" }, status: 400 });
    assert.equal(A.parseLine("codex", JSON.stringify({ type: "error", message: inner })).error, "Unsupported value: 'minimal'");
    assert.equal(A.parseLine("codex", JSON.stringify({ type: "turn.failed", error: { message: inner } })).error, "Unsupported value: 'minimal'");
});

test("cliModels claude-code: the aliases plus the extra models Claude Code offers the account (~/.claude.json)", () => {
    const cfg = JSON.stringify({ additionalModelOptionsCache: [{ value: "claude-fable-5-2[1m]", label: "Fable" }, { value: "opus" }, {}] });
    assert.deepEqual(A.cliModels("claude-code", cfg), ["", "opus", "sonnet", "haiku", "claude-fable-5-2[1m]"]);
    assert.deepEqual(A.cliModels("claude-code", ""), ["", "opus", "sonnet", "haiku"]);
    assert.deepEqual(A.cliModels("claude-code", "{broken"), ["", "opus", "sonnet", "haiku"]);
});

// Claude Code's own model picker: its cached catalog (~/.claude/cache/model-catalog/<…>-cc.json) —
// the main models, then "other models" (overflow), names and notes as it shows them
test("cliModels / cliModelInfo claude-code: from Claude Code's model catalog when there is one", () => {
    const cat = JSON.stringify({ version: 2, catalog: { config: { models: [
        { id: "claude-opus-5-5", name: "Opus 5.5", section: "main" },
        { id: "claude-fable-5-2", name: "Fable 5.2", section: "main", badge: { message: "Requires usage credits" } },
        { id: "claude-sonnet-4-6", name: "Sonnet 4.6", section: "overflow", badge: { message: "Available until December 17" } },
        { name: "no id" }] } } });
    assert.deepEqual(A.cliModels("claude-code", cat), ["", "claude-opus-5-5", "claude-fable-5-2", "claude-sonnet-4-6"]);
    const info = A.cliModelInfo("claude-code", cat);
    assert.deepEqual(info["claude-opus-5-5"], { name: "Opus 5.5", note: "", more: false });
    assert.equal(info["claude-fable-5-2"].note, "Requires usage credits");
    assert.equal(info["claude-sonnet-4-6"].more, true);
    assert.deepEqual(A.cliModelInfo("claude-code", ""), {});
    // codex: its display names
    const cx = JSON.stringify({ models: [{ slug: "m-a", display_name: "M-A", visibility: "list" }] });
    assert.deepEqual(A.cliModelInfo("codex", cx), { "m-a": { name: "M-A", note: "", more: false } });
});

test("findModel: /model <id or the name the picker shows>", () => {
    const models = { ollama: ["llama3.2"], "claude-code": ["", "claude-opus-5-5"] };
    const info = { "claude-code": { "claude-opus-5-5": { name: "Opus 5.5" } } };
    assert.deepEqual(A.findModel(models, info, "llama3.2"), { provider: "ollama", model: "llama3.2" });
    assert.deepEqual(A.findModel(models, info, "opus 5.5"), { provider: "claude-code", model: "claude-opus-5-5" });
    assert.equal(A.findModel(models, info, "nope"), null);
});
