const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path"), { spawnSync } = require("node:child_process");
const py = code => spawnSync("python3", ["-I", "-c", `import importlib.util as u, json
s = u.spec_from_file_location("fs", ${JSON.stringify(path.join(__dirname, "../scripts/fcitx-set.py"))}); m = u.module_from_spec(s); s.loader.exec_module(m)
${code}`], { encoding: "utf8" });

test("fcitx-set: values → busctl arguments (strings, nested a{sv} for lists and sections)", () => {
    const r = py(`print(json.dumps(m.args({"Mode": "Uinput (Smooth)", "Macro": {"0": {"Key": "ko", "Value": "không"}}, "Empty": {}})))`);
    assert.deepEqual(JSON.parse(r.stdout), ["a{sv}", "3", "Mode", "s", "Uinput (Smooth)", "Macro", "a{sv}", "1", "0", "a{sv}", "2", "Key", "s", "ko", "Value", "s", "không", "Empty", "a{sv}", "0"], r.stderr);
});

test("fcitx-set: only fcitx config URIs, each with the file it saves to (backed up first)", () => {
    const r = py(`print(m.file_for("fcitx://config/addon/lotus"), m.file_for("fcitx://config/addon/lotus/lotus-macro"), m.file_for("fcitx://config/global"), m.file_for("fcitx://config/addon/lotus/app_rules"))`);
    assert.match(r.stdout, /conf\/lotus\.conf .*conf\/lotus-macro-table\.conf .*fcitx5\/config .*conf\/lotus-app-rules\.conf/, r.stderr);
    assert.equal(py(`print(m.file_for("file:///etc/passwd"))`).stdout.trim(), "None");
});
