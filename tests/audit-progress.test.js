// An audit's progress table (docs/6.159.10-onedrive-audit*.md, docs/6.160.8-gdrive-audit*.md: "Tiến độ") tells the truth: each row's
// "fixed / total" is the count of [x] / all finding lines in its sub-item file, in each language; "done" only
// when all are fixed; a sub-item file says done only then (6.159.10.1 was once marked done with two left).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const docs = path.join(__dirname, "..", "docs");
const DONE = { "": "Xong", ".En": "Done", ".Zh": "已完成" };
const SUBDONE = { "": "[x] Đã xong", ".En": "[x] Done", ".Zh": "[x] 已完成" };

function count(file) {
    const s = fs.readFileSync(path.join(docs, file), "utf8");
    return { x: (s.match(/^- \[x\] \*\*/gm) || []).length, open: (s.match(/^- \[ \] \*\*/gm) || []).length, text: s };
}

for (const [num0, name] of [["6.159.10", "onedrive-audit"], ["6.160.8", "gdrive-audit"]]) {
    const esc = num0.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    for (const lang of ["", ".En", ".Zh"]) {
        test(`audit progress ${num0}${lang}: the table matches the sub-item files`, () => {
            const s = fs.readFileSync(path.join(docs, `${num0}-${name}${lang}.md`), "utf8");
            const rows = [...s.matchAll(new RegExp(`^\\| \\[\`(${esc}\\.[\\d.]+)\`\\]\\(([^)]+)\\) \\| [^|]+ \\| (\\d+) / (\\d+) \\| ([^|]+) \\|$`, "gm"))];
            const files = fs.readdirSync(docs).filter(f => new RegExp(`^${esc}\\.[\\d.]+-.*\\.md$`).test(f) && f.endsWith(`${lang}.md`) &&
                                                         (lang || !/\.(En|Zh)\.md$/.test(f)));
            assert.equal(rows.length, files.length, "one row per sub-item file");
            let X = 0, N = 0;
            for (const [, num, link, x, n, status] of rows) {
                assert.ok(link.startsWith(num + "-") && link.endsWith(`${lang}.md`) && files.includes(link), `${num}: ${link}`);
                const c = count(link);
                assert.deepEqual([Number(x), Number(n)], [c.x, c.x + c.open], `${num}: fixed / total`);
                assert.equal(status.trim() === DONE[lang], c.open === 0, `${num}: "${status.trim()}" with ${c.open} left`);
                assert.equal(c.text.includes(SUBDONE[lang]), c.open === 0, `${link}: its status says done only when all are fixed`);
                X += c.x; N += c.x + c.open;
            }
            assert.match(s, new RegExp(`^\\| \\*\\*[^*]+\\*\\* \\| \\| ${X} / ${N} \\| \\|$`, "m"), "total");
        });
    }
}
