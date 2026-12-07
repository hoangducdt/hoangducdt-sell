const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../lib/sounds.js");

const root = path.join(__dirname, "..");

test("sounds: every pack has a file for every event (scripts/gen-sounds.py made them)", () => {
    for (const p of S.PACKS) for (const e of S.EVENTS)
        assert.ok(fs.existsSync(path.join(root, "assets/sounds", p.id, e.file + ".wav")), p.id + "/" + e.file);
});

test("sounds: every event the shell plays is listed (Sounds.play names)", () => {
    const names = new Set();
    const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        if (f.name.startsWith(".") || f.name === "node_modules" || f.name === "tests") continue;
        const p = path.join(d, f.name);
        if (f.isDirectory()) walk(p);
        else if (f.name.endsWith(".qml")) for (const m of fs.readFileSync(p, "utf8").matchAll(/Sounds\.play\("(\w+)"\)/g)) names.add(m[1]);
    } };
    walk(root);
    assert.ok(names.size > 3);
    for (const n of names) assert.ok(S.eventOf(n), n);
});

test("sounds: an event plays the pack's file, or the user's WAV copy; unknown pack → soft", () => {
    assert.equal(S.sourceOf("powerOn", "glass", {}, "/sh", "/st"), "/sh/assets/sounds/glass/power_on.wav");
    assert.equal(S.sourceOf("click", "nope", null, "/sh", "/st"), "/sh/assets/sounds/soft/click.wav");
    assert.equal(S.sourceOf("click", "wood", { click: "/home/u/a.mp3" }, "/sh", "/st"), "/st/sounds/click.wav");
    assert.equal(S.sourceOf("click", "wood", { click: "" }, "/sh", "/st"), "/sh/assets/sounds/wood/click.wav");
    assert.equal(S.sourceOf("bogus", "soft", {}, "/sh", "/st"), "");
    assert.equal(S.baseName("/a/b/my sound.ogg"), "my sound.ogg");
});

test("sounds: the user's file goes to ffmpeg as one argument, never an option or a protocol", () => {
    const c = S.convertCmd("-evil:name.mp3", "/st/sounds/click.wav");
    assert.equal(c[0], "ffmpeg");
    assert.equal(c[c.indexOf("-i") + 1], "file:-evil:name.mp3");
    assert.equal(c[c.length - 1], "file:/st/sounds/click.wav");
    assert.ok(c.includes("pcm_s16le") && c.includes("-t"));
});

test("sounds: pack and event names (shown in Settings → Âm thanh) are translated", () => {
    const { DICT } = require("../lib/i18n.js");
    for (const x of [...S.PACKS, ...S.EVENTS]) assert.ok(DICT[x.label], x.label);
});

test("sounds: no two packs share a sound (each event has the pack's own timbre)", () => {
    const crypto = require("node:crypto");
    for (const e of S.EVENTS) {
        const seen = new Map();
        for (const p of S.PACKS) {
            const h = crypto.createHash("sha1").update(fs.readFileSync(path.join(root, "assets/sounds", p.id, e.file + ".wav"))).digest("hex");
            assert.ok(!seen.has(h), `${e.file}: ${p.id} = ${seen.get(h)}`);
            seen.set(h, p.id);
        }
    }
});
