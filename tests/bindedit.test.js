const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/binds.js");
const E = require("../lib/bindedit.js");
const K = require("../lib/kdl.js");

const SELL = `binds {
    Mod+Space hotkey-overlay-title="Trình mở ứng dụng" { spawn "qs" "-c" "hoangducdt" "ipc" "call" "launcher" "toggle"; }
    Mod+V { spawn "qs" "-c" "hoangducdt" "ipc" "call" "clipboard" "toggle"; }
}`;
const USER = `binds {
    Mod+T { spawn "kitty"; }
}`;

test("shellBinds with keys: a remapped bind gets its new key, \"\" turns it off", () => {
    const r = B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": "Mod+D", "Mod+V": "" } });
    assert.match(r.text, /^\s+Mod\+D hotkey-overlay-title="Trình mở ứng dụng" \{ spawn "qs"/m);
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
        assert.match(r.text, /^\s+Mod\+Space hotkey-overlay-title="Trình mở ứng dụng"/m, JSON.stringify(k));
        assert.equal(r.text.split("\n").filter(l => /^\s+Mod\+/.test(l)).length, 2, JSON.stringify(k));
        assert.ok(r.invalid.includes("Mod+Space"), JSON.stringify(k));
    }
    assert.deepEqual(B.shellBinds(SELL, USER, K.parse, { keys: { "Mod+Space": "Mod+Ctrl+XF86AudioMute" } }).applied, ["Mod+Ctrl+XF86AudioMute", "Mod+V"]);
});

test("bodies: niri actions with their argument, shell calls, apps and commands, quoted for KDL (6.165.11)", () => {
    assert.equal(E.niriBody("close-window"), "close-window");
    assert.equal(E.niriBody("focus-workspace", "3"), "focus-workspace 3");
    assert.equal(E.niriBody("focus-workspace", 'my "chat"'), 'focus-workspace "my \\"chat\\""');
    assert.equal(E.niriBody("set-column-width", "+10%"), 'set-column-width "+10%"');
    for (const [n, a] of [["focus-workspace", ""], ["set-column-width", "wide"], ["x; } binds {", ""], ["", ""]]) assert.equal(E.niriBody(n, a), "");
    assert.equal(E.shellBody("audio up"), 'spawn "qs" "-c" "hoangducdt" "ipc" "call" "audio" "up"');
    assert.equal(E.argvBody(["app", "--name", "a b\\"]), 'spawn "app" "--name" "a b\\\\"');
    assert.equal(E.commandBody(" echo \"hi\"\n"), 'spawn-sh "echo \\"hi\\""');
    assert.equal(E.commandBody("  "), "");
});

test("addBind goes into the user's binds block, or makes one; what comes out is read back (6.165.11)", () => {
    const line = E.bindLine("Mod+G", E.commandBody("kitty -e btop"), "Btop");
    assert.equal(line, 'Mod+G repeat=false hotkey-overlay-title="Btop" { spawn-sh "kitty -e btop"; }');
    assert.equal(E.bindLine("Mod+F9", E.shellBody("audio up"), ""), 'Mod+F9 { ' + E.shellBody("audio up") + "; }");
    const t = E.addBind(USER, line, K), b = B.listBinds(t, K.parse);
    assert.deepEqual(b.map(x => x.key), ["Mod+T", "Mod+G"]);
    assert.deepEqual([b[1].title, b[1].action], ["Btop", "spawn-sh kitty -e btop"]);
    assert.deepEqual(B.listBinds(E.addBind("layout {}\n", line, K), K.parse).map(x => x.key), ["Mod+G"]);
    assert.equal(E.bindLine("Mod+", "close-window", ""), "");
    assert.equal(E.addBind(USER, "", K), null);
});

test("removeBind takes out that bind only, with its line; stale positions are refused (6.165.11)", () => {
    const t = 'binds {\n    Mod+T { spawn "a"; } // term\n    // keep\n    Mod+Q { close-window; }\n    Mod+1 { focus-workspace 1; }; Mod+2 { focus-workspace 2; }\n}\n';
    const at = k => B.listBinds(t, K.parse).find(x => x.key === k);
    assert.equal(E.removeBind(t, at("Mod+T")), t.replace('    Mod+T { spawn "a"; } // term\n', ""));
    assert.deepEqual(B.listBinds(E.removeBind(t, at("Mod+1")), K.parse).map(x => x.key), ["Mod+T", "Mod+Q", "Mod+2"]);
    assert.equal(E.removeBind("\n" + t, at("Mod+Q")), null);
    assert.equal(E.removeBind(t, undefined), null);
});

test("new binds go to the file that already holds most of them (6.165.11)", () => {
    assert.equal(E.homeFile([{ file: "f1" }, { file: "f2" }, { file: "f2" }], ["f0", "f1", "f2"]), "f2");
    assert.equal(E.homeFile([], ["f0", "f1"]), "f0");
});

test("every niri action offered makes a line niri accepts (audit 12 R1#10)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const value = { workspace: "1", size: "+10%", layout: "" }, keys = Object.keys(B.NIRI);
    const lines = keys.map((a, i) => { const body = E.niriBody(a, value[E.ARG[a]]); assert.ok(body, a); return "    " + E.bindLine(["Mod", "Mod+Shift", "Mod+Ctrl", "Mod+Alt"][i >> 4] + "+" + "ABCDEFGHIJKLMNOP"[i % 16], body, ""); });
    assert.equal(E.niriBody("switch-layout", ""), 'switch-layout "next"');
    assert.equal(E.niriBody("switch-layout", "prev"), 'switch-layout "prev"');
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hd-binds-")), "b.kdl");
    fs.writeFileSync(f, "binds {\n" + lines.join("\n") + "\n}\n");
    const v = spawnSync("niri", ["validate", "-c", f], { encoding: "utf8" });
    fs.rmSync(path.dirname(f), { recursive: true });
    if (!v.error) assert.equal(v.status, 0, v.stderr);
});
