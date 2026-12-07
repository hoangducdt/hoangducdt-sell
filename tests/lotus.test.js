const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lotus.js");

test("lotus: every option the engine reports has a place (fcitx5 GetConfig of Lotus 7.0.2)", () => {
    const engine = ["Mode", "InputMethod", "OutputCharset", "ModeMenuKey", "CycleModeKey", "W2U", "BracketTransform", "SpellCheck", "EnableMacro", "CapitalizeMacro",
        "MacroSkipTriggerModifier", "AutoCapitalizeAfterPunctuation", "DoubleSpaceToPeriod", "DoubleHyphenToEmDash", "AutoNonVnRestore", "ModernStyle", "FreeMarking",
        "DdFreeStyle", "UseLotusIcons", "EnableDictionary", "EnableCustomKeymap", "PreferVirtualKeyboard", "ShowModeSmooth", "ShortcutSmooth", "ShowModeSuperSmooth",
        "ShortcutSuperSmooth", "ShowModeSurroundingText", "ShortcutSurroundingText", "ShowModePreedit", "ShortcutPreedit", "ShowModeEmoji", "ShortcutEmoji", "ShowModeOff",
        "ShortcutOff", "ShowModeDefault", "ShortcutDefault", "EnableMacroInOffMode", "DefaultCommitInterval", "DefaultBackspaceInterval", "DefaultPostDelay", "ModeOrder",
        "TimeFormat", "DateFormat", "IconTheme"];
    const known = L.GROUPS.flatMap(g => g.options.map(o => o.key));
    assert.deepEqual(engine.filter(k => known.indexOf(k) < 0), []);
    assert.equal(new Set(known).size, known.length, "no option twice");
    // the modes are the engine's own values (no "Uinput (Select)")
    assert.deepEqual(L.MODES.map(m => m.value), ["OFF", "Uinput (Smooth)", "Uinput (Super Smooth)", "Surrounding Text", "Preedit", "Emoji Picker"]);
});

test("lotus lists (macros, keymap, app rules): fcitx5's [List/N] sections, read and written back", () => {
    const text = "[Macro]\n\n[Macro/0]\nKey=ko\nValue=không\n\n[Macro/1]\nKey=dc\nValue=\"được rồi\"\n";
    assert.deepEqual(L.readList(text, "Macro"), [{ Key: "ko", Value: "không" }, { Key: "dc", Value: "được rồi" }]);
    const out = L.writeList("Macro", [{ Key: "a", Value: "anh" }, { Key: "e", Value: "em ơi" }]);
    assert.deepEqual(L.readList(out, "Macro"), [{ Key: "a", Value: "anh" }, { Key: "e", Value: "em ơi" }]);
    assert.match(out, /^\[Macro\/1\]\nKey=e\nValue="em ơi"$/m);
    assert.deepEqual(L.readList("", "Rules"), []);
    // in order of N even when the file lists them otherwise
    assert.deepEqual(L.readList("[Rules/1]\nApp=b\n[Rules/0]\nApp=a\n", "Rules").map(r => r.App), ["a", "b"]);
});

test("lotus: every label shown has English and Chinese", () => {
    const I = require("../lib/i18n.js"), s = new Set();
    for (const g of L.GROUPS) { s.add(g.label); for (const o of g.options) { s.add(o.label); if (o.desc) s.add(o.desc); for (const v of o.values || []) s.add(v.label); } }
    for (const m of L.MODES) s.add(m.label);
    assert.deepEqual([...s].filter(x => /[^\x00-\x7f]/.test(x) && (I.tr(x, "en") === x || I.tr(x, "zh") === x)), []);
});
