// 6.31: a custom module's command may print JSON (one object per line):
// { text, tooltip, alt, class, percentage } — waybar-style fields; alt = a Material icon name here.
const test = require("node:test");
const assert = require("node:assert/strict");
const CM = require("../lib/custommods.js");

test("parseOutput: plain text stays plain", () => {
    assert.deepEqual(CM.parseOutput("hello\nmore", 60), { text: "hello", tooltip: "", icon: "", percentage: -1, urgent: false });
    assert.deepEqual(CM.parseOutput("", 60), { text: "", tooltip: "", icon: "", percentage: -1, urgent: false });
});

test("parseOutput: JSON fields, cleaned and bounded", () => {
    const o = CM.parseOutput('{"text":"23°C\\u0007","tooltip":"Hà Nội\\nMưa nhẹ","alt":"rainy","class":"warning","percentage":142}', 60);
    assert.deepEqual(o, { text: "23°C", tooltip: "Hà Nội\nMưa nhẹ", icon: "rainy", percentage: 100, urgent: true });
    assert.equal(CM.parseOutput('{"text":"x","class":["ok","critical"]}', 60).urgent, true);
    assert.equal(CM.parseOutput('{"text":"x","class":"good"}', 60).urgent, false);
    assert.equal(CM.parseOutput('{"text":"x","alt":"Bad Icon!"}', 60).icon, "");
    assert.equal(CM.parseOutput('{"text":"x","percentage":"abc"}', 60).percentage, -1);
    assert.equal(CM.parseOutput('{"text":"' + "a".repeat(100) + '"}', 10).text, "a".repeat(9) + "…");
    assert.equal(CM.parseOutput('{"tooltip":"' + "b".repeat(900) + '"}', 60).tooltip.length, 500);
    assert.equal(CM.parseOutput('{"text": 5}', 60).text, "5");
});

test("parseOutput: broken JSON or not an object → shown as text", () => {
    assert.equal(CM.parseOutput('{"text":', 60).text, '{"text":');
    assert.equal(CM.parseOutput('[1,2]', 60).text, "[1,2]");
});
