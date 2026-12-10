const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const READMES = ["README.md", "README.En.md", "README.Zh.md"];

// audit 3 R4#7: the READMEs (vi/en/zh) list every optional group and every shell shortcut
test("README: every optional package group is in the groups table", () => {
    const groups = [...fs.readFileSync(path.join(root, "packages/optional.txt"), "utf8").matchAll(/^## (\w+)/gm)].map(m => m[1]);
    for (const f of READMES) {
        const r = fs.readFileSync(path.join(root, f), "utf8");
        assert.deepEqual(groups.filter(g => !r.includes("| `" + g + "` |")), [], f);
    }
});

test("README: every key in niri/sell.kdl is in the shortcuts table (media keys as one row)", () => {
    const name = { Comma: ",", Slash: "/", Space: "Space", Return: "Return" };
    const keys = [...fs.readFileSync(path.join(root, "niri/sell.kdl"), "utf8").matchAll(/^\s+((?:[A-Za-z]+\+)*[A-Za-z0-9]+)\s+(?:allow-when-locked=true\s+)?\{/gm)]
        .map(m => m[1]).filter(k => !k.startsWith("XF86") && k !== "match")
        .map(k => k.split("+").map(p => name[p] ?? p).join("+"));
    for (const f of READMES) {
        const r = fs.readFileSync(path.join(root, f), "utf8");
        const table = r.split("\n").filter(l => l.startsWith("| ")).join("\n");
        assert.deepEqual(keys.filter(k => !new RegExp("(^\\| |[ /])" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "( |$|\\s*\\|)", "m").test(table)), [], f);
    }
});
