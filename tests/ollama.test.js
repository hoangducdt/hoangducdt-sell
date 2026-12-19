// 6.157.2: the local Ollama in Settings (lib/ollama.js)
const test = require("node:test");
const assert = require("node:assert");
const O = require("../lib/ollama.js");

test("parseTable: ollama list / ps, values with spaces kept whole", () => {
    const list = "NAME               ID              SIZE      MODIFIED     \nllama3.2:latest    a80c4f17acd5    2.0 GB    17 hours ago    \nqwen2.5:0.5b       a8b0c5157701    397 MB    3 weeks ago\n";
    assert.deepStrictEqual(O.parseTable(list), [
        { name: "llama3.2:latest", id: "a80c4f17acd5", size: "2.0 GB", modified: "17 hours ago" },
        { name: "qwen2.5:0.5b", id: "a8b0c5157701", size: "397 MB", modified: "3 weeks ago" }]);
    const ps = "NAME               ID              SIZE      PROCESSOR    CONTEXT    UNTIL              \nllama3.2:latest    a80c4f17acd5    3.3 GB    100% GPU     4096       4 minutes from now    \n";
    const r = O.parseTable(ps)[0];
    assert.deepStrictEqual([r.processor, r.until], ["100% GPU", "4 minutes from now"]);
    assert.deepStrictEqual(O.parseTable("NAME    ID    SIZE\n"), []);
    assert.deepStrictEqual(O.parseTable("Error: could not connect"), []);
});

test("model names: only what Ollama takes, never an option or a path", () => {
    for (const ok of ["llama3.2", "llama3.2:latest", "qwen2.5:0.5b", "user/model:tag", "hf.co/bartowski/Llama-3.2-1B-Instruct-GGUF:Q4_K_M"])
        assert.ok(O.validModel(ok), ok);
    for (const bad of ["", "-rf", "--insecure", "a b", "../x", "a/../../b", "x:", "/etc/passwd", "a\nb"])
        assert.ok(!O.validModel(bad), bad);
    assert.deepStrictEqual(O.pullArgv("llama3.2"), ["ollama", "pull", "llama3.2"]);
    assert.deepStrictEqual(O.rmArgv("llama3.2:latest"), ["ollama", "rm", "llama3.2:latest"]);
    assert.deepStrictEqual(O.stopArgv("x"), ["ollama", "stop", "x"]);
    assert.strictEqual(O.pullArgv("-x"), null);
});

test("svcArgv: the service only, the known actions only", () => {
    assert.deepStrictEqual(O.svcArgv("start"), ["systemctl", "start", "ollama.service"]);
    assert.deepStrictEqual(O.svcArgv("disable"), ["systemctl", "disable", "ollama.service"]);
    assert.strictEqual(O.svcArgv("mask"), null);
});

test("pullStatus: a frame of the pull's terminal output → text + percent", () => {
    const f = "\x1b[?2026h\x1b[?25l\x1b[1Gpulling dde5aa3fc5ff:  45% \u2595\u2588\u2588\u2588\u2588   \u258f 912 MB/2.0 GB   30 MB/s     36s\x1b[K";
    assert.deepStrictEqual(O.pullStatus(f), { text: "pulling dde5aa3fc5ff · 912 MB/2.0 GB", percent: 45 });
    assert.deepStrictEqual(O.pullStatus("\x1b[1Gpulling manifest \u280b \x1b[K"), { text: "pulling manifest", percent: -1 });
    assert.deepStrictEqual(O.pullStatus("verifying sha256 digest \x1b[K\nwriting manifest \x1b[K\nsuccess \x1b[K"), { text: "success", percent: -1 });
});

test("parseEnv / modelsDir / totalSize", () => {
    const e = O.parseEnv('HOME=/var/lib/ollama "OLLAMA_MODELS=/srv/ai models"\n');
    assert.deepStrictEqual(e, { HOME: "/var/lib/ollama", OLLAMA_MODELS: "/srv/ai models" });
    assert.strictEqual(O.modelsDir(e), "/srv/ai models");
    assert.strictEqual(O.modelsDir(O.parseEnv("HOME=/var/lib/ollama")), "/var/lib/ollama/.ollama/models");
    assert.strictEqual(O.totalSize([{ size: "2.0 GB" }, { size: "397 MB" }]), "2.4 GB");
    assert.strictEqual(O.totalSize([]), "");
});
