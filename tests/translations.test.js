// The user-facing documents at the repository root come in three languages: X.md (Vietnamese, the
// source), X.En.md and X.Zh.md. CLAUDE.md → "Ngôn ngữ": a change to one is made to all three in the
// same commit. This test catches the drift CI can see: a missing translation, a language switcher
// that does not point at all three, or a section / list / table / code block / link added to one
// version only.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const LANGS = [".md", ".En.md", ".Zh.md"];

// Anchors (#…) are translated with their heading, so only where a link goes is compared; a link to
// another translated document points at the same language (README.En.md → CONTRIBUTING.En.md).
const target = (href) => (href.startsWith("#") ? "#" : href.replace(/\.(En|Zh)\.md(?=$|#)/, ".md").replace(/#.*/, ""));

function shape(text) {
  const out = { headings: [], fences: 0, tableRows: 0, listItems: 0, links: [] };
  let inFence = false;
  for (const line of text.replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    if (/^\s*```/.test(line)) { inFence = !inFence; out.fences++; continue; }
    if (inFence) continue;
    const h = line.match(/^(#{1,6}) /);
    if (h) out.headings.push(h[1].length);
    if (/^\s*\|/.test(line)) out.tableRows++;
    if (/^\s*([-*+]|\d+\.) /.test(line)) out.listItems++;
    for (const m of line.matchAll(/\]\(([^)\s]+)|href="([^"]+)"/g)) out.links.push(target(m[1] || m[2]));
  }
  return out;
}

// Problems of one document set {".md": text, ".En.md": text, ".Zh.md": text} named base.
function problems(base, texts) {
  const errs = [];
  for (const l of LANGS) if (texts[l] === undefined) errs.push(`${base}${l} is missing`);
  if (errs.length) return errs;
  for (const l of LANGS) {
    const head = texts[l].split("\n").slice(0, 8).join("\n");
    for (const o of LANGS) if (!head.includes(`href="${base}${o}"`)) errs.push(`${base}${l}: the language switcher has no link to ${base}${o}`);
  }
  const src = shape(texts[".md"]);
  for (const l of LANGS.slice(1)) {
    const tr = shape(texts[l]);
    for (const k of Object.keys(src)) {
      if (JSON.stringify(src[k]) !== JSON.stringify(tr[k])) errs.push(`${base}${l}: ${k} differ from ${base}.md (${JSON.stringify(src[k])} ≠ ${JSON.stringify(tr[k])})`);
    }
  }
  return errs;
}

const sets = [...new Set(fs.readdirSync(ROOT).filter((f) => /\.(En|Zh)\.md$/.test(f)).map((f) => f.replace(/\.(En|Zh)\.md$/, "")))];

test("the root documents come in three languages", () => {
  assert.ok(sets.length >= 3, `found ${sets.join(", ")}`);
  for (const base of ["README", "CONTRIBUTING", "SECURITY"]) assert.ok(sets.includes(base), base);
});

for (const base of sets) {
  test(`${base}: the three languages have the same structure`, () => {
    const texts = {};
    for (const l of LANGS) {
      const f = path.join(ROOT, base + l);
      if (fs.existsSync(f)) texts[l] = fs.readFileSync(f, "utf8");
    }
    assert.deepStrictEqual(problems(base, texts), []);
  });
}

test("the check catches a translation left behind", () => {
  const sw = '<a href="D.md"></a> <a href="D.En.md"></a> <a href="D.Zh.md"></a>\n';
  const vi = sw + "# Tiêu đề\n\n## Cài\n\n- một\n- hai\n\n[xem](CONTRIBUTING.md#kiểm-tra)\n";
  const en = sw + "# Title\n\n## Install\n\n- one\n- two\n\n[see](CONTRIBUTING.En.md#checks)\n";
  assert.deepStrictEqual(problems("D", { ".md": vi, ".En.md": en, ".Zh.md": en }), []);
  const viNew = vi + "\n## Gỡ\n\n- ba\n\n```sh\nx\n```\n\n| a |\n";
  const errs = problems("D", { ".md": viNew, ".En.md": en, ".Zh.md": en }).join("\n");
  for (const k of ["headings", "listItems", "fences", "tableRows"]) assert.match(errs, new RegExp(`D\\.En\\.md: ${k}`));
  assert.match(problems("D", { ".md": vi, ".En.md": en.replace("CONTRIBUTING.En.md", "SECURITY.En.md"), ".Zh.md": en }).join(), /links/);
  assert.match(problems("D", { ".md": vi, ".En.md": en }).join(), /D\.Zh\.md is missing/);
  assert.match(problems("D", { ".md": vi, ".En.md": en.replace('href="D.Zh.md"', ""), ".Zh.md": en }).join(), /no link to D\.Zh\.md/);
});
