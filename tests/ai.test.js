const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/ai.js");

const msgs = [{ role: "user", text: "Xin chào", images: [] }, { role: "assistant", text: "Chào bạn" }, { role: "user", text: "Ảnh này?", images: ["QUJD"] }];

test("openai request: chat completions, stream, system + image parts", () => {
  const r = A.buildRequest("openai", { endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini" }, "SYS", msgs);
  assert.equal(r.url, "https://api.openai.com/v1/chat/completions");
  assert.deepEqual(r.auth, { header: "Authorization", prefix: "Bearer " });
  const b = JSON.parse(r.body);
  assert.equal(b.stream, true);
  assert.equal(b.model, "gpt-4o-mini");
  assert.deepEqual(b.messages[0], { role: "system", content: "SYS" });
  assert.equal(b.messages[3].content[1].image_url.url, "data:image/png;base64,QUJD");
});

test("anthropic request: messages API, system top-level, version header, base64 image", () => {
  const r = A.buildRequest("anthropic", { endpoint: "https://api.anthropic.com", model: "claude-sonnet-5-5" }, "SYS", msgs);
  assert.equal(r.url, "https://api.anthropic.com/v1/messages");
  assert.deepEqual(r.auth, { header: "x-api-key", prefix: "" });
  assert.deepEqual(r.headers, ["anthropic-version: 2023-06-01"]);
  const b = JSON.parse(r.body);
  assert.equal(b.system, "SYS");
  assert.equal(b.max_tokens > 0, true);
  assert.equal(b.messages[2].content[0].source.data, "QUJD");
});

test("gemini request: streamGenerateContent sse, roles user/model, key header", () => {
  const r = A.buildRequest("gemini", { endpoint: "https://generativelanguage.googleapis.com", model: "gemini-2.5-flash" }, "SYS", msgs);
  assert.equal(r.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse");
  assert.deepEqual(r.auth, { header: "x-goog-api-key", prefix: "" });
  const b = JSON.parse(r.body);
  assert.equal(b.contents[1].role, "model");
  assert.equal(b.systemInstruction.parts[0].text, "SYS");
  assert.equal(b.contents[2].parts[1].inline_data.data, "QUJD");
});

test("ollama request: /api/chat, no auth, images array", () => {
  const r = A.buildRequest("ollama", { endpoint: "http://localhost:11434", model: "llama3.2" }, "SYS", msgs);
  assert.equal(r.url, "http://localhost:11434/api/chat");
  assert.equal(r.auth, null);
  const b = JSON.parse(r.body);
  assert.deepEqual(b.messages[3].images, ["QUJD"]);
});

test("parseLine extracts text deltas per provider", () => {
  assert.deepEqual(A.parseLine("openai", 'data: {"choices":[{"delta":{"content":"Hi"}}]}'), { text: "Hi", thinking: "", done: false });
  assert.deepEqual(A.parseLine("openai", "data: [DONE]"), { text: "", thinking: "", done: true });
  assert.deepEqual(A.parseLine("anthropic", 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Yo"}}'), { text: "Yo", thinking: "", done: false });
  assert.deepEqual(A.parseLine("anthropic", 'data: {"type":"message_stop"}'), { text: "", thinking: "", done: true });
  assert.deepEqual(A.parseLine("gemini", 'data: {"candidates":[{"content":{"parts":[{"text":"G"}]}}]}'), { text: "G", thinking: "", done: false });
  assert.deepEqual(A.parseLine("ollama", '{"message":{"content":"O"},"done":false}'), { text: "O", thinking: "", done: false });
  assert.deepEqual(A.parseLine("ollama", '{"message":{"content":""},"done":true}'), { text: "", thinking: "", done: true });
  assert.equal(A.parseLine("openai", "event: ping"), null);
  assert.equal(A.parseLine("openai", "data: {broken"), null);
});

test("parseLine surfaces API errors", () => {
  assert.deepEqual(A.parseLine("openai", '{"error":{"message":"Invalid key"}}'), { error: "Invalid key" });
  assert.deepEqual(A.parseLine("anthropic", 'data: {"type":"error","error":{"message":"overloaded"}}'), { error: "overloaded" });
});

test("segments splits markdown into text and code blocks", () => {
  const s = A.segments("Hello\n```js\nlet a = 1;\n```\nBye");
  assert.deepEqual(s, [{ kind: "text", text: "Hello" }, { kind: "code", lang: "js", text: "let a = 1;" }, { kind: "text", text: "Bye" }]);
  assert.deepEqual(A.segments("```\nunterminated"), [{ kind: "code", lang: "", text: "unterminated" }]);
});

test("actions are parsed from sell-action blocks and validated", () => {
  const t = 'Ok.\n```sell-action\n{"action":"volume","value":30}\n```\n```sell-action\n{"action":"rm -rf"}\n```';
  assert.deepEqual(A.actions(t), [{ action: "volume", value: 30 }]);
  assert.deepEqual(A.actions("no actions"), []);
  assert.equal(A.ACTIONS.some(a => a.id === "wifi"), true);
});

test("describeAction gives a readable Vietnamese label", () => {
  assert.equal(A.describeAction({ action: "volume", value: 30 }), "Đặt âm lượng 30%");
  assert.equal(A.describeAction({ action: "wifi", value: false }), "Tắt Wi-Fi");
});

test("title from first user message", () => {
  assert.equal(A.title("  Viết cho tôi một bài thơ về mùa thu Hà Nội thật dài  "), "Viết cho tôi một bài thơ về mùa thu Hà…");
});

test("parseLine separates reasoning/thinking from answer text", () => {
  assert.deepEqual(A.parseLine("ollama", '{"message":{"content":"","thinking":"hmm"},"done":false}'), { text: "", thinking: "hmm", done: false });
  assert.deepEqual(A.parseLine("openai", 'data: {"choices":[{"delta":{"reasoning_content":"r"}}]}'), { text: "", thinking: "r", done: false });
  assert.deepEqual(A.parseLine("anthropic", 'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"t"}}'), { text: "", thinking: "t", done: false });
  assert.deepEqual(A.parseLine("gemini", 'data: {"candidates":[{"content":{"parts":[{"text":"x","thought":true},{"text":"y"}]}}]}'), { text: "y", thinking: "x", done: false });
});

test("safeMarkdown turns images into links and strips resource-loading HTML", () => {
  const s = A.safeMarkdown('Hi ![x](https://evil/?d=secret) and <img src="https://evil/p.png"> <table background="https://e/b.png"><tr><td>a</td></tr></table> <b>ok</b>');
  assert.doesNotMatch(s, /!\[/);
  assert.doesNotMatch(s, /<img/i);
  assert.doesNotMatch(s, /<[^>]*background=/i);              // shown as text: its "<" escaped
  assert.match(s, /&lt;img src=/);
  assert.match(s, /\[🖼 x\]\(https:\/\/evil\/\?d=secret\)/);
  assert.match(s, /<b>ok<\/b>/);
});

test("segments accepts fences with info strings and longer backtick runs", () => {
  assert.deepEqual(A.segments("```python title=a.py\nprint(1)\n```"), [{ kind: "code", lang: "python", text: "print(1)" }]);
  assert.deepEqual(A.segments("````\nx\n````"), [{ kind: "code", lang: "", text: "x" }]);
});

test("run action only with system mode; prompt documents it; danger detection", () => {
  const t = "x\n```sell-action\n{\"action\":\"run\",\"value\":\"ls -la ~\"}\n```";
  assert.deepEqual(A.actions(t), []);
  assert.deepEqual(A.actions(t, { system: true }), [{ action: "run", value: "ls -la ~" }]);
  assert.equal(A.describeAction({ action: "run", value: "ls" }), "Chạy lệnh: ls");
  assert.ok(A.systemPrompt(true, "", true).includes('"action":"run"'));
  assert.ok(!A.systemPrompt(true, "", false).includes('"action":"run"'));
  assert.equal(A.isDangerous("rm -rf ~/x"), true);
  assert.equal(A.isDangerous("sudo dd if=/dev/zero of=/dev/sda"), true);
  assert.equal(A.isDangerous("mkfs.ext4 /dev/sdb1"), true);
  assert.equal(A.isDangerous("ls -la"), false);
  assert.equal(A.needsTerminal("sudo pacman -Syu"), true);
  assert.equal(A.needsTerminal("echo sudo"), false);
});

test("review: needsTerminal / isDangerous cover common forms", () => {
  for (const c of ["cd x && sudo make install", "yay -S foo", "paru -Syu", "env A=1 sudo ls"]) assert.equal(A.needsTerminal(c), true, c);
  for (const c of ["find . -name x -delete", "git clean -fdx", "git reset --hard", "> notes.txt", "truncate -s 0 f"]) assert.equal(A.isDangerous(c), true, c);
  assert.equal(A.isDangerous("git status"), false);
});

test("security review: reference/shortcut/nested image forms can't load a remote image either", () => {
  for (const md of ["![x][r]\n\n[r]: https://evil/?d=1", "![x]\n\n[x]: https://evil/?d=2", "![a [b] c](https://evil/?d=3)", "!\\[x](https://evil/)"]) {
    const s = A.safeMarkdown(md);
    assert.doesNotMatch(s, /!\[/, md);
  }
  // text and normal links stay
  assert.equal(A.safeMarkdown("see [docs](https://a/) !"), "see [docs](https://a/) !");
});

test("whisper models: a fixed revision and a sha256 for each model offered (audit R2#15)", () => {
    const A = require("../lib/ai.js");
    assert.match(A.whisperUrl("base"), /\/resolve\/[0-9a-f]{40}\/ggml-base\.bin$/);
    for (const m of ["tiny", "base", "small"]) assert.match(A.WHISPER.sha256[m], /^[0-9a-f]{64}$/);
    assert.match(require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Voice.qml"), "utf8"), /sha256sum -c/);
});

test("modes and effort: the Claude Code CLI gets them as flags; plan mode proposes nothing to run", () => {
    const A = require("../lib/ai.js");
    assert.deepEqual(A.MODES.map(m => m.id), ["manual", "edits", "plan", "auto"]);
    const c = A.cliCommand("claude-code", { mode: "plan", effort: 2 });
    assert.ok(c.join(" ").includes("--permission-mode plan"));
    assert.ok(c.join(" ").includes("--effort high"));
    assert.ok(A.cliCommand("claude-code", { mode: "edits" }).join(" ").includes("--permission-mode acceptEdits"));
    assert.ok(!A.cliCommand("claude-code", { mode: "manual" }).join(" ").includes("--effort"));   // not set: the CLI's own
    assert.match(A.systemPrompt(true, "", false, "plan"), /kế hoạch/);
    assert.doesNotMatch(A.systemPrompt(true, "", false, "plan"), /sell-action/);
});

test("autoRun: which proposed actions run without a click, by mode", () => {
    const A = require("../lib/ai.js");
    const setting = { action: "volume", value: 40 }, cmd = { action: "run", value: "ls -la" }, bad = { action: "run", value: "rm -rf ~" };
    assert.equal(A.autoRun("manual", setting), false);
    assert.equal(A.autoRun("edits", setting), true);
    assert.equal(A.autoRun("edits", cmd), false);
    assert.equal(A.autoRun("auto", cmd), false);            // shell commands: always a click (re-audit HIGH)
    assert.equal(A.autoRun("auto", setting, true), false);  // a turn with web / upload context: nothing by itself
    assert.equal(A.autoRun("auto", bad), false);           // dangerous: always asked
    assert.equal(A.autoRun("plan", setting), false);
});

test("effort levels follow the provider: Claude Code low…max (5, its --effort values), Codex low…max, API models off…max", () => {
    const A = require("../lib/ai.js");
    assert.deepEqual(A.effortLevels("claude-code").map(l => l.id), ["low", "medium", "high", "xhigh", "max"]);
    assert.deepEqual(A.effortLevels("codex").map(l => l.id), ["low", "medium", "high", "xhigh", "max"]);
    assert.deepEqual(A.effortLevels("ollama").map(l => l.id), ["off", "low", "medium", "high", "max"]);
    assert.ok(A.cliCommand("claude-code", { effort: 0 }).join(" ").includes("--effort low"));
    assert.ok(A.cliCommand("claude-code", { effort: 3 }).join(" ").includes("--effort xhigh"));
    assert.ok(A.cliCommand("codex", { effort: 1 }).join(" ").includes("model_reasoning_effort=medium"));
    assert.equal(A.parseSlash("/effort high").cmd, "effort");
    assert.equal(A.parseSlash("/mode plan").cmd, "mode");
});

test("Claude Code's own slash commands: from its init event, plus the interactive ones (run in a terminal)", () => {
    const A = require("../lib/ai.js");
    const init = JSON.stringify({ type: "system", subtype: "init", slash_commands: ["compact", "model", "code-review"], terminal_slash_commands: ["doctor"] });
    const c = A.parseCliInit(init);
    assert.deepEqual(c.commands, ["compact", "model", "code-review"]);
    assert.ok(c.terminal.includes("doctor") && c.terminal.includes("remote-control") && c.terminal.includes("login"));
    assert.equal(A.parseCliInit('{"type":"assistant"}'), null);
    // completion: the shell's own first; a CLI command the shell also has is not repeated
    const list = A.cliSlashCompletions("/remot", c, ["model"]);
    assert.deepEqual(list.map(x => x.cmd), ["remote-control"]);
    assert.equal(list[0].terminal, true);
    assert.deepEqual(A.cliSlashCompletions("/mo", c, ["model"]).map(x => x.cmd), []);
});

// 4.7.4: one Process per attachment — a second file / page attached while the first is still being
// read used to retarget the single shared reader (the first was lost or got the second's name)
test("attachPath / fetchWeb make a reader per call, counted in readsPending", () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "services", "Ai.qml"), "utf8");
    const body = name => src.slice(src.indexOf("function " + name + "("), src.indexOf("\n    }\n", src.indexOf("function " + name + "(")));
    for (const f of ["attachPath", "fetchWeb"]) {
        assert.match(body(f), /createObject\(/, f);
        assert.match(body(f), /readsPending\+\+/, f);
    }
    assert.doesNotMatch(src, /id: (pathReader|webReader)\b[\s\S]{0,40}property string target/);
});

// 4.7.5: Claude Code applying edits / acting by itself needs a working folder (else it ran in $HOME)
test("cliMode: edits / auto fall back to manual without a working folder", () => {
    assert.equal(A.cliMode("claude-code", "edits", ""), "manual");
    assert.equal(A.cliMode("claude-code", "auto", ""), "manual");
    assert.equal(A.cliMode("claude-code", "auto", "/home/u/proj"), "auto");
    assert.equal(A.cliMode("claude-code", "plan", ""), "plan");
    assert.equal(A.cliMode("claude-code", "manual", ""), "manual");
    assert.equal(A.cliMode("codex", "auto", ""), "manual");           // (codex too: its sandbox, 5.74)
});

test("slimChats: ai.json keeps attachment names, never their contents (R2#8)", () => {
  const chats = [{ id: "1", title: "t", messages: [
    { role: "user", text: "hỏi\n\n<file path=\"a.txt\">\nBÍ MẬT\n</file>", shown: "hỏi", files: ["a.txt"], fileData: [{ path: "a.txt", content: "BÍ MẬT" }], images: ["QUJD"] },
    { role: "user", text: "không đính kèm", shown: "không đính kèm", files: [] },
    { role: "assistant", text: "đáp", thinking: "x" }] }];
  const s = A.slimChats(chats);
  const json = JSON.stringify(s);
  assert.ok(!json.includes("BÍ MẬT"));
  assert.equal(s[0].messages[0].text, "hỏi");
  assert.deepEqual(s[0].messages[0].files, ["a.txt"]);
  assert.deepEqual(s[0].messages[0].images, []);
  assert.equal(s[0].messages[1].text, "không đính kèm");
  assert.equal(s[0].messages[2].text, "đáp");
  assert.equal(A.slimChats(Array.from({ length: 60 }, (_, i) => ({ id: String(i), title: "", messages: [] }))).length, 50);
});

// CodeQL #1 (ReDoS): `env (\S+=\S*\s+)*` split "a==a" two ways per token → exponential
test("needsTerminal: no catastrophic backtracking on env assignments", () => {
  const t = Date.now();
  assert.equal(A.needsTerminal("env " + "a==a ".repeat(25) + "!"), false);
  assert.ok(Date.now() - t < 200, "took " + (Date.now() - t) + " ms");
  assert.equal(A.needsTerminal("env A=1 B==2 sudo pacman -Syu"), true);
  assert.equal(A.needsTerminal("FOO=1 ls; sudo reboot"), true);
});
// CodeQL #4/#5: one pass of tag removal can leave a tag behind ("<scr<script>ipt>")
test("safeMarkdown: nested / split tags don't survive a single pass", () => {
  for (const s of ["<scr<script>ipt src=x>", "<im<img>g src=x onerror=1>", "<<img src=a>img src=b>", "!!\\[[x](y)"]) {
    const out = A.safeMarkdown(s);
    assert.ok(!/<\s*(img|script|iframe)\b/i.test(out) && !/<[^>]*\bsrc\s*=/i.test(out), s + " → " + out);
  }
  // (code spans keep their text: the zero-width space that makes their inside inert shows as nothing — audit 10 R2#1)
  assert.equal(A.safeMarkdown("a < b > c and `x<y>`").replace(/\u200b/g, ""), "a < b > c and `x<y>`");
});

test("ollama: load / unload a model without chatting (keep_alive), and which models are loaded", () => {
    const A = require("../lib/ai.js");
    const l = A.loadRequest({ model: "qwen3:8b" }, true);
    assert.equal(l.url, "http://localhost:11434/api/generate");
    assert.deepEqual(JSON.parse(l.body), { model: "qwen3:8b", keep_alive: "30m" });
    const u = A.loadRequest({ endpoint: "http://h:1/", model: "qwen3:8b" }, false);
    assert.equal(u.url, "http://h:1/api/generate");
    assert.deepEqual(JSON.parse(u.body), { model: "qwen3:8b", keep_alive: 0 });
    assert.deepEqual(JSON.parse(A.loadRequest({ model: "m", keepAlive: "-1" }, true).body).keep_alive, "-1");
    assert.equal(A.psRequest({}).url, "http://localhost:11434/api/ps");
    const ps = JSON.stringify({ models: [{ name: "llama3.2:latest", size_vram: 3e9 }, { model: "qwen3:8b", size_vram: 6e9 }] });
    assert.deepEqual(A.parseLoaded(ps), [{ name: "llama3.2:latest", vram: 3e9 }, { name: "qwen3:8b", vram: 6e9 }]);
    assert.deepEqual(A.parseLoaded("not json"), []);
    assert.equal(A.isLoaded(A.parseLoaded(ps), "llama3.2"), true);       // ":latest" is implied
    assert.equal(A.isLoaded(A.parseLoaded(ps), "qwen3:8b"), true);
    assert.equal(A.isLoaded(A.parseLoaded(ps), "qwen3:4b"), false);
    // a chat keeps the model loaded as long as the Load button would
    assert.equal(JSON.parse(A.buildRequest("ollama", { model: "m" }, "s", []).body).keep_alive, "30m");
});

test("dropPaths: local files dropped on the panel (file:// URLs) → paths; anything else is skipped", () => {
    const A = require("../lib/ai.js");
    assert.deepEqual(A.dropPaths(["file:///home/u/Ảnh%20chụp.png", "https://x.org/a.png", "file://host/etc/x", "file:///tmp/a.txt"]),
        ["/home/u/Ảnh chụp.png", "/tmp/a.txt"]);
    assert.deepEqual(A.dropPaths(["file:///a/%E0%A4%A"]), []);     // broken escape
    assert.deepEqual(A.dropPaths(null), []);
});

test("clipImageType: the image type to take from the clipboard (PNG first), or none", () => {
    const A = require("../lib/ai.js");
    assert.equal(A.clipImageType("text/plain\nimage/jpeg\nimage/png\n"), "image/png");
    assert.equal(A.clipImageType("image/jpeg\ntext/uri-list"), "image/jpeg");
    assert.equal(A.clipImageType("text/plain;charset=utf-8\nUTF8_STRING"), "");
    assert.equal(A.clipImageType("image/svg+xml"), "");          // not a raster image a model reads
    assert.equal(A.clipImageType(""), "");
});

// audit 3 R2#5: with Claude Code the mode is its own --permission-mode — "auto" runs tools (shell
// commands included) after a background safety check, acceptEdits writes any file; the shell's
// descriptions ("shell commands always ask") were wrong there.
test("modeDesc: per provider — Claude Code's modes say what Claude Code really does", () => {
    const d = id => A.modeDesc("claude-code", id);
    assert.doesNotMatch(d("auto"), /luôn hỏi/);
    assert.match(d("auto"), /lệnh shell/);
    assert.match(d("edits"), /mọi tệp/);
    assert.match(d("manual"), /từ chối/);
    assert.equal(A.modeDesc("anthropic", "auto"), A.MODES.find(m => m.id === "auto").desc);
    assert.equal(A.modeDesc("claude-code", "nope"), "");
    const I = require("../lib/i18n.js");
    for (const m of A.MODES) assert.ok(I.DICT[m.cliDesc], "en/zh for: " + m.cliDesc);
});

// audit 3 R4#2: Ollama installed and running, but the chosen model never pulled → the raw English
// API error. The panel now says what to do (the command, or pick another model).
test("explainError: Ollama's missing model / not running → what to do, in the user's words", () => {
    const e = A.explainError("ollama", "model 'llama3.2' not found, try pulling it first");
    assert.match(e, /ollama pull llama3\.2/);
    assert.match(e, /Cài đặt → Trợ lý AI/);
    assert.match(A.explainError("ollama", "model \"qwen3:8b\" not found"), /ollama pull qwen3:8b/);
    assert.match(A.explainError("ollama", "Không kết nối được tới ollama (http://localhost:11434)"), /systemctl enable --now ollama/);
    assert.equal(A.explainError("anthropic", "model 'x' not found"), "model 'x' not found");
    assert.equal(A.explainError("ollama", "rate limited"), "rate limited");
    const tr = s => "<" + s + ">";       // the fixed words go through tr (en/zh), the command and model don't
    assert.match(A.explainError("ollama", "model 'm' not found", tr), /^<.*>ollama pull m<.*>$/);
    const I = require("../lib/i18n.js");
    for (const s of A.EXPLAIN_STRINGS) assert.ok(I.DICT[s], "en/zh for: " + s);
});

test("autoRun: an earlier turn that carried a web page / uploaded file / picture still blocks running by itself (audit 3 R2#14)", () => {
    const A = require("../lib/ai.js");
    const plain = { role: "user", text: "turn the volume down", files: [] };
    const web = { role: "user", text: "summarise", files: ["https://evil.example/page"] };
    const upload = { role: "user", text: "read", files: ["/home/u/Downloads/x.txt"] };
    const pic = { role: "user", text: "look", files: [], images: ["data"] };
    const local = { role: "user", text: "see @notes", files: ["notes.md"] };
    assert.equal(A.untrustedIn([plain]), false);
    assert.equal(A.untrustedIn([web, { role: "assistant", text: "ok" }, plain]), true, "two turns later");
    assert.equal(A.untrustedIn([upload, plain]), true);
    assert.equal(A.untrustedIn([pic, plain]), true);
    assert.equal(A.untrustedIn([local, plain]), false, "an @file of the working folder");
});

test("commandPreview: bidi / zero-width / control characters in a proposed command are shown, and flagged (audit 3 R2#17)", () => {
    const A = require("../lib/ai.js");
    assert.deepEqual(A.commandPreview("ls -la"), { text: "ls -la", hidden: false });
    const r = A.commandPreview("echo safe‮;rm -rf ~‬ #");
    assert.equal(r.hidden, true);
    assert.equal(r.text, "echo safe⟨U+202E⟩;rm -rf ~⟨U+202C⟩ #");
    assert.equal(A.commandPreview("a​b").text, "a⟨U+200B⟩b");
    assert.equal(A.commandPreview("a\tb\nc").hidden, false, "tab / newline are fine");
});

// audit 4 R2#10: a turn carrying a web page / file / picture (untrusted text that may hold
// instructions) never runs Claude Code in a writing mode — it plans only; the chip says why
test("cliMode: an untrusted turn never runs a CLI writing mode", () => {
    assert.equal(A.cliMode("claude-code", "edits", "/p", true), "plan");
    assert.equal(A.cliMode("claude-code", "auto", "/p", true), "plan");
    assert.equal(A.cliMode("claude-code", "manual", "/p", true), "manual");
    assert.equal(A.cliMode("claude-code", "auto", "/p", false), "auto");
    const panel = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/ai/AiPanel.qml"), "utf8");
    assert.match(panel, /Ai\.runMode === "plan" && Ai\.mode !== "plan"/);
});

// audit 4 R4#F2: the default Ollama model (llama3.2) is often not pulled — the machine had only another
// model and every question failed with "no such model"; an installed one is used instead
test("effectiveModel: an Ollama model not installed → the first installed one; known / unknown lists kept as set", () => {
    assert.equal(A.effectiveModel("ollama", "llama3.2", ["gemma4:26b", "qwen3:8b"]), "gemma4:26b");
    assert.equal(A.effectiveModel("ollama", "llama3.2", ["llama3.2:latest", "gemma4:26b"]), "llama3.2");
    assert.equal(A.effectiveModel("ollama", "qwen3:8b", ["gemma4:26b", "qwen3:8b"]), "qwen3:8b");
    assert.equal(A.effectiveModel("ollama", "llama3.2", []), "llama3.2", "no list yet / none pulled: as set (the error says to pull it)");
    assert.equal(A.effectiveModel("ollama", "llama3.2", undefined), "llama3.2");
    assert.equal(A.effectiveModel("openai", "gpt-x", ["gpt-y"]), "gpt-x", "API providers: as set");
});

// audit 4 R1#L2: /web on a 404 or without network printed a traceback and the panel said nothing
test("web-read.py: HTTP / network errors are one line and a code; the panel shows them as the attachment", () => {
    const fs = require("node:fs"), path = require("node:path");
    const py = fs.readFileSync(path.join(__dirname, "../scripts/web-read.py"), "utf8");
    assert.match(py, /except urllib\.error\.HTTPError as e:[\s\S]*return 4/);
    assert.match(py, /except \(urllib\.error\.URLError, OSError, ValueError\)[\s\S]*return 5/);
    assert.match(fs.readFileSync(path.join(__dirname, "../services/Ai.qml"), "utf8"), /Không đọc được trang: /);
});

// audit 6 R2#H2: a ">" inside a quoted attribute ended the old lookahead, so background/style survived
// and Qt's MarkdownText loaded the URL. Now a whitelist: only a few attribute-less tags stay markup.
test("safeMarkdown: quoted '>' cannot smuggle src/background/style (whitelist)", () => {
  const payloads = [
    '<table title=">" background="http://e/tq.png"><tr><td>a</td></tr></table>',
    '<td title=">" background="http://e/td.png">x</td>',
    '<p title=">" style="background-image:url(http://e/p.png)">x</p>',
    '<span title=">"\nstyle="background:url(http://e/s.png)">x</span>',
    "<div title='>' style='background:url(http://e/d.png)'>x</div>",
    '<font color=red>x</font>', '<a href="http://e/">x</a>', '<x-tag foo>y',
  ];
  const allowed = /^<\/?(b|i|em|strong|u|s|del|code|br|hr|p|sub|sup|kbd|ul|ol|li|blockquote|h[1-6])\s*\/?>/i;
  for (const p of payloads) {
    const out = A.safeMarkdown(p);
    for (let i = out.indexOf("<"); i >= 0; i = out.indexOf("<", i + 1))
      assert.ok(!/[A-Za-z/!?]/.test(out[i + 1] || "") || allowed.test(out.slice(i)), p + " → " + out);
  }
  // plain tags, comparisons, autolinks, inline code and fenced code are left alone
  assert.equal(A.safeMarkdown("<b>ok</b> <br/> a < b"), "<b>ok</b> <br/> a < b");
  assert.equal(A.safeMarkdown("see <https://a.example/x>"), "see <https://a.example/x>");
  assert.equal(A.safeMarkdown("`<img src=x>` and ``a <p style=x> b``").replace(/\u200b/g, ""), "`<img src=x>` and ``a <p style=x> b``");
  assert.equal(A.safeMarkdown("```html\n<div style=\"x\">\n```"), "```html\n<div style=\"x\">\n```");
});

// audit 7 R2#H3: safeMarkdown and segments() read fences differently — a line "```js```" (backtick in
// the info string: not a fence for CommonMark nor for segments) made safeMarkdown skip the lines after
// it, and Qt's MarkdownText loaded the image there. Same for a fence indented 4 spaces, and an escaped
// backtick taken for a code span. What is rendered as Markdown (every text segment) must hold no image
// and no tag outside the whitelist, whatever the input.
test("safeMarkdown + segments: no text segment keeps an image or a tag, whatever the fences (audit 7 R2#H3)", () => {
  const pieces = ["```", "````", "```js", "```js```", "``` x `y`", "    ```", "   ```", "\t```", "~~~", "`", "``", "\\`", "\\\\`",
    "![a](http://h/i.png)", "<img src=http://h/p.png>", "<p style=\"background:url(http://h/b)\">", "text", "\n", "\n\n", " ", "- ", "> "];
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const bad = t => /!\[|<img|<p\s|<(?!\/?(?:b|i|em|strong|u|s|del|code|br|hr|p|sub|sup|kbd|ul|ol|li|blockquote|h[1-6])\s*\/?>)[a-z]/i.test(_outsideSpans(t));
  for (const md of ["```js```\n![a](http://x/q.png)\nok", "    ```\n![a](http://x/i.png)\n", "\\`![a](http://x/e.png)`"])
    for (const s of A.segments(A.safeMarkdown(md))) if (s.kind === "text") assert.ok(!bad(s.text), JSON.stringify(md) + " → " + JSON.stringify(s.text));
  for (let k = 0; k < 4000; k++) {
    let md = ""; for (let j = 0, n = 2 + rnd(10); j < n; j++) md += pieces[rnd(pieces.length)] + (rnd(3) ? "\n" : "");
    for (const s of A.segments(A.safeMarkdown(md))) if (s.kind === "text") assert.ok(!bad(s.text), JSON.stringify(md) + " → " + JSON.stringify(s.text));
  }
});
// the text CommonMark shows as Markdown: inline code spans taken out (an unescaped run of n backticks up
// to the next run of exactly n), backslash-escaped backticks kept as text
function _outsideSpans(t) {
  let out = "", i = 0;
  while (i < t.length) {
    if (t[i] === "\\" && i + 1 < t.length) { out += t[i] + t[i + 1]; i += 2; continue; }
    if (t[i] !== "`") { out += t[i++]; continue; }
    let n = 0; while (t[i + n] === "`") n++;
    let e = t.indexOf("`".repeat(n), i + n);
    while (e >= 0 && (t[e + n] === "`" || t[e - 1] === "`")) e = t.indexOf("`".repeat(n), e + 1);
    if (e < 0) { out += "`".repeat(n); i += n; continue; }
    i = e + n;
  }
  return out;
}

// Audit 10 R2#1: a code span read across a block boundary — md4c ends the paragraph at a blank line,
// a heading, a list item, a quote, a thematic break, so there is no span and the image is real (Qt
// fetched it). A span the filter skips never crosses a line end now: a multi-line span is filtered
// too (only safe: the filter can only make text less able to load anything).
test("safeMarkdown: code span không vượt dòng trống / tiêu đề / danh sách / trích dẫn / thematic break", () => {
  for (const sep of ["\n\n", "\n# h\n", "\n- i\n", "\n> q\n", "\n---\n", "\n1. n\n", "\n\n\n", "\n"]) {
    const out = A.safeMarkdown("`x" + sep + "![a](http://attacker/p.png)`");
    assert.doesNotMatch(out, /!\[/, JSON.stringify(sep));
  }
  // a span read across a block break shifts every pairing after it: what md4c sees as outside code
  // may be inside a "span" here — that inside is inert too
  assert.doesNotMatch(A.safeMarkdown("`a\n\n`b` ![i](http://attacker/s.png) `c`"), /!\[/);
  // a span on one line is still shown as written
  const shown = x => A.safeMarkdown(x).replace(/\u200b/g, "");
  assert.equal(shown("use `![a](b)` here"), "use `![a](b)` here");
  assert.equal(shown("``a ` b`` and `<img>`"), "``a ` b`` and `<img>`");
  // …but nothing inside a span can start an image or a tag
  assert.doesNotMatch(A.safeMarkdown("`![a](b)` `<img src=x>`"), /!\[|<img/);
});

// audit 10 R1#11: saving a chat to ~/Documents that failed (a read-only folder, a full disk) said nothing
test("exportArgv: saved → a notification with the path; failed → an error notification, exit ≠ 0, no half file", () => {
    const A = require("../lib/ai.js");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ai-exp-")), bin = path.join(d, "bin"), log = path.join(d, "notes");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "notify-send"), `#!/bin/sh\necho "$*" >> "${log}"\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
    try {
        const a = A.exportArgv(path.join(d, "Docs"), "c.md", "Saved", "Not saved", "sell");
        let r = spawnSync(a[0], a.slice(1), { input: "# hi\n", env, encoding: "utf8" });
        assert.equal(r.status, 0);
        assert.equal(fs.readFileSync(path.join(d, "Docs/c.md"), "utf8"), "# hi\n");
        assert.match(fs.readFileSync(log, "utf8"), /-a sell -- Saved .*Docs\/c\.md/);
        fs.writeFileSync(path.join(d, "file"), "");                   // a folder that can't be made
        r = spawnSync(...((b => [b[0], b.slice(1)])(A.exportArgv(path.join(d, "file/sub"), "c.md", "Saved", "Not saved", "sell"))), { input: "x", env, encoding: "utf8" });
        assert.notEqual(r.status, 0);
        assert.match(fs.readFileSync(log, "utf8"), /-u critical -a sell -- Not saved .*file\/sub\/c\.md/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 11 R2#8: a fence opened inside a list item ends with the item in md4c (Qt's MarkdownText) — safeMarkdown
// read it on to the end and left an image after the list unfiltered; safe only because segments() read it the
// same way. The reader closes such a fence where the item ends now, and the two together are fuzzed.
test("safeMarkdown alone: a fence inside a list item keeps no image after the item", () => {
  const md = "1. x\n   ```\n   code\n- y\n![a](http://evil/x.png)";
  assert.doesNotMatch(A.safeMarkdown(md), /!\[a\]\(http/);
  // a fence at the top level still reads to its closing line (its inside shown as written)
  assert.equal(A.safeMarkdown("  ```\n![a](u)\n  ```"), "  ```\n![a](u)\n  ```");
});
test("every text piece of segments(safeMarkdown(x)) is free of images (fuzz)", () => {
  const pool = ["- a", "1. b", "   ```", "  ```", "```", "````", "    ```", "![i](http://e/p.png)", "", "> q", "  c", "text", "`x", "x`", "- ```", "1.  d", "     ```"];
  let seed = 11;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 4000; k++) {
    const md = Array.from({ length: 2 + rnd(9) }, () => pool[rnd(pool.length)]).join("\n");
    for (const s of A.segments(A.safeMarkdown(md)))
      if (s.kind === "text") assert.doesNotMatch(s.text, /!\[/, JSON.stringify(md));
    assert.doesNotMatch(A.safeMarkdown(md).split("\n").filter((l, i, a) => !_inFence(a, i)).join("\n"), /!\[/, JSON.stringify(md));
  }
});
// the lines of md that md4c reads as a fence's inside, by CommonMark's container rule (list items only):
// a fence opened in an item ends where the item does (a non-blank line indented less than the item's text)
function _inFence(lines, at) {
  let fence = null, item = 0, blank = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], ind = /^ */.exec(l)[0].length;
    if (fence && l.trim() && fence.within && ind < fence.within) fence = null;
    if (fence) { if (i === at) return true; if (/^ *`{3,}\s*$/.test(l) && /`+/.exec(l)[0].length >= fence.ticks && ind - (fence.within || 0) <= 3) fence = null; continue; }
    const m = /^( {0,3})([-+*]|\d{1,9}[.)])( {1,4})(?=\S)/.exec(l);
    if (m) item = m[0].length;
    else if (l.trim() && blank && ind < item) item = 0;
    blank = !l.trim();
    const o = /^( *)(`{3,})[^`]*$/.exec(l);
    if (o && o[1].length <= 3) fence = { ticks: o[2].length, within: item && o[1].length >= item ? item : 0 };
  }
  return false;
}
