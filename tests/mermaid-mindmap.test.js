// GitHub renders ```mermaid mindmap blocks; inside a mindmap, ( ) [ ] { } in a
// node's text start a node-shape and break the whole diagram ("Parse error …
// got 'SPACELIST'"). Only the root line may use a shape.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const files = execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
  .split("\n").filter(Boolean);

test("mermaid mindmap node text has no shape brackets", () => {
  const bad = [];
  for (const f of files) {
    const lines = fs.readFileSync(path.join(root, f), "utf8").split("\n");
    let inMermaid = false, inMindmap = false;
    lines.forEach((l, i) => {
      if (l.startsWith("```mermaid")) { inMermaid = true; inMindmap = false; return; }
      if (l.startsWith("```")) { inMermaid = inMindmap = false; return; }
      if (inMermaid && l.trim() === "mindmap") { inMindmap = true; return; }
      if (inMindmap && !/^\s*root\(\(/.test(l) && /[()[\]{}]/.test(l)) bad.push(`${f}:${i + 1}: ${l.trim()}`);
    });
  }
  assert.deepStrictEqual(bad, []);
});
