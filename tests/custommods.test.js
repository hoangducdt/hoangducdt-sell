// 5.43 custom bar modules: an icon + the text a command prints, chosen by the user
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/custommods.js");
const CM = C;

test("normalize: ids kept / made unique and safe, intervals 0 or 5 s – 1 day, junk dropped", () => {
    const l = C.normalize([
        { id: "custom-gpu", icon: "memory", command: "nvidia-smi …", interval: 2 },
        { id: "custom-gpu", command: "x" },                      // duplicate id → a new one
        { id: "../../evil", command: "y", interval: 999999 },     // unsafe id → a new one, interval clamped
        null, "str", { command: "" }, { icon: "a" }               // no command → dropped
    ]);
    assert.equal(l.length, 3);
    assert.equal(l[0].id, "custom-gpu");
    assert.equal(l[0].interval, 5, "never faster than every 5 s");
    assert.ok(/^custom-[a-z0-9-]+$/.test(l[1].id) && l[1].id !== "custom-gpu");
    assert.ok(/^custom-[a-z0-9-]+$/.test(l[2].id));
    assert.equal(l[2].interval, 86400);
    assert.equal(C.normalize([{ command: "x", interval: "abc" }])[0].interval, 0, "0 = only at start and on click (no polling)");
    assert.deepEqual(C.normalize("nope"), []);
});

test("newId: the first custom-N not taken", () => {
    assert.equal(C.newId([]), "custom-1");
    assert.equal(C.newId([{ id: "custom-1" }, { id: "custom-3" }]), "custom-2");
});

test("outputText: the first non-empty line, control characters out, cut to `max` with …", () => {
    assert.equal(C.outputText("\n  42 °C  \nsecond", 60), "42 °C");
    assert.equal(C.outputText("a\u001b[31mred\u0007", 60), "a[31mred");
    assert.equal(C.outputText("x".repeat(100), 10), "xxxxxxxxx…");
    assert.equal(C.outputText(null, 10), "");
});

test("runArgv: the command through sh, ended after `secs` (killed 2 s later) — never two piling up", () => {
    assert.deepEqual(C.runArgv("echo hi", 10), ["timeout", "-k", "2", "10", "sh", "-c", "echo hi"]);
    assert.deepEqual(C.runArgv("tail -f x", 0), ["sh", "-c", "tail -f x"], "stream: no time limit");
});

// 6.57.1: a command run when the text shown changes (SELL_TEXT, SELL_PERCENTAGE)
test("normalize keeps onUpdate (string, ≤ 2000)", () => {
    const [m] = CM.normalize([{ command: "date", onUpdate: "notify-send x" }]);
    assert.equal(m.onUpdate, "notify-send x");
    assert.equal(CM.normalize([{ command: "date", onUpdate: 4 }])[0].onUpdate, "");
});
test("updateSpec: only on a real change of text, never for the first output", () => {
    const mod = { onUpdate: "echo $SELL_TEXT" };
    const r = { text: "42", percentage: 42 };
    assert.equal(CM.updateSpec(mod, null, r), null, "first output");
    assert.equal(CM.updateSpec(mod, "42", r), null, "same text");
    assert.deepEqual(CM.updateSpec(mod, "41", r), { command: ["sh", "-c", "echo $SELL_TEXT"], environment: { SELL_TEXT: "42", SELL_PERCENTAGE: "42" } });
    assert.deepEqual(CM.updateSpec(mod, "41", { text: "x", percentage: -1 }).environment, { SELL_TEXT: "x", SELL_PERCENTAGE: "" });
    assert.equal(CM.updateSpec({ onUpdate: " " }, "a", r), null);
    assert.equal(CM.updateSpec(null, "a", r), null);
});
