// 6.159.8.3: Sell's OneDrive in Nautilus (onedrive/integrations/nautilus/sell_onedrive.py) — the pure part,
// run in python3 without Nautilus: state → emblem, what the menu offers, the words in the shell's language.
const test = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const MOD = path.join(__dirname, "..", "onedrive", "integrations", "nautilus", "sell_onedrive.py");
const hasPython = spawnSync("python3", ["-c", "1"]).status === 0;

function py(code) {
    const src = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("m", ${JSON.stringify(MOD)})
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
${code}`;
    const r = spawnSync("python3", ["-I", "-c", src], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: os.tmpdir() } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
}

test("emblem: conflict / syncing / always kept first; a folder shows only those; files: on this device or in the cloud", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.emblem(s, d) for s, d in [("conflict", False), ("dirty", True), ("local", False), ("pinned", True),
        ("pinned", False), ("online", True), ("available", False), ("online", False), ("partial", False), ("weird", False)]]))`);
    assert.deepEqual(out, ["sell-onedrive-conflict", "sell-onedrive-syncing", "sell-onedrive-syncing", "sell-onedrive-pinned",
        "sell-onedrive-pinned", "", "sell-onedrive-available", "sell-onedrive-online", "sell-onedrive-online", ""]);
});

test("menu: pin unless all are kept (then unpin); free unless all are only in the cloud; nothing off the mount", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.menu(x) for x in [
        [("online", False, False)],
        [("available", False, False)],
        [("pinned", True, False), ("pinned", True, True)],
        [("pinned", True, False), ("online", False, False)],
        [("online", False, True)],
        [("online", False, False), None],
        []]]))`);
    assert.deepEqual(out, [["pin"], ["pin", "free"], ["unpin", "free"], ["pin", "free"], ["pin", "free"], [], []]);
});

test("language: the shell's appearance.language, vi when missing, broken or unknown; every language has every word", { skip: !hasPython }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "od-naut-"));
    const cfg = (o) => { const p = path.join(dir, Math.random() + ".json"); fs.writeFileSync(p, typeof o === "string" ? o : JSON.stringify(o)); return p; };
    const paths = [cfg({ appearance: { language: "zh" } }), cfg({ appearance: { language: "fr" } }), cfg("{"), path.join(dir, "none.json"), cfg({ appearance: null })];
    const out = py(`print(json.dumps([m.language(p) for p in ${JSON.stringify(paths)}] + [sorted(m.WORDS[l]) == sorted(m.WORDS["vi"]) for l in m.WORDS]))`);
    assert.deepEqual(out, ["zh", "vi", "vi", "vi", "vi", true, true, true]);
    fs.rmSync(dir, { recursive: true, force: true });
});
