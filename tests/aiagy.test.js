// Antigravity (agy) as a CLI provider of the AI panel. Its print mode (agy 1.5.30): the prompt comes on stdin
// as one stream-json line, the reply as stream-json events (init, step_update, result).
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/ai.js");

test("antigravity: a CLI provider (agy), no key or endpoint", () => {
    assert.ok(A.isCli("antigravity"));
    assert.equal(A.PROVIDERS.antigravity.cli, "agy");
    assert.equal(A.PROVIDERS.antigravity.needsKey, false);
    assert.equal(A.modelsRequest("antigravity", {}), null);
});

test("cliCommand antigravity: stream-json in and out; never agy's own default mode (it writes files unasked)", () => {
    const base = ["agy", "--input-format", "stream-json", "--output-format", "stream-json", "--print="];
    assert.deepEqual(A.cliCommand("antigravity", {}).slice(0, 6), base);
    // manual and plan: read-only (--mode plan); edits: files, no shell command; auto: everything
    const mode = m => { const c = A.cliCommand("antigravity", { mode: m }); return c[c.indexOf("--mode") + 1]; };
    assert.equal(mode("manual"), "plan");
    assert.equal(mode("plan"), "plan");
    assert.equal(mode("edits"), "accept-edits");
    assert.equal(mode("auto"), "auto");
    assert.equal(mode(undefined), "plan");
    const c = A.cliCommand("antigravity", { mode: "edits", model: "gemini-4-neon-high", session: "abc", effort: 2 });
    assert.deepEqual(c.slice(c.indexOf("--model"), c.indexOf("--model") + 2), ["--model", "gemini-4-neon-high"]);
    assert.deepEqual(c.slice(c.indexOf("--conversation"), c.indexOf("--conversation") + 2), ["--conversation", "abc"]);
    assert.deepEqual(c.slice(c.indexOf("--effort"), c.indexOf("--effort") + 2), ["--effort", "high"]);
    assert.ok(!c.some(a => /^-p$|^--print$/.test(a)), "a bare -p would take the next flag as the prompt");
    assert.match(A.modeDesc("antigravity", "auto"), /Antigravity/);
});

test("cliStdin antigravity: the prompt as one stream-json user line; other CLIs get the text as it is", () => {
    const line = A.cliStdin("antigravity", 'a "quoted"\nsecond line');
    assert.ok(line.endsWith("\n") && line.trim().indexOf("\n") < 0, "one line");
    assert.deepEqual(JSON.parse(line), { event: "user", message: { role: "user", content: 'a "quoted"\nsecond line' } });
    assert.equal(A.cliStdin("claude-code", "x"), "x");
    assert.equal(A.cliStdin("codex", "x"), "x");
    // no system-prompt flag: it goes first, as for codex
    assert.match(A.cliPrompt("antigravity", [{ role: "user", text: "hi" }], false, "SYS"), /^SYS\n\nhi$/);
});

test("parseLine antigravity: conversation id, text deltas, tools, done, errors (real stream)", () => {
    const p = l => A.parseLine("antigravity", JSON.stringify(l));
    assert.equal(p({ event: "init", conversation_id: "c1", init: { cwd: "/x" } }).session, "c1");
    assert.equal(p({ event: "step_update", step_update: { step_index: 0, state: "DONE", step_type: "user_input" } }), null);
    assert.equal(p({ event: "step_update", step_update: { step_index: 1, state: "ACTIVE", step_type: "agent_response", text_delta: "xin chào" } }).text, "xin chào");
    // a response ends: a paragraph break before whatever comes next
    assert.equal(p({ event: "step_update", step_update: { step_index: 1, state: "DONE", step_type: "agent_response", text_delta: "\n" } }).text, "\n\n");
    assert.match(p({ event: "step_update", step_update: { step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "write_file" } }).thinking, /⚙ write_file/);
    assert.equal(p({ event: "step_update", step_update: { step_index: 2, state: "DONE", step_type: "tool", tool_name: "write_file" } }), null);
    const done = p({ event: "result", result: { conversation_id: "c1", status: "SUCCESS", response: "xin chào\n" } });
    assert.ok(done.done && done.session === "c1" && done.text === "");
    const err = p({ event: "result", result: { conversation_id: "", status: "ERROR", error: "Error: empty prompt" } });
    assert.equal(err.error, "Error: empty prompt");
    assert.equal(A.parseLine("antigravity", "warning: --mode plan has no effect"), null);
});

test("cliModels antigravity: the `agy models` list (id<TAB>name), its status line skipped; none → only its default", () => {
    const out = "Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\nclaude-opus-5-5-low\tClaude Opus 5.5 (Low)\n";
    assert.deepEqual(A.cliModels("antigravity", out), ["", "gemini-4-neon-high", "claude-opus-5-5-low"]);
    assert.equal(A.cliModelInfo("antigravity", out)["gemini-4-neon-high"].name, "Gemini 4 Neon (High)");
    assert.deepEqual(A.cliModels("antigravity", ""), [""]);
    assert.equal(A.effortLevels("antigravity").map(l => l.id).join(), "low,medium,high,xhigh,max");
});

// audit 8 R1#L6 / R5#F11: "agy models" had no time cap — waiting on the network or the keyring it ran for
// ever, and the model list was never asked again (and it outlived the shell)
test("Ai.qml: agy models is capped and ends with the shell", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Ai.qml"), "utf8");
    assert.match(s, /id: agyModelsProc[\s\S]{0,400}command: Proc\.guarded\(Proc\.run\(\["timeout", "\d+", "agy", "models"\]\)\)/);
});
