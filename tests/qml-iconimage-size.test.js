const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

const Q = require("./lib/qmlblocks.js");
const blocks = text => Q.blocks(text, "IconImage").map(b => ({ at: b.line, body: text.slice(b.brace + 1, b.end - 1) }));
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

const FULL_SIZE = {
    "components/WindowShot.qml": "the picture is taken at the size it is shown at",
    "modules/apps/view/PictureView.qml": "a viewer zooms into the picture's own pixels",
    "modules/annotate/Annotate.qml": "the picture is cropped and saved at its own resolution",
    "modules/colorpick/ColorPickOverlay.qml": "the picker samples the screenshot's real pixels",
    "modules/ocrtranslate/OcrTranslateOverlay.qml": "the screen frozen at its own resolution, shown 1:1",
    "modules/magnifier/MagnifierOverlay.qml": "the picture is mapped pixel for pixel from its own size",
    "modules/quickactions/CodeAction.qml": "the code is drawn pixel for pixel",
    "modules/switcher/SwitcherCard.qml": "a grabbed picture, made at the switcher's size already",
};
const imageBlocks = text => Q.blocks(text, "Image").map(b => ({ at: b.line, body: b.body }));
test("every Image has a sourceSize (or a reason in FULL_SIZE)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml")) for (const b of imageBlocks(fs.readFileSync(p, "utf8")))
            if (!/\bsourceSize\b/.test(b.body) && !(path.relative(root, p) in FULL_SIZE)) bad.push(`${path.relative(root, p)}:${b.at}`);
        } };
    walk(root);
    assert.deepEqual(bad, []);
});
