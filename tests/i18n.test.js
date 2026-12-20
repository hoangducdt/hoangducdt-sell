const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/i18n.js");

test("every entry has en and zh", () => {
    for (const k of Object.keys(T.DICT)) {
        const v = T.DICT[k];
        assert.ok(Array.isArray(v) && v.length === 2 && v[0] && v[1], k);
    }
});

test("tr: vi passthrough, en/zh lookup, unknown keeps the source", () => {
    assert.equal(T.tr("Âm thanh", "vi"), "Âm thanh");
    assert.equal(T.tr("Âm thanh", "en"), "Sound");
    assert.equal(T.tr("Âm thanh", "zh"), "声音");
    assert.equal(T.tr("chuỗi lạ", "en"), "chuỗi lạ");
    assert.equal(T.tr("", "en"), "");
});

test("the settings rail and page titles are all translated", () => {
    const I = require("../lib/settingsindex.js");
    const pages = [...new Set(I.ENTRIES.map(e => e.page))];
    for (const p of pages) assert.ok(T.DICT[p], "missing: " + p);
});

test("LANGS lists the three languages with native names", () => {
    assert.deepEqual(T.LANGS.map(l => l.id), ["vi", "en", "zh"]);
});

test("every Vietnamese I18n.tr(\"…\") literal in the QML has a translation", () => {
    const fs = require("fs"), path = require("path");
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) files.push(p); } };
    for (const d of ["modules", "components", "services"]) walk(path.join(__dirname, "..", d));
    const missing = [];
    for (const f of files) {
        const s = fs.readFileSync(f, "utf8").split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
        for (const m of s.matchAll(/(?:I18n|drive)\.tr\("((?:[^"\\]|\\.)*)"\)/g)) {
            const k = m[1].replace(/\\"/g, '"').replace(/\\n/g, "\n");
            if (/[a-zà-ỹ]/i.test(k) && k !== "OneDrive" && !T.DICT[k]) missing.push(path.basename(f) + ": " + k);
        }
    }
    assert.deepEqual(missing, []);
});

test("no raw Vietnamese display string outside I18n.tr (settings, bar, panels, services)", () => {
    const fs = require("fs"), path = require("path");
    const VN = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
    // Vietnamese words with no diacritics that are not English either ("qua " + player name slipped past VN)
    const NOACC = /(^|\s)(qua|cho|theo|trong|ngay|xong|nhanh|giao)(\s|$)/i;
    // not shown in the UI: shell scripts, logs, search keywords, page keys, text sent to the AI / exported chats
    const ALLOW = [/SectionTitle \{ text: "/, /^\s*\{ label: "[^"]*", icon: "[^"]*", comp: /, /console\.warn/, /"ảnh image "/, /settingsPage = "/, /Ai\.send\("Kết quả lệnh/, /"## " \+/, /notify-send "sell AI"/, /\[Enter để đóng\]/, /xdg-user-dir PICTURES/];
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) files.push(p); } };
    for (const d of ["modules", "components", "services"]) walk(path.join(__dirname, "..", d));
    const raw = [];
    for (const f of files) fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
        if (/^\s*\/\//.test(l) || ALLOW.some(r => r.test(l))) return;
        l = l.replace(/\s\/\/\s.*$/, "");   // trailing comment
        for (const m of l.matchAll(/((?:I18n|drive)\.tr\()?"((?:[^"\\]|\\.)*)"/g))
            if (!m[1] && (VN.test(m[2]) || NOACC.test(m[2]))) { raw.push(path.basename(f) + ":" + (i + 1) + " " + m[2]); break; }
    });
    assert.deepEqual(raw, []);
});

test("labels that lib/*.js hands to the UI are all translated", () => {
    const VN = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
    const L = require("../lib/launcher.js"), W = require("../lib/widgets.js"), A = require("../lib/ai.js");
    const Wx = require("../lib/weather.js"), St = require("../lib/styles.js"), D = require("../lib/datefmt.js");
    const s = [];
    L.PROVIDERS.concat(L.CATEGORIES).forEach(x => s.push(x.label));
    W.CATEGORIES.forEach(x => s.push(x.label));
    for (const t of Object.values(W.TYPES)) {
        s.push(t.label);
        for (const o of t.schema || []) { s.push(o.label); (o.choices || []).forEach(c => s.push(c.label)); }
    }
    A.SLASH.forEach(x => s.push(x.hint));
    // every describeAction phrase: record what it asks tr() to translate
    const asked = [];
    const tr = x => { asked.push(x); return x; };
    for (const action of ["wifi", "bluetooth", "mute", "dnd", "nightlight"]) for (const value of [true, false]) A.describeAction({ action, value }, tr);
    for (const value of ["light", "dark"]) A.describeAction({ action: "mode", value }, tr);
    ["volume", "wallpaper_next", "style", "open_app", "run"].forEach(action => A.describeAction({ action, value: "1" }, tr));
    s.push(...asked);
    for (let c = 0; c < 100; c++) s.push(Wx.describe(c, true).label);
    Wx.ALERTS.forEach(a => s.push(...a.labels)); Wx.UV_LEVELS.forEach(l => s.push(l));   // 6.75
    St.names().forEach(n => s.push(St.label(n)));
    D.PRESETS.filter(p => !p.pattern).forEach(p => s.push(p.label));  // the others are date samples
    s.push("Hệ thống");  // lib/notifs.js fallback app group
    const missing = [...new Set(s)].filter(x => x && VN.test(x) && !require("../lib/i18n.js").DICT[x]);
    assert.deepEqual(missing, []);
});

test("the labels of the niri schemas Settings draws (window rules, animations, options) are translated", () => {
  const W = require("../lib/winrules.js"), A = require("../lib/nirianim.js"), O = require("../lib/niriopts.js");
  const items = W.SCHEMA.concat(A.ANIMS, A.EFFECT_SIDES, A.EFFECT_OPTIONS, O.LAYOUT, O.MISC, O.INPUT);
  const miss = new Set();
  for (const i of items) for (const k of ["label", "desc", "group"]) if (i[k] && !T.DICT[i[k]]) miss.add(i[k]);
  assert.deepEqual([...miss], []);
});

test("no key twice in lib/i18n.js (the later one silently wins — CodeQL js/duplicate-property)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../lib/i18n.js"), "utf8");
    const seen = new Set(), dup = [];
    for (const m of src.matchAll(/^ {4}("(?:[^"\\]|\\.)*"):/gm)) { if (seen.has(m[1])) dup.push(m[1]); seen.add(m[1]); }
    assert.deepEqual(dup, []);
});

// audit 7 R4#F8: English words written straight into the UI ("Provider", "Equalizer", "Copy"…) showed
// in English for every language (half English in Chinese). A literal in a text / title / … position is
// either a name or unit that stays as it is (ALLOW), or a DICT key: SettingRow and SectionTitle pass
// their text through I18n.tr; everything else is written I18n.tr("…") at the site.
test("no raw English display word outside I18n.tr unless it is a name, a unit or a DICT key", () => {
    const fs = require("fs"), path = require("path");
    const { DICT } = require("../lib/i18n.js");
    const ALLOW = new Set(["RAM: ", "PID", "CPU", "RAM", "Wi-Fi", "Bluetooth", "ms", "transparent", "blur", "xray",
        "Starship · ", "Kitty · kitty.conf", "niri · ", "fcitx5", "Lotus Settings", "OneDrive",
        "UV "]);   // (6.75.1: the index's name, the same in every language)
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) files.push(p); } };
    for (const d of ["modules", "components"]) walk(path.join(__dirname, "..", d));
    const raw = [];
    for (const f of files) fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
        if (/^\s*\/\//.test(l)) return;
        for (const m of l.matchAll(/\b(text|title|tooltip|description|placeholderText|heading):\s*"([^"\\]*)"/g))
            if (/[A-Za-z]{2,}/.test(m[2]) && /^[\x20-\x7e·…]*$/.test(m[2]) && !ALLOW.has(m[2]) && !DICT[m[2]])
                raw.push(path.basename(f) + ":" + (i + 1) + " " + m[2]);
    });
    assert.deepEqual(raw, []);
});
