// Text someone else wrote, shown where the person agrees to something (audit 10 R1#6 / R2#8): a LocalSend
// sender's name and file names, a Bluetooth device's name, a polkit message — bidi controls, zero-width
// characters, right-to-left letters show as ⟨U+XXXX⟩ (lib/reveal.js, the AI panel's and the preset
// screen's function), so "photo‮gnp.desktop" does not read as "photoptoksed.png".
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const R = require("../lib/reveal.js");
const LS = require("../lib/localsend.js");
const ROOT = path.join(__dirname, "..");

test("reveal: the same function as the AI panel's commandPreview", () => {
    assert.deepEqual(R.reveal("photo‮gnp.desktop"), { text: "photo⟨U+202E⟩gnp.desktop", hidden: true });
    assert.deepEqual(R.reveal("a.jpg"), { text: "a.jpg", hidden: false });
    assert.equal(require("../lib/ai.js").commandPreview, R.reveal);
});

test("LocalSend ask: a bidi / zero-width character shows as ⟨U+…⟩, and where it comes from", () => {
    const body = LS.askBody({ alias: "Phone", ip: "192.168.1.9", files: [{ name: "photo‮gnp.desktop", size: 10 }, { name: "a​b.txt", size: 1 }], total: 11 });
    assert.match(body, /photo⟨U\+202E⟩gnp\.desktop/);
    assert.match(body, /a⟨U\+200B⟩b\.txt/);
    assert.match(body, /192\.168\.1\.9/);
    assert.equal(LS.askAlias({ alias: "Ph⁦one", ip: "10.0.0.2" }), "Ph⟨U+2066⟩one");
});

test("localsend.py safe_name drops format / line / paragraph separators (Cf, Zl, Zp)", () => {
    const py = `import importlib.util,sys,json
s=importlib.util.spec_from_file_location("ls",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
print(json.dumps([m.safe_name(n) for n in json.loads(sys.argv[2])]))`;
    const names = ["photo‮gnp.desktop", "a​b", "x y z", "⁦.⁩", "‮", "ok.png"];
    const r = spawnSync("python3", ["-I", "-c", py, path.join(ROOT, "scripts/localsend.py"), JSON.stringify(names)], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), ["photognp.desktop", "ab", "xyz", "file", "file", "ok.png"]);
});

test("the consent dialogs show other people's text through reveal (Bluetooth, polkit, LocalSend)", () => {
    const pair = fs.readFileSync(path.join(ROOT, "modules/bluetooth/PairDialog.qml"), "utf8");
    assert.match(pair, /Rv\.reveal\(BtAgent\.deviceName\(\)\)\.text/);
    const pk = fs.readFileSync(path.join(ROOT, "modules/polkit/PolkitDialog.qml"), "utf8");
    assert.match(pk, /Rv\.reveal\(win\.flow\?\.message \?\? ""\)\.text/);
    const ls = fs.readFileSync(path.join(ROOT, "services/LocalSend.qml"), "utf8");
    assert.match(ls, /LS\.askAlias\(a, Rv\.reveal\)/);
    assert.match(ls, /LS\.askBody\(a, Rv\.reveal\)/);
    assert.doesNotMatch(ls, /\.arg\(a\.alias\)/);
});
