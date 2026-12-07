const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { execFileSync } = require("node:child_process");

// scripts/install.sh prints in the interface language (4.27): the dotfiles installer runs it in English or
// Chinese too. Messages go through t "…tiếng Việt…" with a row in scripts/install-i18n.tsv.
const root = path.join(__dirname, "..");
// install.sh and the scripts it runs while installing (their output is in the installer's log)
const FILES = ["scripts/install.sh", "scripts/link.sh", "scripts/niri-include.sh"];
const SRC = FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
const TSV = path.join(root, "scripts/install-i18n.tsv");
const VN = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function table() {
    const m = new Map();
    for (const l of fs.readFileSync(TSV, "utf8").split("\n")) {
        if (!l || l.startsWith("#")) continue;
        const [vi, en, zh] = l.split("\t");
        m.set(vi, { en, zh });
    }
    return m;
}

test("install scripts: every t \"…\" message has an English and a Chinese row", () => {
    const T = table(), missing = [];
    for (const m of SRC.matchAll(/\bt "((?:[^"\\]|\\.)*)"/g)) {
        const r = T.get(m[1]);
        if (!r || !r.en || !r.zh) missing.push(m[1]);
    }
    assert.deepEqual(missing, []);
});

test("install scripts: no Vietnamese text printed outside t \"…\" (comments and the niri file's comment aside)", () => {
    const raw = [];
    SRC.split("\n").forEach((l, i) => {
        if (/^\s*#/.test(l)) return;
        const code = l.replace(/\s#\s.*$/, "").replace(/\bt "((?:[^"\\]|\\.)*)"/g, "");
        if (/^\s*printf '\/\/ /.test(code)) return;          // the comment written into sell-autostart.kdl
        if (/awk .*\/\^# màu theo theme của shell\//.test(code)) return;   // matches the marker in the user's files
        if (VN.test(code)) raw.push(`${i + 1}: ${l.trim()}`);
    });
    assert.deepEqual(raw, []);
});

test("install.sh: the rows' placeholders match (%1 %2 … in every language)", () => {
    const ph = s => (s.match(/%[1-9]/g) || []).sort().join();
    const bad = [];
    for (const [vi, r] of table()) if (ph(vi) !== ph(r.en) || ph(vi) !== ph(r.zh)) bad.push(vi);
    assert.deepEqual(bad, []);
});

test("link.sh / niri-include.sh load the same messages (scripts/i18n.sh)", () => {
    for (const f of FILES) assert.match(fs.readFileSync(path.join(root, f), "utf8"), /^\. "\$(repo\/scripts|here)\/i18n\.sh"$/m, f);
});

test("install.sh speaks the chosen language (DOT_LANG, else the shell's config, else LANG)", () => {
    const run = (env) => execFileSync("bash", [path.join(root, "scripts/install.sh"), "--bogus-option"],
        { env: { PATH: process.env.PATH, HOME: "/nonexistent", ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).toString();
    const err = env => { try { run(env); return ""; } catch (e) { return e.stderr.toString(); } };
    assert.match(err({ DOT_LANG: "en" }), /unknown option/);
    assert.match(err({ DOT_LANG: "zh" }), /未知选项/);
    assert.match(err({ LANG: "en_US.UTF-8" }), /unknown option/);
    assert.match(err({ LANG: "vi_VN.UTF-8" }), /tuỳ chọn lạ/);
    // the language picked in the shell's Settings wins over LANG
    const home = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sell-i18n-"));
    fs.mkdirSync(path.join(home, ".config/hoangducdt"), { recursive: true });
    fs.writeFileSync(path.join(home, ".config/hoangducdt/config.json"), JSON.stringify({ appearance: { language: "zh" } }));
    assert.match(err({ HOME: home, LANG: "en_US.UTF-8" }), /未知选项/);
    fs.rmSync(home, { recursive: true });
});
