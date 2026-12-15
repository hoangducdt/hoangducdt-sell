// The documents come in three languages: X.md (Vietnamese, the source), X.En.md and X.Zh.md — every
// Markdown file at the repository root (except the ones listed in SINGLE) and every one in docs/.
// CLAUDE.md → "Ngôn ngữ": a change to one is made to all three in the same commit. This test catches
// the drift CI can see: a missing translation, a language switcher that does not point at all three,
// or a section / list / table / code block / link added to one version only.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const LANGS = [".md", ".En.md", ".Zh.md"];
// One language on purpose: the instructions for Claude, the changelog (Vietnamese), the credits (English).
const SINGLE = new Set(["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "CHANGELOG.md", "CREDITS.md"]);
const TRANSLATION = /\.(En|Zh)\.md$/;

// Anchors (#…) are translated with their heading, so only where a link goes is compared; a link to
// another translated document points at the same language (README.En.md → CONTRIBUTING.En.md).
const target = (href) => (href.startsWith("#") ? "#" : href.replace(/\.(En|Zh)\.md(?=$|#)/, ".md").replace(/#.*/, ""));

// HTML comments left out, read left to right as markdown does (one never closed runs to the end) — a
// scan, not a regex replace: a replace once can leave "<!--" formed by what it removed (CodeQL
// js/incomplete-multi-character-sanitization)
function stripComments(text) {
  let out = "", i = 0;
  for (;;) {
    const s = text.indexOf("<!--", i);
    if (s < 0) return out + text.slice(i);
    out += text.slice(i, s);
    const e = text.indexOf("-->", s + 4);
    if (e < 0) return out;
    i = e + 3;
  }
}

function shape(text) {
  const out = { headings: [], fences: 0, tableRows: 0, listItems: 0, links: [] };
  let inFence = false;
  for (const line of stripComments(text).split("\n")) {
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

// Problems of one document set {".md": text, ".En.md": text, ".Zh.md": text}; base is the path
// without ".md" (docs/1.1-core), the switcher links name the files beside it (1.1-core.En.md).
function problems(base, texts) {
  const errs = [];
  for (const l of LANGS) if (texts[l] === undefined) errs.push(`${base}${l} is missing`);
  if (errs.length) return errs;
  const name = path.basename(base);
  for (const l of LANGS) {
    const head = texts[l].split("\n").slice(0, 8).join("\n");
    for (const o of LANGS) if (!head.includes(`href="${name}${o}"`)) errs.push(`${base}${l}: the language switcher has no link to ${name}${o}`);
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

function sources() {
  const out = [];
  for (const f of fs.readdirSync(ROOT)) if (f.endsWith(".md") && !TRANSLATION.test(f) && !SINGLE.has(f)) out.push(f);
  (function walk(dir) {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith(".md") && !TRANSLATION.test(e.name)) out.push(rel);
    }
  })("docs");
  return out.map((f) => f.slice(0, -3)).sort();
}

const read = (f) => (fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), "utf8") : undefined);

test("every document has its three languages, with the same structure", () => {
  const bases = sources();
  for (const b of ["README", "CONTRIBUTING", "SECURITY", "ROADMAP", "docs/DONE"]) assert.ok(bases.includes(b), b);
  const errs = [];
  for (const base of bases) {
    const texts = {};
    for (const l of LANGS) texts[l] = read(base + l);
    errs.push(...problems(base, texts));
  }
  assert.deepStrictEqual(errs, []);
});

test("no translation without its Vietnamese source", () => {
  const bases = new Set(sources());
  const orphans = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? path.join(dir, e.name) : e.name;
      if (e.isDirectory()) { if (dir || e.name === "docs") walk(rel); }
      else if (TRANSLATION.test(e.name) && !bases.has(rel.replace(TRANSLATION, ""))) orphans.push(rel);
    }
  })("");
  assert.deepStrictEqual(orphans, []);
});

test("the check catches a translation left behind", () => {
  const sw = '<a href="D.md"></a> <a href="D.En.md"></a> <a href="D.Zh.md"></a>\n';
  const vi = sw + "# Tiêu đề\n\n## Cài\n\n- một\n- hai\n\n[xem](CONTRIBUTING.md#kiểm-tra)\n";
  const en = sw + "# Title\n\n## Install\n\n- one\n- two\n\n[see](CONTRIBUTING.En.md#checks)\n";
  assert.deepStrictEqual(problems("docs/D", { ".md": vi, ".En.md": en, ".Zh.md": en }), []);
  const viNew = vi + "\n## Gỡ\n\n- ba\n\n```sh\nx\n```\n\n| a |\n";
  const errs = problems("D", { ".md": viNew, ".En.md": en, ".Zh.md": en }).join("\n");
  for (const k of ["headings", "listItems", "fences", "tableRows"]) assert.match(errs, new RegExp(`D\\.En\\.md: ${k}`));
  assert.match(problems("D", { ".md": vi, ".En.md": en.replace("CONTRIBUTING.En.md", "SECURITY.En.md"), ".Zh.md": en }).join(), /links/);
  assert.match(problems("D", { ".md": vi, ".En.md": en }).join(), /D\.Zh\.md is missing/);
  assert.match(problems("D", { ".md": vi, ".En.md": en.replace('href="D.Zh.md"', ""), ".Zh.md": en }).join(), /no link to D\.Zh\.md/);
});

test("stripComments: comments out left to right; one never closed runs to the end; nothing re-formed is read as one", () => {
  assert.equal(stripComments("a<!-- x\n# h -->b"), "ab");
  assert.equal(stripComments("a<!-- open\n# h"), "a");
  assert.equal(stripComments("<!<!---->--"), "<!--", "the text left, not a comment the scan goes back into");
  assert.equal(stripComments("<!---->x<!-- y -->z"), "xz");
});

// audit 7 R4#F7: an English or Chinese document linked to the Vietnamese version of another translated
// one (CONTRIBUTING.En.md → docs/architecture.md). A link from X.En.md / X.Zh.md to a translated document
// names that document's same language (the language switcher, its first lines, excepted)
function wrongLanguageLinks(file, text, bases) {
  const lang = (TRANSLATION.exec(file) || [])[1];
  if (!lang) return [];
  const errs = [], dir = path.dirname(file);
  const body = stripComments(text).split("\n").slice(8).join("\n").replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  for (const m of body.matchAll(/\]\(([^)\s#]+\.md)(#[^)\s]*)?\)|href="([^"#]+\.md)(#[^"]*)?"/g)) {
    const href = m[1] || m[3];
    if (/^[a-z]+:/i.test(href)) continue;
    const to = path.normalize(path.join(dir, href));
    const base = to.replace(/\.(En|Zh)\.md$/, "").replace(/\.md$/, "");
    if (!bases.has(base)) continue;
    if (!to.endsWith(`.${lang}.md`)) errs.push(`${file}: ${href} (→ ${base}.${lang}.md)`);
  }
  return errs;
}

test("a translation links to the same language of another translated document (audit 7 R4#F7)", () => {
  const bases = new Set(sources()), errs = [];
  for (const b of bases) for (const l of [".En.md", ".Zh.md"]) { const t = read(b + l); if (t !== undefined) errs.push(...wrongLanguageLinks(b + l, t, bases)); }
  assert.deepStrictEqual(errs, []);
  // (the check itself: a wrong one is found, a right one, an outside link and an anchor are not)
  assert.deepStrictEqual(wrongLanguageLinks("docs/x.En.md", "\n\n\n\n\n\n\n\n[a](architecture.md) [b](architecture.En.md#x) [c](https://e.org/a.md) [d](#y)\n", new Set(["docs/architecture"])),
    ["docs/x.En.md: architecture.md (→ docs/architecture.En.md)"]);
});
