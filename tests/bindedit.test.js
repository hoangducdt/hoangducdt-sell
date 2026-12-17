// 6.53: changing / turning off the shell's own shortcuts from Settings (shortcuts.keys), with
// conflicts caught before anything is written, and a key press turned into niri's key name.
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/binds.js");
const E = require("../lib/bindedit.js");
const K = require("../lib/kdl.js");

const SELL = `binds {
    Mod+Space hotkey-overlay-title="Launcher" { spawn "qs" "-c" "hoangducdt" "ipc" "call" "launcher" "toggle"; }
    Mod+V { spawn "qs" "-c" "hoangducdt" "ipc" "call" "clipboard" "toggle"; }
}`;
const USER = `binds {
    Mod+T { spawn "kitty"; }
}`;

test("shellBinds with keys: a remapped bind gets its new key, \"\" turns it off", () => {
    const r = B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": "Mod+D", "Mod+V": "" } });
    assert.match(r.text, /^\s+Mod\+D hotkey-overlay-title="Launcher" \{ spawn "qs"/m);
    assert.doesNotMatch(r.text, /Mod\+Space|Mod\+V /);
    assert.deepEqual(r.applied, ["Mod+D"]);
    assert.deepEqual(r.disabled, ["Mod+V"]);
});

test("a remapped key the user already bound is skipped like any other", () => {
    const r = B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": "Super+t" } });
    assert.deepEqual(r.skipped.map(s => s.key), ["Super+t"]);
});

test("valid: modifiers known, one key, no spaces", () => {
    for (const k of ["Mod+D", "Mod+Shift+Return", "Ctrl+Alt+Delete", "XF86AudioMute", "Super+bracketleft"]) assert.equal(E.valid(k), true, k);
    for (const k of ["", "Mod+", "Mod+Shift", "Mod+A B", "Hyper+A", "Mod++"]) assert.equal(E.valid(k), false, k);
});

test("conflict: another shell key (after remaps) or a user key; its own key is no conflict", () => {
    const sell = B.listBinds(SELL, K.parse), user = B.listBinds(USER, K.parse);
    assert.deepEqual(E.conflict("mod+v", "Mod+Space", sell, user, {}), { who: "shell", key: "Mod+V", action: "clipboard toggle" });
    assert.deepEqual(E.conflict("Super+T", "Mod+Space", sell, user, {}), { who: "user", key: "Mod+T", action: "spawn kitty" });
    assert.equal(E.conflict("Mod+Space", "Mod+Space", sell, user, {}), null);
    assert.equal(E.conflict("Mod+V", "Mod+Space", sell, user, { "Mod+V": "" }), null, "Mod+V is off");
    assert.deepEqual(E.conflict("Mod+X", "Mod+Space", sell, user, { "Mod+V": "Mod+X" }).key, "Mod+X");
});

test("fromEvent: Qt key + modifiers → niri's key name; a lone modifier → \"\"", () => {
    const M = { shift: 0x02000000, ctrl: 0x04000000, alt: 0x08000000, meta: 0x10000000 };
    assert.equal(E.fromEvent(0x44, M.meta), "Mod+D");
    assert.equal(E.fromEvent(0x44, M.meta | M.shift), "Mod+Shift+D");
    assert.equal(E.fromEvent(0x01000004, M.ctrl | M.alt), "Ctrl+Alt+Return");
    assert.equal(E.fromEvent(0x01000012, M.meta), "Mod+Left");
    assert.equal(E.fromEvent(0x01000031, 0), "F2");
    assert.equal(E.fromEvent(0x2c, M.meta), "Mod+comma");
    assert.equal(E.fromEvent(0x31, M.meta), "Mod+1");
    assert.equal(E.fromEvent(0x01000020, M.shift), "");
    assert.equal(E.fromEvent(0x01000022, M.meta), "");
});

test("checkArgv: niri validate on a temp config holding only this key (a well formed key only)", () => {
    const a = E.checkArgv("Mod+D");
    assert.equal(a[0], "sh");
    assert.equal(a[a.length - 1], "Mod+D");
    assert.match(a[2], /niri validate -c "\$f"/);
    assert.match(a[2], /rm -f/);
    assert.equal(E.checkArgv("Mod+D; rm -rf ~"), null);
});

test("6.53.1 rekey: the user's bind gets a new key in its own file; the rest untouched", () => {
    const text = "// mine\nbinds {\n    Mod+T hotkey-overlay-title=\"Terminal\" { spawn \"kitty\"; }\n    Mod+E { spawn \"nautilus\"; }\n}\n";
    const b = B.listBinds(text, K.parse).find(x => x.key === "Mod+E");
    assert.equal(text.slice(b.start, b.start + 5), "Mod+E");
    assert.equal(E.rekey(text, b, "Mod+Shift+E"), text.replace("Mod+E {", "Mod+Shift+E {"));
    assert.equal(E.rekey(text.replace("Mod+E", "Mod+R"), b, "Mod+X"), null, "the file changed under it");
    assert.equal(E.rekey(text, b, "Mod+X; spawn"), null);
});

// Audit 10 R2#2: shortcuts.keys went into sell-binds.kdl as written — a value (a preset, `config set`)
// with `{ … }`, a newline, `=` added a bind of its own (`spawn` anything, allow-when-locked) that niri
// takes as valid. A new key that is not one key name is dropped: the bind keeps its own key.
test("shellBinds bỏ khoá mới có `{ } ; \" =` hoặc xuống dòng", () => {
    const evil = [
        'Mod+Space { spawn "sh" "-c" "echo injected"; }\n    Mod+Alt+Shift+F11',
        "Mod+Alt+Shift+F11 allow-when-locked=true",
        'Mod+X { spawn "x"; }',
        "Mod+X;", "Mod+X\nMod+Y", 'Mod+"X"', "Mod+X /* c */", "Mod+X Mod+Y",
    ];
    for (const k of evil) {
        const r = B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": k } });
        assert.doesNotMatch(r.text, /injected|allow-when-locked|spawn "x"/, JSON.stringify(k));
        assert.match(r.text, /^\s+Mod\+Space hotkey-overlay-title="Launcher"/m, JSON.stringify(k));
        assert.equal(r.text.split("\n").filter(l => /^\s+Mod\+/.test(l)).length, 2, JSON.stringify(k));
        assert.ok(r.invalid.includes("Mod+Space"), JSON.stringify(k));
    }
    // a well formed key still applies
    assert.deepEqual(B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": "Mod+Ctrl+XF86AudioMute" } }).applied, ["Mod+Ctrl+XF86AudioMute", "Mod+V"]);
});
