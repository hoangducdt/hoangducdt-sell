const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../lib/kdl.js");

const src = `// header
input {
    keyboard {
        xkb {
            //layout "us" // commented
        }
        numlock // Enable numlock
    }
    touchpad {
        tap
        natural-scroll // natural
    }
    focus-follows-mouse max-scroll-amount="0%"
}
layout {
    gaps 16 // Gap
    center-focused-column "never"
    preset-column-widths {
        proportion 0.33333
        proportion 0.5
    }
    struts {}
}
/-disabled { a }
`;

test("parse: tree, args, props, commented lines ignored", () => {
    const t = K.parse(src);
    assert.deepEqual(t.map(n => n.name), ["input", "layout"]);
    const input = t[0];
    assert.deepEqual(input.children.map(n => n.name), ["keyboard", "touchpad", "focus-follows-mouse"]);
    assert.deepEqual(input.children[0].children[0].children, []);          // xkb: only a comment
    assert.deepEqual(input.children[2].props, { "max-scroll-amount": '"0%"' });
    const layout = t[1];
    assert.deepEqual(layout.children[0].args, ["16"]);
    assert.deepEqual(layout.children[1].args, ['"never"']);
    assert.equal(layout.children[2].children.length, 2);
    assert.deepEqual(layout.children[3].children, []);
});

test("find by path (duplicates by index)", () => {
    const t = K.parse(src);
    assert.equal(K.find(t, ["layout", "preset-column-widths", ["proportion", 1]]).args[0], "0.5");
    assert.equal(K.find(t, ["input", "touchpad", "tap"]).name, "tap");
    assert.equal(K.find(t, ["input", "nope"]), null);
});

test("setValue keeps name, block and trailing comment", () => {
    const out = K.setValue(src, ["layout", "gaps"], "24");
    assert.match(out, /\n    gaps 24 \/\/ Gap\n/);
    const out2 = K.setValue(src, ["input", "touchpad", "natural-scroll"], "");
    assert.match(out2, /\n        natural-scroll \/\/ natural\n/);
    const out3 = K.setValue(src, ["layout", "center-focused-column"], '"always"');
    assert.match(out3, /center-focused-column "always"\n/);
    assert.equal(K.parse(out).length, 2);
});

test("remove deletes the whole node lines, block included", () => {
    const out = K.remove(src, ["input", "touchpad", "tap"]);
    assert.doesNotMatch(out, /\btap\b/);
    assert.match(out, /touchpad \{\n        natural-scroll/);
    const out2 = K.remove(src, ["layout", "preset-column-widths"]);
    assert.doesNotMatch(out2, /proportion/);
    assert.match(out2, /center-focused-column "never"\n    struts \{\}/);
});

test("add inserts before the parent's closing brace with matching indent", () => {
    const out = K.add(src, ["input", "touchpad"], "dwt");
    assert.match(out, /natural-scroll \/\/ natural\n        dwt\n    \}/);
    const out2 = K.add(src, ["layout", "struts"], "left 8");
    assert.match(out2, /struts \{\n        left 8\n    \}/);
    const out3 = K.add(src, ["input", "keyboard", "xkb"], 'layout "us,vn"');
    assert.equal(K.find(K.parse(out3), ["input", "keyboard", "xkb", "layout"]).args[0], '"us,vn"');
});

test("valueText renders args and props for editing", () => {
    const t = K.parse(src);
    assert.equal(K.valueText(K.find(t, ["input", "focus-follows-mouse"])), 'max-scroll-amount="0%"');
    assert.equal(K.valueText(K.find(t, ["layout", "gaps"])), "16");
});

test("review: setValue on a node right before } and CRLF remove", () => {
    assert.equal(K.setValue("a { b}\n", ["a", "b"], "5"), "a { b 5}\n");
    const crlf = "a {\r\n  b 1\r\n  c 2\r\n}\r\n";
    assert.equal(K.remove(crlf, ["a", "b"]), "a {\r\n  c 2\r\n}\r\n");
});

test("KDL as niri reads it: nested block comments, multi-line \"\"\" strings, #\"raw\"# strings with spaces (audit 3 R1#10)", () => {
    const K = require("../lib/kdl.js");
    let t = K.parse('/* a /* nested */ still comment */\nreal 1\n');
    assert.deepEqual(t.map(n => n.name), ["real"]);
    t = K.parse('a """\n  line one\n  line two\n  """ b\nnext\n');
    assert.deepEqual(t.map(n => n.name), ["a", "next"]);
    assert.equal(t[0].args.length, 2);
    assert.equal(t[0].args[1], "b");
    t = K.parse('spawn-sh #"echo a b"# x\nnext\n');
    assert.deepEqual(t[0].args, ['#"echo a b"#', "x"]);
    t = K.parse('k ##"say "hi" there"## z\n');
    assert.deepEqual(t[0].args, ['##"say "hi" there"##', "z"]);
});
