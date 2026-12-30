const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/appcfg.js");

test("kitty: active options, comment toggle, edit, add", () => {
    const src = "# Kitty\nfont_family JetBrains Mono\n#font_size 12\nbackground_opacity 0.75\n\n";
    assert.deepEqual(C.kitty.entries(src).map(e => [e.line, e.key, e.value, e.enabled]),
        [[1, "font_family", "JetBrains Mono", true], [2, "font_size", "12", false], [3, "background_opacity", "0.75", true]]);
    assert.equal(C.kitty.setValue(src, 3, "0.9").split("\n")[3], "background_opacity 0.9");
    assert.equal(C.kitty.setEnabled(src, 2, true).split("\n")[2], "font_size 12");
    assert.equal(C.kitty.setEnabled(src, 1, false).split("\n")[1], "# font_family JetBrains Mono");
    assert.match(C.kitty.add(src, "cursor_shape", "beam"), /\ncursor_shape beam\n$/);
    assert.doesNotMatch(C.kitty.remove(src, 3), /background_opacity/);
});

test("toml: keys per section, multi-line strings skipped, edit/remove/add", () => {
    const src = 'format = """\n[](red)\\\n$os\n"""\nadd_newline = false\n\n[os]\ndisabled = false\nstyle = "bg:red"\n\n[username]\nshow_always = true\n';
    const e = C.toml.entries(src);
    assert.deepEqual(e.map(x => [x.section, x.key, x.line, x.end]), [["", "format", 0, 3], ["", "add_newline", 4, 4], ["os", "disabled", 7, 7], ["os", "style", 8, 8], ["username", "show_always", 11, 11]]);
    assert.deepEqual(C.toml.sections(src), ["", "os", "username"]);
    assert.equal(C.toml.setValue(src, 4, "true").split("\n")[4], "add_newline = true");
    assert.match(C.toml.setValue(src, 0, '"$all"'), /^format = "\$all"\nadd_newline/);
    assert.match(C.toml.add(src, "os", "format", '"[$symbol]"'), /style = "bg:red"\nformat = "\[\$symbol\]"\n\n\[username\]/);
    assert.match(C.toml.add(src, "git_branch", "symbol", '"x"'), /\n\[git_branch\]\nsymbol = "x"\n$/);
    assert.doesNotMatch(C.toml.remove(src, 7), /disabled/);
});

test("fish: abbr / alias / set -gx lines", () => {
    const src = "if status is-interactive\n    set -gx EDITOR micro\n    abbr -a gs git status\nend\nalias ll 'ls -la'\nalias la=\"ls -A\"\n";
    assert.deepEqual(C.fish.entries(src).map(e => [e.line, e.kind, e.name, e.value]), [
        [1, "set", "EDITOR", "micro"], [2, "abbr", "gs", "git status"], [4, "alias", "ll", "'ls -la'"], [5, "alias", "la", '"ls -A"']]);
    assert.equal(C.fish.setValue(src, 1, "nvim").split("\n")[1], "    set -gx EDITOR nvim");
    assert.equal(C.fish.setValue(src, 5, '"ls -AF"').split("\n")[5], 'alias la "ls -AF"');
    assert.match(C.fish.add(src, "abbr", "gc", "git commit"), /\nabbr -a gc git commit\n$/);
    assert.doesNotMatch(C.fish.remove(src, 2), /abbr/);
});

test("review: fish continuation lines are not editable entries", () => {
    const src = "set -gx FOO a \\\n    b\nset -gx BAR c\n";
    assert.deepEqual(C.fish.entries(src).map(e => e.name), ["BAR"]);
});

test("review: toml [[array]] headers and multi-line arrays", () => {
    const src = "[[x]]\na = 1\n[y]\nb = [\n  1,\n  2,\n]\nc = 3\n";
    const e = C.toml.entries(src);
    assert.deepEqual(e.map(k => [k.section, k.key, k.line, k.end]), [["[[x]]", "a", 1, 1], ["y", "b", 3, 6], ["y", "c", 7, 7]]);
    assert.equal(C.toml.add(src, "", "z", "1"), "z = 1\n" + src);
    assert.doesNotMatch(C.toml.remove(src, 3), /1,|2,/);
});

test("app-cfg-write.sh --expect: writes only over the content the writer read (two writers never lose an edit) (audit R1#13)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const crypto = require("node:crypto");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-acw-"));
    try {
        const cfg = path.join(d, "cfg"); fs.mkdirSync(path.join(cfg, "kitty"), { recursive: true });
        const f = path.join(cfg, "kitty/kitty.conf"); fs.writeFileSync(f, "font_size 11\n");
        const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: cfg, XDG_STATE_HOME: path.join(d, "state") };
        const w = (input, ...a) => spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), "kitty", ...a], { encoding: "utf8", env, input });
        const md5 = s => crypto.createHash("md5").update(s).digest("hex");
        let r = w("stale\n", "--expect", md5("something else\n"));
        assert.equal(r.status, 3);
        assert.equal(fs.readFileSync(f, "utf8"), "font_size 11\n");
        r = w("font_size 12\n", "--expect", md5("font_size 11\n"));
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(f, "utf8"), "font_size 12\n");
        const big = "# x\n".repeat(60000);
        r = w(big, "--expect", md5("font_size 12\n"));
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(f, "utf8").length, big.length);
        assert.equal(w("new\n", "--expect", "none").status, 3);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("AppWire writes through stdin with the content it read (no argv, no lost update)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/AppWire.qml"), "utf8");
    assert.doesNotMatch(src, /printf "%s" "\$1"/);
    assert.match(src, /--expect/);
    assert.match(src, /stdinEnabled/);
});

test("app-cfg-write.sh: a write cut short puts the old content back (audit 3 R1#9)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-acw-"));
    try {
        const cfg = path.join(d, "cfg"), bin = path.join(d, "bin"); fs.mkdirSync(path.join(cfg, "kitty"), { recursive: true }); fs.mkdirSync(bin);
        const f = path.join(cfg, "kitty/kitty.conf"); fs.writeFileSync(f, "font_size 11\n");
        fs.writeFileSync(path.join(bin, "cat"), '#!/bin/sh\nif [ $# -gt 0 ]; then head -c 3 "$1"; exit 1; fi\nexec /usr/bin/cat\n', { mode: 0o755 });
        const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: cfg, XDG_STATE_HOME: path.join(d, "state"), PATH: bin + ":" + process.env.PATH };
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), "kitty"], { encoding: "utf8", env, input: "font_size 14\n" });
        assert.notEqual(r.status, 0);
        assert.equal(fs.readFileSync(f, "utf8"), "font_size 11\n");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("niri-cfg-write / app-cfg-write: written whole (temp file + rename), never in place", () => {
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["scripts/niri-cfg-write.sh", "scripts/app-cfg-write.sh"]) {
        const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
        assert.doesNotMatch(s, /cat "\$(work\/)?new" > "\$target"/, f);
        assert.match(s, /mv -f -- "\$tmp" "\$real"/, f);
    }
});

test("app-cfg-write.sh: a new file says ok without a backup path; an existing one names its backup", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-acw3-"));
    try {
        const cfg = path.join(d, "cfg"); fs.mkdirSync(path.join(cfg, "kitty"), { recursive: true });
        const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: cfg, XDG_STATE_HOME: path.join(d, "state") };
        const w = input => spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), "kitty"], { encoding: "utf8", env, input });
        let r = w("font_size 11\n");
        assert.equal(r.status, 0, r.stderr);
        assert.equal(r.stdout.trim(), "ok");
        r = w("font_size 12\n");
        const b = r.stdout.trim().replace(/^ok /, "");
        assert.ok(b && fs.existsSync(b), r.stdout);
        assert.equal(fs.readFileSync(b, "utf8"), "font_size 11\n");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("AppWire: a write that failed is tried again at the next apply, never in a loop by itself; a failure is said (B13)", () => {
    assert.deepEqual(C.wireExit(0, "A", "A"), { lastWritten: "A", reapply: false, failed: false });
    assert.deepEqual(C.wireExit(3, "A", "A"), { lastWritten: "", reapply: true, failed: false });
    for (const code of [1, 2, 4, 126]) assert.deepEqual(C.wireExit(code, "A", "A"), { lastWritten: "", reapply: false, failed: true }, String(code));
    assert.deepEqual(C.wireExit(4, "B", "A"), { lastWritten: "B", reapply: false, failed: true }, "A failed while B waits: B is not written twice");
    let last = "", writes = 0;
    const apply = (now, code) => { if (now === last) return; last = now; writes++; last = C.wireExit(code, last, now).lastWritten; };
    apply("X", 4); apply("X", 0);
    assert.equal(writes, 2, "locked once, then written");
    writes = 0; last = ""; apply("Y", 1);
    assert.equal(writes, 1, "one apply, one write");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/AppWire.qml"), "utf8");
    assert.match(src, /const r = C\.wireExit\(code, root\.lastWritten, writer\.content\);/);
    assert.match(src, /if \(r\.failed\) Quickshell\.execDetached\(Proc\.notifyArgv\(/);
});
