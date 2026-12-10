const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// Quickshell's IconImage asks for the icon at sourceSize = its own size. Created with no size yet
// (anchors.fill, a Layout cell sized later), the first request is for size 0: the icon provider then
// draws an SVG icon at a huge size (≥ 4096 px: slow, big) and qtsvg drops its blur filters with
// "qt.svg.draw: The requested buffer size is too big" (4.26). So an IconImage has a size from the start:
// implicitSize (a constant or a value known at creation, not the parent's size), never anchors.fill.
// The body of `IconImage {…}`: from its brace to the matching one.
function blocks(text) {
    const out = [], re = /\bIconImage\s*\{/g; let m;
    while ((m = re.exec(text))) {
        let depth = 0, i = m.index + m[0].length - 1;
        for (; i < text.length; i++) { if (text[i] === "{") depth++; else if (text[i] === "}" && --depth === 0) break; }
        out.push({ at: text.slice(0, m.index).split("\n").length, body: text.slice(m.index + m[0].length, i) });
    }
    return out;
}
const problem = body => !/\bimplicitSize\s*:/.test(body) ? "no implicitSize"
    : /\banchors\.fill\s*:/.test(body) ? "anchors.fill"
    : /\bimplicitSize\s*:[^;\n]*\bparent\./.test(body) ? "implicitSize from the parent's size" : "";

test("IconImage helper: finds the blocks and flags a size that is 0 at creation", () => {
    const b = blocks("Item {\n  IconImage { anchors.fill: parent; source: x }\n  IconImage { implicitSize: 24; source: y }\n"
        + "  IconImage {\n    implicitSize: parent.height - 12\n  }\n}");
    assert.deepEqual(b.map(x => [x.at, problem(x.body)]),
        [[2, "no implicitSize"], [3, ""], [4, "implicitSize from the parent's size"]]);
    assert.equal(problem("implicitSize: 22; anchors.fill: parent"), "anchors.fill");
});

test("every IconImage has a size when it is created (no 0-size first load: 4.26)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml")) for (const b of blocks(fs.readFileSync(p, "utf8"))) {
            const why = problem(b.body); if (why) bad.push(`${path.relative(root, p)}:${b.at} ${why}`);
        } } };
    walk(root);
    assert.deepEqual(bad, []);
});

// audit 6 R5#P5: an Image without sourceSize decodes the whole file (an 8K wallpaper, a 3000 px album
// cover) for a small item. Each Image sets sourceSize, or says in a "// full size:" comment why not
// (the colour picker samples real pixels; a QR code must stay sharp).
function imageBlocks(text) {
    const out = [], re = /(^|[^A-Za-z.])Image\s*\{/g; let m;
    while ((m = re.exec(text))) {
        let depth = 0, i = text.indexOf("{", m.index);
        for (; i < text.length; i++) { if (text[i] === "{") depth++; else if (text[i] === "}" && --depth === 0) break; }
        out.push({ at: text.slice(0, m.index + m[1].length).split("\n").length, body: text.slice(m.index, i) });
    }
    return out;
}
test("every Image has a sourceSize (or says why it needs the full file)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml")) for (const b of imageBlocks(fs.readFileSync(p, "utf8")))
            if (!/\bsourceSize\b/.test(b.body) && !/\/\/ full size:/.test(b.body)) bad.push(`${path.relative(root, p)}:${b.at}`);
        } };
    walk(root);
    assert.deepEqual(bad, []);
});
