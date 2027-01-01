const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../lib/login-look.js");

const root = path.join(__dirname, "..");

test("normalize falls back to defaults for unknown values", () => {
    const o = S.normalize({ position: "top", clock: "huge", dim: 3, buttons: { power: false, bogus: true }, background: 5 });
    assert.equal(o.position, "center");
    assert.equal(o.clock, "large");
    assert.equal(o.dim, 0.8);
    assert.equal(o.buttons.power, false);
    assert.equal(o.buttons.reboot, true);
    assert.equal(o.buttons.bogus, undefined);
    assert.equal(o.background, "wallpaper");
    assert.deepEqual(S.normalize(undefined), S.normalize(S.DEFAULTS));
});

test("backgroundSource picks wallpaper / file / none and names the copied file", () => {
    assert.deepEqual(S.backgroundSource({ background: "wallpaper" }, "/w/a b.JPG", "image"), { src: "/w/a b.JPG", kind: "image", name: "background.jpg" });
    assert.deepEqual(S.backgroundSource({ background: "file", file: "/v/x.webm" }, "/w/a.png", "image", "video"), { src: "/v/x.webm", kind: "video", name: "background.webm" });
    assert.deepEqual(S.backgroundSource({ background: "color" }, "/w/a.png", "image"), { src: "", kind: "color", name: "" });
    assert.deepEqual(S.backgroundSource({ background: "wallpaper" }, "", null), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.deepEqual(S.backgroundSource({ background: "file", file: "/x/readme.txt" }, "", null, null), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.deepEqual(S.backgroundSource({ background: "default" }, "/w/a.png", "image"), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.equal(S.normalize({ background: "default" }).background, "default");
    const fs = require("node:fs"), path = require("node:path");
    assert.ok(fs.statSync(path.join(root, "assets/login", S.DEFAULT_BG)).size > 100000, "default video shipped");
});

test("config defaults match lib/login-look.js DEFAULTS", () => {
    const D = require("../lib/defaults.js");
    assert.deepEqual((D.DEFAULTS || D).sddm, S.DEFAULTS);
});

test("privileged steps run root-owned helpers through their own polkit action, never `pkexec bash <a file in the user's home>` (audit R2#4)", () => {
    for (const f of ["services/LoginManager.qml", "services/BootSplash.qml"]) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        assert.doesNotMatch(src, /"pkexec", "bash"/, f);
    }
    const pol = fs.readFileSync(path.join(root, "packages/polkit/org.hoangducdt.sell.policy"), "utf8");
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/login-ctl</);
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/plymouth-video</);
    assert.match(fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8"), /"scripts\/login-ctl\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/login-ctl:755"/);
});

test("another picture of the same kind is seen as a change, the same one is not", t => {
    const d = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sell-look-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    for (const [name, text] of [["background.png", "one"], ["same.png", "one"], ["other.png", "two"]]) fs.writeFileSync(path.join(d, name), text);
    const code = (name, src) => { const [cmd, ...args] = S.backgroundCheck(name, src, d); return require("node:child_process").spawnSync(cmd, args).status; };
    assert.deepEqual([code("background.png", path.join(d, "same.png")), code("background.png", path.join(d, "other.png"))], [0, 1]);
    assert.deepEqual(S.backgroundCheck("", "/x"), []);
    assert.equal(S.backgroundCheck("background.png", "/x")[3], S.LOOK_DIR + "/background.png");
});

test("pending: what the sign-in screen shows differs from the settings now", () => {
    const user = { appearance: { mode: "dark", language: "vi" }, sddm: { dim: 0.5, background: "wallpaper" }, ai: { key: "x" } };
    const shown = JSON.stringify({ sddm: { background: "file", file: S.LOOK_DIR + "/background.jpg", dim: 0.5 }, appearance: { language: "vi", mode: "dark" }, time: {} });
    const colors = { a: 1, b: { c: 2, d: 3 } }, tint = '{"b":{"d":3,"c":2},"a":1}';
    assert.equal(S.pending(shown, tint, user, colors, "background.jpg"), false);
    assert.equal(S.pending(shown, tint, { ...user, ai: {} }, colors, "background.jpg"), false, "not a part of the screen");
    assert.equal(S.pending(shown, tint, user, colors, "background.mp4"), true);
    assert.equal(S.pending(shown, tint, user, { ...colors, a: 2 }, "background.jpg"), true);
    assert.equal(S.pending(shown, tint, { ...user, sddm: { ...user.sddm, dim: 0.2 } }, colors, "background.jpg"), true);
    assert.equal(S.pending(shown, tint, { ...user, appearance: { mode: "light", language: "vi" } }, colors, "background.jpg"), true);
    assert.equal(S.pending("", "", user, colors, ""), false, "nothing there yet");
    assert.equal(S.pending(shown, "", user, colors, "background.jpg"), false, "no colours there to compare with");
    const ctl = fs.readFileSync(path.join(root, "scripts/login-ctl.sh"), "utf8");
    assert.deepEqual(JSON.parse(/\.appearance \| keep\((\[[^\]]*\])\)/.exec(ctl)[1]), S.SHOWN);
});
