// audit 4 R2#9: a plain Qt `Text {}` defaults to AutoText — a string that looks like HTML is rendered,
// and an <img src="http://…"> in it is fetched (a tooltip, a label from a downloaded schema, a monitor
// name). Every raw Text in the repo states its textFormat (StyledText already defaults to PlainText);
// TextEdit defaults to PlainText in Qt 6.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..");

test("every raw Text {} sets textFormat", () => {
    const files = execFileSync("git", ["ls-files", "*.qml"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
    const bad = [];
    for (const f of files) {
        const s = fs.readFileSync(path.join(root, f), "utf8"), re = /(^|[\s;{])Text\s*\{/g;
        let m;
        while ((m = re.exec(s))) {
            const i = s.indexOf("{", m.index + m[1].length);
            let depth = 0, j = i, own = "";
            for (; j < s.length; j++) {
                const c = s[j];
                if (c === "{") depth++;
                if (depth === 1) own += c;
                if (c === "}" && --depth === 0) break;
            }
            if (!/textFormat\s*:/.test(own)) bad.push(f + ":" + s.slice(0, m.index).split("\n").length);
        }
    }
    assert.deepEqual(bad, []);
});

// audit 4 R3#L4: on a narrow bar the centre group was pushed against the start group and drawn over
// the end group (checked in a nested niri at 534 px logical: overlap before, hidden after)
test("bar: the centre group is left out when it doesn't fit between the start and end groups", () => {
    const s = fs.readFileSync(path.join(root, "modules/bar/BarContent.qml"), "utf8");
    assert.match(s, /readonly property bool fits: hi - lo >= len\s+opacity: fits \? 1 : 0\s+enabled: fits/);
});
