const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/ai.js");

test("modelsRequest per provider", () => {
    assert.deepEqual(A.modelsRequest("ollama", {}), { url: "http://localhost:11434/api/tags", auth: null, headers: [] });
    const o = A.modelsRequest("openai", { endpoint: "https://openrouter.ai/api/v1/" });
    assert.equal(o.url, "https://openrouter.ai/api/v1/models");
    assert.deepEqual(o.auth, { header: "Authorization", prefix: "Bearer " });
    const a = A.modelsRequest("anthropic", {});
    assert.equal(a.url, "https://api.anthropic.com/v1/models?limit=1000");
    assert.ok(a.headers.includes("anthropic-version: 2023-06-01"));
    assert.equal(A.modelsRequest("gemini", {}).url, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000");
});

test("parseModels per provider, sorted unique, bad json → []", () => {
    assert.deepEqual(A.parseModels("ollama", '{"models":[{"name":"qwen3:8b"},{"name":"gemma4:26b"}]}'), ["gemma4:26b", "qwen3:8b"]);
    assert.deepEqual(A.parseModels("openai", '{"data":[{"id":"gpt-5"},{"id":"gpt-5"},{"id":"o4"}]}'), ["gpt-5", "o4"]);
    assert.deepEqual(A.parseModels("anthropic", '{"data":[{"id":"claude-opus-5-5"}]}'), ["claude-opus-5-5"]);
    assert.deepEqual(A.parseModels("gemini", '{"models":[{"name":"models/gemini-2.5-pro","supportedGenerationMethods":["generateContent"]},{"name":"models/embedding-001","supportedGenerationMethods":["embedContent"]}]}'), ["gemini-2.5-pro"]);
    assert.deepEqual(A.parseModels("openai", "<html>"), []);
});

test("slash commands: parse and complete", () => {
    assert.deepEqual(A.parseSlash("/model gpt-5"), { cmd: "model", arg: "gpt-5" });
    assert.deepEqual(A.parseSlash("/new"), { cmd: "new", arg: "" });
    assert.equal(A.parseSlash("hello /new"), null);
    assert.equal(A.parseSlash("/unknowncmd x"), null);
    assert.ok(A.slashCompletions("/c").map(c => c.cmd).includes("clear"));
    assert.ok(A.slashCompletions("/c").map(c => c.cmd).includes("cwd"));
    assert.deepEqual(A.slashCompletions("hi"), []);
    assert.equal(A.slashCompletions("/").length, A.SLASH.length);
});

test("mentions: @paths extracted, emails ignored", () => {
    assert.deepEqual(A.mentions("xem @src/main.qml và @README.md, mail a@b.com"), ["src/main.qml", "README.md"]);
    assert.deepEqual(A.mentions("không có"), []);
});

test("mentionQuery: the @token being typed at the cursor", () => {
    assert.equal(A.mentionQuery("xem @src/ma", 11), "src/ma");
    assert.equal(A.mentionQuery("xem @src/ma rồi", 15), null);
    assert.equal(A.mentionQuery("a@b", 3), null);
});

test("withContext appends file blocks; systemPrompt mentions cwd", () => {
    const t = A.withContext("giải thích", [{ path: "a.js", content: "let x = 1;" }]);
    assert.ok(t.startsWith("giải thích"));
    assert.ok(t.includes("a.js") && t.includes("let x = 1;"));
    assert.equal(A.withContext("hi", []), "hi");
    assert.ok(A.systemPrompt(false, "/home/u/proj").includes("/home/u/proj"));
});

test("ollama think flag only when set", () => {
    const on = JSON.parse(A.buildRequest("ollama", { think: false }, "s", [{ role: "user", text: "x" }]).body);
    assert.equal(on.think, false);
    const def = JSON.parse(A.buildRequest("ollama", {}, "s", [{ role: "user", text: "x" }]).body);
    assert.equal("think" in def, false);
});

// The AI tab flickered while a reply streamed, worse the longer it got: the reply's blocks were a
// Repeater over a fresh A.segments() array, so every 50 ms flush destroyed and rebuilt every block
// (TextEdit, code box) of the reply — 1656 blocks created for one ~600-word answer (counted in the
// nested niri, 2026-12-09). The model is a count: blocks stay, only their text changes.
test("streaming reply keeps its blocks: Repeater over a segment count, not a fresh array", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/ai/MessageView.qml"), "utf8");
  assert.doesNotMatch(src, /model: root\.mine \? \[\] : A\.segments\(/);
  assert.match(src, /readonly property var segs: root\.mine \? \[\] : A\.segments\(A\.safeMarkdown\(root\.msg\.text\)\)/);
  assert.match(src, /model: root\.segs\.length/);
  assert.match(src, /readonly property var seg: root\.segs\[index\]/);
});
